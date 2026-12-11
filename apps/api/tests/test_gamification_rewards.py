from uuid import uuid4

import pytest
from sqlalchemy import select
from starlette.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.areas.models import Area
from app.modules.gamification.models import (
    ClaimStatus,
    ParticipationClaim,
    PointsLedger,
    RedemptionRequest,
    RewardItem,
    TransactionType,
)
from app.modules.identity.models import SecurityAuditLog, User
from app.modules.notifications.models import UserNotification
from app.modules.identity_verification.models import IdentityVerification, SupportedIdType, VerificationStatus


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


def _find_reward(client: TestClient, name: str = "5kg Rice") -> dict:
    response = client.get("/api/v1/gamification/rewards")
    assert response.status_code == 200
    return next(item for item in response.json() if item["name"] == name)


def _seed_points(db_session: Session, email: str, points: int = 1500) -> int:
    resident = db_session.scalar(select(User).where(User.email == email))
    assert resident is not None
    db_session.add(
        PointsLedger(
            resident_id=resident.id,
            points=points,
            transaction_type=TransactionType.CIVIC_BONUS,
            description="Synthetic test points",
        )
    )
    db_session.commit()
    return resident.id


def _request_redemption(
    client: TestClient, auth: tuple[str, str], reward_id: int
):
    csrf_token, session_cookie = auth
    return client.post(
        "/api/v1/gamification/redeem",
        json={"reward_id": reward_id},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )


def _review_redemption(
    client: TestClient,
    redemption_id: int,
    status: str,
    auth: tuple[str, str] | None = None,
    review_notes: str | None = None,
):
    staff_auth = auth or _login(client, "staff@sabtrack.test")
    csrf_token, session_cookie = staff_auth
    return client.patch(
        f"/api/v1/gamification/redemptions/{redemption_id}/review",
        json={"status": status, "review_notes": review_notes},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )


def _auth_request(client, auth, method, path, payload=None):
    csrf, session = auth
    return client.request(
        method, path, json=payload, headers={"x-csrf-token": csrf},
        cookies={settings.SESSION_COOKIE_NAME: session},
    )


def _approve_points_award(client, resident, admin, amount, entitlement=100):
    base = "/api/v1/gamification"
    claim = _auth_request(client, resident, "POST", f"{base}/claims", {
        "activity_title": "Community clean-up",
        "description": "Verified participation in the neighborhood cleanup.",
        "points_requested": entitlement,
    })
    assert claim.status_code == 201, claim.json()
    approval = _auth_request(client, admin, "PATCH", f"{base}/claims/{claim.json()['id']}/review", {
        "status": "APPROVED", "points_awarded": amount,
    })
    assert approval.status_code == 200, approval.json()
    return claim.json()["id"]


