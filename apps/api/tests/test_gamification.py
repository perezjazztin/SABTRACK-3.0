from io import BytesIO

from PIL import Image
import pytest
from sqlalchemy import select
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.identity.models import User
from app.modules.gamification.demo_evidence import LEGACY_CLAIM_PHOTO, backfill_demo_claim_photos
from app.modules.gamification.models import ClaimActivityType, Initiative, ParticipationClaim, PointsLedger
from app.modules.storage.models import StoredImage


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


def test_staff_can_create_initiative(client: TestClient):
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    payload = {
        "title": "Community Park Tree Planting and Clean-up",
        "description": "Plant native seedlings and clean litter around the public plaza.",
        "points_reward": 50,
        "event_date": "November 2, 2026",
        "location": "Barangay Sabang Plaza",
    }

    res = client.post(
        "/api/v1/gamification/initiatives",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 201
    data = res.json()
    assert data["title"] == payload["title"]
    assert data["points_reward"] == 50


def test_resident_can_submit_participation_claim(client: TestClient, db_session, monkeypatch, tmp_path):
    csrf_token, session_cookie = _login(client, "resident@sabtrack.test")
    monkeypatch.setattr(settings, "STORAGE_UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_SERVICE_ROLE_KEY", None)
    monkeypatch.delenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY", raising=False)
    image = BytesIO()
    Image.new("RGB", (12, 12), "green").save(image, format="JPEG")
    credentials = {
        "headers": {"x-csrf-token": csrf_token},
        "cookies": {settings.SESSION_COOKIE_NAME: session_cookie},
    }
    upload = client.post("/api/v1/uploads", files={"file": ("proof.jpg", image.getvalue(), "image/jpeg")}, **credentials)
    assert upload.status_code == 201

    payload = {
        "activity_title": "Household Segregated Plastics Drop-off",
        "description": "Turned over 5kg clean PET bottles to MRF station.",
        "evidence_url": upload.json()["file_url"],
        "points_requested": 30,
    }

    res = client.post(
        "/api/v1/gamification/claims",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 201
    data = res.json()
    assert data["activity_title"] == payload["activity_title"]
    assert data["status"] == "PENDING"
    assert data["points_requested"] == 30
    claim_id = data["id"]
    path = f"/api/v1/gamification/claims/{claim_id}/evidence"
    assert data["evidence_url"] == path
    assert data["evidence_is_demo"] is False
    photo = client.get(path, **credentials)
    assert photo.status_code == 200
    assert photo.headers["cache-control"] == "private, no-store"
    assert Image.open(BytesIO(photo.content)).size == (12, 12)

    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    db_session.add(User(email="other@sabtrack.test", full_name="Other Resident", role=resident.role,
                        hashed_password=resident.hashed_password, is_active=True))
    db_session.commit()
    client.cookies.clear()
    assert client.get(path).status_code == 401
    other_csrf, other_cookie = _login(client, "other@sabtrack.test")
    assert client.get(path, cookies={settings.SESSION_COOKIE_NAME: other_cookie}).status_code == 404
    assert client.post("/api/v1/gamification/claims", json=payload, headers={"x-csrf-token": other_csrf}).status_code == 422
    assert client.post("/api/v1/gamification/claims", json={**payload, "evidence_url": "https://example.com/proof.jpg"},
                       **credentials).status_code == 422

    for role in ("staff", "admin"):
        reviewer_csrf, reviewer_cookie = _login(client, f"{role}@sabtrack.test")
        assert client.get(path, cookies={settings.SESSION_COOKIE_NAME: reviewer_cookie}).content == photo.content

    stored = db_session.get(StoredImage, f"upload/{upload.json()['filename']}")
    stored.content = b"unreadable JPEG"
    db_session.commit()
    assert client.get(path).status_code == 404
    approval = client.patch(f"/api/v1/gamification/claims/{claim_id}/review",
                            json={"status": "APPROVED"}, headers={"x-csrf-token": reviewer_csrf})
    assert approval.status_code == 422
    assert db_session.get(ParticipationClaim, claim_id).status.value == "PENDING"
    assert db_session.scalar(select(PointsLedger.id).where(PointsLedger.claim_id == claim_id)) is None


def test_demo_evidence_backfill_uses_seed_provenance_and_claim_access(client: TestClient, db_session):
    owner = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    initiative = Initiative(title="Demo recycling event", description="Seeded event.", location="Demo MRF",
                            event_date="Demo date", is_demo_data=True)
    db_session.add(initiative)
    db_session.flush()
    claims = [
        ParticipationClaim(
            resident_id=owner.id, initiative_id=initiative.id, activity_title="Demo recycling",
            description=description, activity_type=ClaimActivityType.RECYCLING_DRIVE,
            evidence_url=LEGACY_CLAIM_PHOTO, is_demo_data=True,
        )
        for description in ("Synthetic civic participation record (recycling drive) at Demo MRF.", "Other record")
    ]
    db_session.add_all(claims)
    db_session.flush()
    assert backfill_demo_claim_photos(db_session, dry_run=True) == {"RECYCLING_DRIVE": 1}
    assert all(claim.evidence_url == LEGACY_CLAIM_PHOTO for claim in claims)
    assert backfill_demo_claim_photos(db_session) == {"RECYCLING_DRIVE": 1}
    db_session.commit()
    assert backfill_demo_claim_photos(db_session) == {}
    assert claims[1].evidence_url == LEGACY_CLAIM_PHOTO
    _, session_cookie = _login(client, "resident@sabtrack.test")
    credentials = {"cookies": {settings.SESSION_COOKIE_NAME: session_cookie}}
    dto = next(row for row in client.get("/api/v1/gamification/claims/my", **credentials).json()
               if row["id"] == claims[0].id)
    assert dto["evidence_is_demo"] is True
    assert client.get(dto["evidence_url"], **credentials).status_code == 200
    assert client.get(claims[0].evidence_url, **credentials).status_code == 404


def test_staff_can_approve_claim_and_award_points(client: TestClient):
    # Resident submits claim
    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")
    claim_res = client.post(
        "/api/v1/gamification/claims",
        json={
            "activity_title": "Clean Riverbank Volunteer",
            "description": "Picked up plastic debris along creek bank.",
            "points_requested": 40,
        },
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    claim_id = claim_res.json()["id"]

    # Staff reviews and approves
    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")
    review_res = client.patch(
        f"/api/v1/gamification/claims/{claim_id}/review",
        json={
            "status": "APPROVED",
            "review_notes": "Verified attendance with barangay coordinator.",
            "points_awarded": 40,
        },
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "APPROVED"

    # Resident checks points summary
    summary_res = client.get(
        "/api/v1/gamification/my-points",
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["total_points"] >= 40
    assert len(summary["ledger_history"]) >= 1
    assert summary["verified_activities_count"] >= 1


def test_staff_can_reject_claim_without_points(client: TestClient):
    # Resident submits claim
    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")
    claim_res = client.post(
        "/api/v1/gamification/claims",
        json={
            "activity_title": "Dubious Clean-up Claim",
            "description": "No actual work done, testing rejection.",
            "points_requested": 50,
        },
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    claim_id = claim_res.json()["id"]

    # Staff rejects
    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")
    review_res = client.patch(
        f"/api/v1/gamification/claims/{claim_id}/review",
        json={
            "status": "REJECTED",
            "review_notes": "Unable to verify activity evidence.",
        },
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "REJECTED"


def test_resident_cannot_review_claims(client: TestClient):
    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")
    res = client.patch(
        "/api/v1/gamification/claims/1/review",
        json={"status": "APPROVED"},
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    # Lacks participation:review permission
    assert res.status_code == 403


def test_expanded_community_participation_activities_and_claim_types(client: TestClient):
    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")

    # Verify resident tasks contain expanded community participation missions
    tasks_res = client.get(
        "/api/v1/gamification/tasks",
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    assert tasks_res.status_code == 200
    tasks = tasks_res.json()
    task_ids = [t["id"] for t in tasks]
    assert "community_cleanup_volunteer" in task_ids
    assert "tree_planting_greening" in task_ids
    assert "compost_champion" in task_ids
    assert "eco_brick_turnover" in task_ids
    assert "ewaste_surrender" in task_ids

    # Submit claim with new activity types
    for act_type in ["TREE_PLANTING", "COMPOSTING_WORKSHOP", "ECO_BRICK_DROPOFF", "EWASTE_COLLECTION"]:
        claim_res = client.post(
            "/api/v1/gamification/claims",
            json={
                "activity_title": f"Community Activity: {act_type}",
                "description": f"Verified resident participation in {act_type}",
                "activity_type": act_type,
                "points_requested": 40,
            },
            headers={"x-csrf-token": res_csrf},
            cookies={settings.SESSION_COOKIE_NAME: res_cookie},
        )
        assert claim_res.status_code == 201
        data = claim_res.json()
        assert data["activity_type"] == act_type


def test_awareness_reading_supports_custom_article_ids(client: TestClient):
    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")

    # Staff/Admin created custom article
    custom_id = "article-custom-staff-green-guide-1234"
    open_res = client.post(
        "/api/v1/gamification/article-reading/open",
        json={"article_id": custom_id},
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    assert open_res.status_code == 200
    data = open_res.json()
    assert data["article_id"] == custom_id
    assert data["session_id"] is not None