def test_award_corrections_are_cumulative_private_idempotent_and_audited(client, db_session):
    base = "/api/v1/gamification"
    resident = _login(client, "resident@sabtrack.test")
    staff = _login(client, "staff@sabtrack.test")
    admin = _login(client, "admin@sabtrack.test")
    claim_id = _approve_points_award(client, resident, admin, 50)
    award_id = db_session.scalar(select(PointsLedger.id).where(PointsLedger.claim_id == claim_id))
    detail_path = f"{base}/awards/{award_id}"
    path = f"{detail_path}/corrections"
    assert _auth_request(client, staff, "GET", f"{base}/awards").status_code == 403
    found = _auth_request(client, admin, "GET", f"{base}/awards?search=Community&page=1").json()
    assert [item["id"] for item in found["items"]] == [award_id]
    payload = {
        "action": "adjust", "corrected_entitlement": 100, "reason": "Private verification information",
        "request_id": str(uuid4()), "expected_correction_id": None,
    }
    assert _auth_request(client, resident, "POST", path, payload).status_code == 403
    assert _auth_request(client, staff, "POST", path, payload).status_code == 403
    assert _auth_request(client, admin, "POST", path, {**payload, "reason": "  "}).status_code == 422
    assert _auth_request(client, admin, "POST", path, {**payload, "corrected_entitlement": 101}).status_code == 400
    assert _auth_request(client, admin, "POST", path, {**payload, "actor_id": 123}).status_code == 422

    result = _auth_request(client, admin, "POST", path, payload)
    assert result.status_code == 200, result.json()
    upward = result.json()
    assert upward["points"] == 50
    assert _auth_request(client, admin, "POST", path, payload).json()["id"] == upward["id"]
    assert _auth_request(client, admin, "POST", path, {**payload, "request_id": str(uuid4())}).status_code == 409

    latest = upward["id"]
    for target, delta in ((70, -30), (50, -20)):
        result = _auth_request(client, admin, "POST", path, {
            **payload, "corrected_entitlement": target,
            "request_id": str(uuid4()), "expected_correction_id": latest,
        })
        assert result.status_code == 200, result.json()
        assert result.json()["points"] == delta
        latest = result.json()["id"]
    revoke = {
        "action": "revoke", "reason": "Private verification information",
        "request_id": str(uuid4()), "expected_correction_id": latest,
    }
    assert _auth_request(client, admin, "POST", path, {**revoke, "reason": ""}).status_code == 422
    result = _auth_request(client, admin, "POST", path, revoke)
    assert result.json()["points"] == -50
    assert _auth_request(client, admin, "POST", path, {
        **revoke, "expected_correction_id": result.json()["id"], "request_id": str(uuid4()),
    }).status_code == 409
    history = _auth_request(client, resident, "GET", f"{base}/my-ledger")
    assert [row["points"] for row in history.json()["items"]] == [-50, -20, -30, 50, 50]
    assert "Private verification information" not in history.text
    assert "correction_actor" not in history.text
    assert db_session.get(ParticipationClaim, claim_id).status == ClaimStatus.APPROVED
    assert db_session.get(PointsLedger, award_id).points == 50
    assert _auth_request(client, resident, "GET", f"{base}/my-points").json()["total_points"] == 0
    leaderboard = _auth_request(client, resident, "GET", f"{base}/leaderboard").json()
    assert next(row for row in leaderboard if row["is_current_user"])["total_points"] == 0
    overview = _auth_request(client, admin, "GET", "/api/v1/analytics/overview?dataset_mode=all").json()
    engagement = overview["community_engagement"]
    assert engagement["total_claims_awarded"] == 1
    assert engagement["unique_participants_count"] == 1
    assert engagement["total_points_awarded"] == 50
    assert engagement["total_points_corrected"] == -50
    assert engagement["net_points_awarded"] == 0

    actor = db_session.scalar(select(User).where(User.email == "admin@sabtrack.test"))
    db_session.add(User(
        email="archivist@sabtrack.test", full_name="Archivist Admin",
        hashed_password=actor.hashed_password, role=actor.role, is_active=True,
    ))
    db_session.commit()
    archivist = _login(client, "archivist@sabtrack.test")
    archived = _auth_request(client, archivist, "POST", f"/api/v1/users/{actor.id}/archive", {"reason": "Historical test"})
    assert archived.status_code == 200, archived.json()
    detail = _auth_request(client, archivist, "GET", detail_path).json()
    assert detail["corrections"][0]["correction_actor_name"] == "Test Administrator"
    assert detail["corrections"][0]["correction_actor_id"] == actor.id
    assert detail["effective_award"] == 0
    notifications = db_session.scalars(select(UserNotification).where(
        UserNotification.event_type.in_(["POINTS_ADJUSTMENT", "POINTS_REVOCATION"])
    )).all()
    assert len(notifications) == 4
    assert all("Private verification" not in row.message for row in notifications)
    assert len(db_session.scalars(select(SecurityAuditLog).where(
        SecurityAuditLog.actor_id == actor.id, SecurityAuditLog.event_type.in_(["POINTS_ADJUSTMENT", "POINTS_REVOCATION"])
    )).all()) == 4


def test_archived_reward_preserves_pending_voucher_and_original_price(client, db_session):
    base = "/api/v1/gamification"
    resident = _login(client, "resident@sabtrack.test")
    admin = _login(client, "admin@sabtrack.test")
    staff = _login(client, "staff@sabtrack.test")
    claim_id = _approve_points_award(client, resident, admin, 100)
    award_id = db_session.scalar(select(PointsLedger.id).where(PointsLedger.claim_id == claim_id))
    reward = RewardItem(name="Test Eco-Tote", description="Demo eco-tote voucher.", points_required=80, stock_quantity=1)
    db_session.add(reward)
    db_session.commit()
    path = f"{base}/admin/rewards/{reward.id}"
    stale_price = _auth_request(client, resident, "POST", f"{base}/redeem", {
        "reward_id": reward.id, "expected_points_required": 70,
    })
    assert stale_price.status_code == 400 and "points cost changed" in stale_price.text
    pending = _request_redemption(client, resident, reward.id)
    assert pending.status_code == 201, pending.json()
    voucher = pending.json()
    assert _request_redemption(client, resident, reward.id).status_code == 400
    blocked = _auth_request(client, admin, "POST", f"{base}/awards/{award_id}/corrections", {
        "action": "revoke", "reason": "Test insufficient balance", "request_id": str(uuid4()),
        "expected_correction_id": None,
    })
    assert blocked.status_code == 400 and "Further review" in blocked.text
    assert _auth_request(client, resident, "GET", f"{base}/my-points").json()["total_points"] == 20

    updated = {
        "name": "Renamed Test Eco-Tote", "description": reward.description, "points_required": 200,
        "is_active": True, "is_available": False,
    }
    assert _auth_request(client, staff, "PATCH", path, updated).status_code == 403
    assert _auth_request(client, admin, "PATCH", path, {
        **updated, "stock_quantity": 1, "expected_stock_quantity": 1,
    }).status_code == 409
    assert _auth_request(client, admin, "PATCH", path, {
        **updated, "stock_quantity": 1, "expected_stock_quantity": 0,
    }).status_code == 200
    assert _request_redemption(client, resident, reward.id).status_code == 400
    assert _auth_request(client, admin, "POST", f"{path}/archive").status_code == 200
    assert not any(item["id"] == reward.id for item in client.get(f"{base}/rewards").json())
    assert _request_redemption(client, resident, reward.id).status_code == 400
    history = _auth_request(client, admin, "GET", f"{path}/redemptions?status=PENDING").json()
    assert [item["id"] for item in history["items"]] == [voucher["id"]]
    resident_history = _auth_request(client, resident, "GET", f"{base}/my-redemptions").json()
    assert resident_history[0]["reward_name"] == "Test Eco-Tote"
    assert resident_history[0]["points_spent"] == 80
    assert resident_history[0]["status"] == "PENDING"
    assert _auth_request(client, resident, "GET", f"{base}/my-points").json()["total_points"] == 20

    assert _review_redemption(client, voucher["id"], "CANCELLED", staff).status_code == 200
    assert _review_redemption(client, voucher["id"], "CANCELLED", staff).status_code == 400
    assert _auth_request(client, resident, "GET", f"{base}/my-points").json()["total_points"] == 100
    restored = _auth_request(client, admin, "POST", f"{path}/restore").json()
    assert restored["stock_quantity"] == 2 and not restored["is_available"]
    assert _request_redemption(client, resident, reward.id).status_code == 400


def test_rewards_catalog_lists_default_items(client: TestClient):
    res = client.get("/api/v1/gamification/rewards")
    assert res.status_code == 200
    items = res.json()
    assert len(items) >= 4
    names = [i["name"] for i in items]
    assert "₱100 Mobile Load" in names
    assert "5kg Rice" in names
    assert "10kg Rice" in names
    assert "₱500 Worth of Groceries" in names


def test_civic_tasks_endpoint_returns_expected_missions(client: TestClient):
    csrf_token, session_cookie = _login(client, "resident@sabtrack.test")
    res = client.get(
        "/api/v1/gamification/tasks",
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 200
    tasks = res.json()
    task_ids = [t["id"] for t in tasks]
    assert "first_report" in task_ids
    assert "proper_segregation" in task_ids
    assert "no_violation_record" in task_ids
    assert "waste_warrior" in task_ids
    assert "reporting_violations_with_evidence" in task_ids


def test_resident_display_name_lifecycle_and_leaderboard_privacy(client: TestClient, db_session: Session):
    primary = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    other = User(email="other@sabtrack.test", hashed_password=primary.hashed_password, full_name="Rosalinda")
    verification = IdentityVerification(
        user_id=primary.id,
        id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
        id_number_hash="a" * 64,
        id_number_masked="****1234",
        ocr_full_name=primary.full_name,
        submitted_full_name=primary.full_name,
        match_score=0.94,
        status=VerificationStatus.VERIFIED,
    )
    db_session.add_all([other, verification])
    db_session.commit()
    _seed_points(db_session, primary.email, 60)

    path = "/api/v1/auth/me/display-name"
    board_path = "/api/v1/gamification/leaderboard"
    assert client.get(board_path).status_code == 401
    csrf, _ = _login(client, primary.email)
    headers = {"x-csrf-token": csrf}
    assert client.patch(path, json={"display_name": "River Hero"}).status_code == 403
    for invalid in (" ", "X", "A" * 33, "<script>alert(1)</script>", "S A B Träck", "4d-m1n", "Test-Resident"):
        assert client.patch(path, json={"display_name": invalid}, headers=headers).status_code == 422
    assert client.patch(path, json={"display_name": "River Hero", "user_id": other.id}, headers=headers).status_code == 422
    assert client.patch(path, json={"display_name": "River Hero", "full_name": "Changed Name"}, headers=headers).status_code == 422
    assert client.patch(f"{path}?expected_account_id={other.id}", json={"display_name": "River Hero"}, headers=headers).status_code == 409

    saved = client.patch(f"{path}?expected_account_id={primary.id}", json={"display_name": "  Niño  Verde "}, headers=headers)
    assert saved.status_code == 200
    assert saved.json() == {"display_name": "Niño Verde"}
    assert other.display_name is None
    csrf, _ = _login(client, primary.email)
    session_user = client.get("/api/v1/auth/me").json()["user"]
    assert session_user["display_name"] == "Niño Verde"
    assert session_user["full_name"] == "Test Resident"

    response = client.get(board_path)
    assert response.headers["cache-control"] == "private, no-store"
    own_board = response.json()
    assert own_board == [
        {"rank": 1, "display_name": "Niño Verde", "total_points": 60, "tier": "Silver Eco-Warrior", "verified_activities_count": 0, "is_current_user": True},
        {"rank": 2, "display_name": "Civic Resident #2", "total_points": 0, "tier": "Bronze Eco-Citizen", "verified_activities_count": 0, "is_current_user": False},
    ]
    updated = client.patch(path, json={"display_name": "River Hero"}, headers={"x-csrf-token": csrf})
    assert updated.status_code == 200

    csrf, _ = _login(client, other.email)
    other_board = client.get(board_path).json()
    assert [entry["display_name"] for entry in other_board] == ["River Hero", "Civic Resident #2"]
    assert [entry["is_current_user"] for entry in other_board] == [False, True]
    assert client.get("/api/v1/users").status_code == 403
    assert client.patch(path, json={"display_name": "River Hero"}, headers={"x-csrf-token": csrf}).status_code == 200

    csrf, _ = _login(client, "admin@sabtrack.test")
    assert client.get(board_path).status_code == 403
    assert client.patch(path, json={"display_name": "River Hero"}, headers={"x-csrf-token": csrf}).status_code == 403
    directory = client.get("/api/v1/users").json()["items"]
    assert next(user["full_name"] for user in directory if user["id"] == primary.id) == "Test Resident"
    assert next(user["full_name"] for user in directory if user["id"] == other.id) == "Rosalinda"

    csrf, _ = _login(client, primary.email)
    assert client.patch(path, json={"display_name": None}, headers={"x-csrf-token": csrf}).status_code == 200
    assert client.get("/api/v1/auth/me").json()["user"]["display_name"] is None
    assert client.get(board_path).json() == [
        {**own_board[0], "display_name": "Civic Resident #1"},
        {**own_board[1], "display_name": "River Hero"},
    ]
    db_session.refresh(verification)
    assert verification.ocr_full_name == verification.submitted_full_name == "Test Resident"
    assert verification.id_number_hash == "a" * 64
    assert verification.match_score == 0.94
    assert verification.status == VerificationStatus.VERIFIED


def test_redemption_rejects_insufficient_balance_without_writes(
    client: TestClient, db_session: Session
):
    auth = _login(client, "resident@sabtrack.test")
    rice_reward = _find_reward(client)
    original_stock = rice_reward["stock_quantity"]

    res = _request_redemption(client, auth, rice_reward["id"])
    assert res.status_code == 400
    assert "Insufficient SAB-Points balance" in res.json()["error"]["message"]
    assert db_session.scalar(select(RedemptionRequest.id)) is None
    assert db_session.scalar(select(PointsLedger.id)) is None
    assert db_session.get(RewardItem, rice_reward["id"]).stock_quantity == original_stock


def test_redemption_deducts_ledger_and_returns_eight_character_code(
    client: TestClient, db_session: Session
):
    auth = _login(client, "resident@sabtrack.test")
    resident_id = _seed_points(db_session, "resident@sabtrack.test")
    rice_reward = _find_reward(client)
    original_stock = rice_reward["stock_quantity"]

    points_res = client.get(
        "/api/v1/gamification/my-points",
        cookies={settings.SESSION_COOKIE_NAME: auth[1]},
    )
    initial_balance = points_res.json()["total_points"]
    assert initial_balance >= 1500

    res = _request_redemption(client, auth, rice_reward["id"])
    assert res.status_code == 201
    redemption = res.json()
    assert redemption["points_spent"] == 1000
    assert len(redemption["claim_code"]) == 8
    assert redemption["claim_code"].isascii()
    assert redemption["claim_code"].isalnum()
    assert redemption["claim_code"] == redemption["claim_code"].upper()
    assert redemption["status"] == "PENDING"

    points_after = client.get(
        "/api/v1/gamification/my-points",
        cookies={settings.SESSION_COOKIE_NAME: auth[1]},
    )
    assert points_after.json()["total_points"] == initial_balance - 1000
    deduction = db_session.scalar(
        select(PointsLedger).where(
            PointsLedger.resident_id == resident_id,
            PointsLedger.transaction_type == "REWARD_REDEMPTION",
        )
    )
    assert deduction is not None
    assert deduction.points == -1000
    assert db_session.get(RewardItem, rice_reward["id"]).stock_quantity == original_stock - 1

    redemptions_res = client.get(
        "/api/v1/gamification/my-redemptions",
        cookies={settings.SESSION_COOKIE_NAME: auth[1]},
    )
    assert redemptions_res.status_code == 200
    my_vouchers = redemptions_res.json()
    assert len(my_vouchers) >= 1
    assert any(v["claim_code"] == redemption["claim_code"] for v in my_vouchers)


def test_redemption_rejects_zero_stock_without_writes(
    client: TestClient, db_session: Session
):
    auth = _login(client, "resident@sabtrack.test")
    resident_id = _seed_points(db_session, "resident@sabtrack.test")
    reward = _find_reward(client)
    reward_row = db_session.get(RewardItem, reward["id"])
    reward_row.stock_quantity = 0
    db_session.commit()

    response = _request_redemption(client, auth, reward["id"])

    assert response.status_code == 400
    assert "not available" in response.json()["error"]["message"].lower()
    assert db_session.scalar(select(RedemptionRequest.id)) is None
    assert db_session.scalar(
        select(PointsLedger.id).where(PointsLedger.resident_id == resident_id)
    ) is not None
    assert len(
        db_session.scalars(
            select(PointsLedger).where(PointsLedger.resident_id == resident_id)
        ).all()
    ) == 1
    assert reward_row.stock_quantity == 0


def test_staff_can_approve_then_fulfill_redemption(
    client: TestClient, db_session: Session
):
    _seed_points(db_session, "resident@sabtrack.test")
    resident_auth = _login(client, "resident@sabtrack.test")
    reward = _find_reward(client)
    created = _request_redemption(client, resident_auth, reward["id"])
    assert created.status_code == 201
    redemption_id = created.json()["id"]
    staff_auth = _login(client, "staff@sabtrack.test")

    approval = _review_redemption(
        client,
        redemption_id,
        "APPROVED",
        auth=staff_auth,
        review_notes="Approved as an academic demonstration.",
    )
    assert approval.status_code == 200
    assert approval.json()["status"] == "APPROVED"
    assert approval.json()["review_notes"] == "Approved as an academic demonstration."
    reviewer = db_session.scalar(select(User).where(User.email == "staff@sabtrack.test"))
    assert db_session.get(RedemptionRequest, redemption_id).reviewed_by_id == reviewer.id
    fulfillment = _review_redemption(
        client,
        redemption_id,
        "FULFILLED",
        auth=staff_auth,
        review_notes="Demo record completed.",
    )

    assert fulfillment.status_code == 200
    assert fulfillment.json()["status"] == "FULFILLED"
    assert fulfillment.json()["review_notes"] == "Demo record completed."
    assert fulfillment.json()["fulfilled_at"] is not None


def test_resident_cannot_review_redemption(
    client: TestClient, db_session: Session
):
    _seed_points(db_session, "resident@sabtrack.test")
    resident_auth = _login(client, "resident@sabtrack.test")
    reward = _find_reward(client)
    created = _request_redemption(client, resident_auth, reward["id"])
    assert created.status_code == 201

    response = _review_redemption(
        client, created.json()["id"], "APPROVED", auth=resident_auth
    )

    assert response.status_code == 403
    assert db_session.get(RedemptionRequest, created.json()["id"]).status.value == "PENDING"


def test_cancelling_pending_redemption_refunds_points_and_stock_once(
    client: TestClient, db_session: Session
):
    resident_id = _seed_points(db_session, "resident@sabtrack.test")
    resident_auth = _login(client, "resident@sabtrack.test")
    reward = _find_reward(client)
    created = _request_redemption(client, resident_auth, reward["id"])
    assert created.status_code == 201
    reward_row = db_session.get(RewardItem, reward["id"])
    assert reward_row.stock_quantity == reward["stock_quantity"] - 1
    staff_auth = _login(client, "staff@sabtrack.test")

    cancellation = _review_redemption(
        client, created.json()["id"], "CANCELLED", auth=staff_auth
    )
    assert cancellation.status_code == 200
    assert cancellation.json()["status"] == "CANCELLED"
    assert reward_row.stock_quantity == reward["stock_quantity"]
    refunds = db_session.scalars(
        select(PointsLedger).where(
            PointsLedger.resident_id == resident_id,
            PointsLedger.transaction_type == "REWARD_REFUND",
        )
    ).all()
    assert len(refunds) == 1
    assert refunds[0].points == 1000

    duplicate = _review_redemption(
        client, created.json()["id"], "CANCELLED", auth=staff_auth
    )
    assert duplicate.status_code == 400
    assert len(
        db_session.scalars(
            select(PointsLedger).where(
                PointsLedger.resident_id == resident_id,
                PointsLedger.transaction_type == "REWARD_REFUND",
            )
        ).all()
    ) == 1
    assert reward_row.stock_quantity == reward["stock_quantity"]


def test_redemption_review_rejects_invalid_status_transition(
    client: TestClient, db_session: Session
):
    _seed_points(db_session, "resident@sabtrack.test")
    resident_auth = _login(client, "resident@sabtrack.test")
    reward = _find_reward(client)
    created = _request_redemption(client, resident_auth, reward["id"])
    assert created.status_code == 201
    staff_auth = _login(client, "staff@sabtrack.test")

    pending_to_fulfilled = _review_redemption(
        client, created.json()["id"], "FULFILLED", auth=staff_auth
    )
    assert pending_to_fulfilled.status_code == 400
    approval = _review_redemption(
        client, created.json()["id"], "APPROVED", auth=staff_auth
    )
    assert approval.status_code == 200
    approved_to_cancelled = _review_redemption(
        client, created.json()["id"], "CANCELLED", auth=staff_auth
    )

    assert approved_to_cancelled.status_code == 400
    assert db_session.get(
        RedemptionRequest, created.json()["id"]
    ).status.value == "APPROVED"
    assert db_session.scalar(
        select(PointsLedger.id).where(
            PointsLedger.transaction_type == "REWARD_REFUND"
        )
    ) is None


def test_my_redemptions_only_returns_current_resident_requests(
    client: TestClient, db_session: Session
):
    _seed_points(db_session, "resident@sabtrack.test")
    resident_auth = _login(client, "resident@sabtrack.test")
    staff = db_session.scalar(select(User).where(User.email == "staff@sabtrack.test"))
    assert staff is not None
    reward = _find_reward(client)
    own_redemption = _request_redemption(client, resident_auth, reward["id"])
    assert own_redemption.status_code == 201
    other_redemption = RedemptionRequest(
        resident_id=staff.id,
        reward_id=reward["id"],
        points_spent=1000,
        claim_code="OTHER123",
    )
    db_session.add(other_redemption)
    db_session.commit()

    response = client.get(
        "/api/v1/gamification/my-redemptions",
        cookies={settings.SESSION_COOKIE_NAME: resident_auth[1]},
    )

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [own_redemption.json()["id"]]
    assert all(item["resident_id"] != staff.id for item in response.json())
    assert db_session.get(RedemptionRequest, other_redemption.id) is not None


def test_reward_descriptions_disclose_in_app_demonstration_only(client: TestClient):
    response = client.get("/api/v1/gamification/rewards")

    assert response.status_code == 200
    assert response.json()
    for reward in response.json():
        description = reward["description"].lower()
        assert "in-app academic demonstration only" in description
        assert "does not issue mobile credit or physical goods" in description


def _submit_claim(
    client: TestClient,
    activity_type: str,
    points_requested: int = 75,
    auth: tuple[str, str] | None = None,
):
    resident_csrf, resident_cookie = auth or _login(client, "resident@sabtrack.test")
    response = client.post(
        "/api/v1/gamification/claims",
        json={
            "activity_type": activity_type,
            "activity_title": "Verified civic activity",
            "description": "Detailed proof of a civic activity for staff review.",
            "points_requested": points_requested,
        },
        headers={"x-csrf-token": resident_csrf},
        cookies={settings.SESSION_COOKIE_NAME: resident_cookie},
    )
    return response, resident_cookie


def _approve_claim(
    client: TestClient,
    claim_id: int,
    points_awarded: int | None = None,
    auth: tuple[str, str] | None = None,
):
    staff_csrf, staff_cookie = auth or _login(client, "staff@sabtrack.test")
    payload = {"status": "APPROVED"}
    if points_awarded is not None:
        payload["points_awarded"] = points_awarded
    return client.patch(
        f"/api/v1/gamification/claims/{claim_id}/review",
        json=payload,
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )


def test_approved_segregation_claim_awards_exactly_25_points(
    client: TestClient, db_session: Session
):
    claim_response, resident_cookie = _submit_claim(
        client,
        "SEGREGATION",
        points_requested=75,
    )
    assert claim_response.status_code == 201
    claim_id = claim_response.json()["id"]

    approval = _approve_claim(client, claim_id)

    assert approval.status_code == 200
    assert approval.json().get("activity_type") == "SEGREGATION"
    resident_id = claim_response.json()["resident_id"]
    awards = db_session.scalars(
        select(PointsLedger).where(PointsLedger.resident_id == resident_id)
    ).all()
    assert [(entry.points, getattr(entry, "task_key", None)) for entry in awards] == [
        (25, "proper_segregation")
    ]
    assert getattr(awards[0], "task_source_id", None) == str(claim_id)
    summary = client.get(
        "/api/v1/gamification/my-points",
        cookies={settings.SESSION_COOKIE_NAME: resident_cookie},
    ).json()
    award_summary = next(
        item for item in summary["ledger_history"] if item["points"] == 25
    )
    assert award_summary.get("task_key") == "proper_segregation"
    assert award_summary.get("task_source_id") == str(claim_id)


def test_segregation_claim_rejects_custom_point_override(client: TestClient):
    claim_response, _ = _submit_claim(client, "SEGREGATION")
    assert claim_response.status_code == 201

    approval = _approve_claim(
        client,
        claim_response.json()["id"],
        points_awarded=60,
    )

    assert approval.status_code == 400
    assert "fixed" in approval.json()["error"]["message"].lower()


def test_waste_warrior_awards_100_points_on_tenth_new_segregation_claim_only(
    client: TestClient, db_session: Session
):
    resident_user = db_session.scalar(
        select(User).where(User.email == "resident@sabtrack.test")
    )
    assert resident_user is not None
    resident_id = resident_user.id

    db_session.add_all(
        [
            ParticipationClaim(
                resident_id=resident_id,
                activity_title=f"Pre-launch activity {index}",
                description="Previously approved claim, not a new task award.",
                points_requested=25,
                status=ClaimStatus.APPROVED,
                is_demo_data=True,
            )
            for index in range(9)
        ]
    )
    db_session.commit()

    resident_auth = _login(client, "resident@sabtrack.test")
    tasks_response = client.get(
        "/api/v1/gamification/tasks",
        cookies={settings.SESSION_COOKIE_NAME: resident_auth[1]},
    )
    warrior = next(task for task in tasks_response.json() if task["id"] == "waste_warrior")
    assert warrior["status"] == "AVAILABLE"
    assert warrior["progress_current"] == 0

    staff_auth = _login(client, "staff@sabtrack.test")
    for index in range(11):
        claim_response, _ = _submit_claim(
            client,
            "SEGREGATION",
            points_requested=75,
            auth=resident_auth,
        )
        assert claim_response.status_code == 201
        review = _approve_claim(
            client,
            claim_response.json()["id"],
            auth=staff_auth,
        )
        assert review.status_code == 200
        if index == 0:
            tasks_response = client.get(
                "/api/v1/gamification/tasks",
                cookies={settings.SESSION_COOKIE_NAME: resident_auth[1]},
            )
            warrior = next(
                task for task in tasks_response.json() if task["id"] == "waste_warrior"
            )
            assert warrior["status"] == "IN_PROGRESS"
            assert warrior["progress_current"] == 1

    entries = db_session.scalars(
        select(PointsLedger).where(PointsLedger.resident_id == resident_id)
    ).all()
    assert sum(entry.points for entry in entries) == 375
    assert sum(
        1 for entry in entries if getattr(entry, "task_key", None) == "waste_warrior"
    ) == 1
    task_awards = [
        entry
        for entry in entries
        if getattr(entry, "task_key", None) == "proper_segregation"
    ]
    assert len(task_awards) == 11
    assert {getattr(entry, "task_source_id", None) for entry in task_awards} == {
        str(claim.id)
        for claim in db_session.scalars(
            select(ParticipationClaim).where(
                ParticipationClaim.resident_id == resident_id,
                ParticipationClaim.status == ClaimStatus.APPROVED,
            )
        ).all()
        if claim.activity_title == "Verified civic activity"
    }

    tasks_response = client.get(
        "/api/v1/gamification/tasks",
        cookies={settings.SESSION_COOKIE_NAME: resident_auth[1]},
    )
    warrior = next(task for task in tasks_response.json() if task["id"] == "waste_warrior")
    assert warrior["status"] == "COMPLETED"
    assert warrior["progress_current"] == 10


def test_leaderboard_orders_points_preserves_tie_break_and_includes_true_current_rank(
    client: TestClient, db_session: Session
):
    _, resident_cookie = _login(client, "resident@sabtrack.test")
    current_resident = db_session.scalar(
        select(User).where(User.email == "resident@sabtrack.test")
    )
    assert current_resident is not None
    area = Area(code="LEADERBOARD-TEST", name="Sabang Purok Test")
    db_session.add(area)
    db_session.flush()
    current_resident.area_id = area.id

    tied_residents = [
        User(
            email=f"leader{index}@sabtrack.test",
            hashed_password="synthetic-test-hash",
            full_name=f"Civic Person {index} Family",
            display_name=f"Tree Planter {index}",
            area_id=area.id,
            is_active=True,
        )
        for index in range(21)
    ]
    db_session.add_all(tied_residents)
    db_session.flush()
    db_session.add(
        PointsLedger(
            resident_id=current_resident.id,
            points=-5,
            transaction_type=TransactionType.CIVIC_BONUS,
            description="Ledger adjustment for rank verification",
        )
    )
    db_session.commit()

    response = client.get(
        "/api/v1/gamification/leaderboard",
        cookies={settings.SESSION_COOKIE_NAME: resident_cookie},
    )

    assert response.status_code == 200
    board = response.json()
    assert [entry["display_name"] for entry in board[:20]] == [f"Tree Planter {index}" for index in range(20)]
    current_entry = next(entry for entry in board if entry["is_current_user"])
    assert current_entry["rank"] == 22
    assert current_entry["display_name"] == "Civic Resident #22"
    assert current_entry["total_points"] == -5


def test_rewards_and_tasks_include_image_url(client: TestClient, db_session: Session):
    # Test rewards endpoint returns image_url for each reward
    rewards_res = client.get("/api/v1/gamification/rewards")
    assert rewards_res.status_code == 200
    rewards = rewards_res.json()
    assert len(rewards) >= 4
    for item in rewards:
        assert "image_url" in item
        assert item["image_url"] is not None
        assert item["image_url"].startswith("/images/rewards/")

    # Test tasks endpoint returns image_url for each civic task
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    _, resident_cookie = _login(client, resident.email)
    tasks_res = client.get(
        "/api/v1/gamification/tasks",
        cookies={settings.SESSION_COOKIE_NAME: resident_cookie},
    )
    assert tasks_res.status_code == 200
    tasks = tasks_res.json()
    assert len(tasks) >= 5
    for task in tasks:
        assert "image_url" in task
        assert task["image_url"] is not None
        assert task["image_url"].startswith("/images/tasks/")

