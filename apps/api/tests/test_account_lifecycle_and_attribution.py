from datetime import datetime, timedelta, timezone
from starlette.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.core.security import UserRole, generate_session_token, hash_password, hash_token
from app.modules.announcements.models import Announcement, AnnouncementCategory
from app.modules.gamification.models import ClaimActivityType, Initiative, ParticipationClaim, PointsLedger
from app.modules.identity.models import PasswordResetToken, SecurityAuditLog, User
from app.modules.reports.models import Report, ReportCategory, ReportStatus


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    return data["csrf_token"], res.cookies.get(settings.SESSION_COOKIE_NAME)


def test_defense_scenario_archiving_staff_preserves_announcements_and_creator_attribution(
    client: TestClient, db_session
):
    """Reproduces defense issue: archiving a staff creator revokes access while preserving announcements."""
    # Create isolated test staff account
    staff = User(
        email="isolated.staff@sabtrack.test",
        hashed_password=hash_password("ValidPass123"),
        full_name="Kagawad Elena Reyes",
        role=UserRole.BARANGAY_STAFF,
        is_active=True,
        is_archived=False,
    )
    db_session.add(staff)
    db_session.commit()
    db_session.refresh(staff)

    staff_csrf, staff_cookie = _login(client, staff.email, "ValidPass123")
    post_res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Public Typhoon Collection Update",
            "content": "<p>Collection on <strong>Monday</strong> is moved to Tuesday.</p>",
            "category": "EMERGENCY",
            "is_pinned": True,
            "is_public": True,
        },
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert post_res.status_code == 201
    ann_id = post_res.json()["id"]
    assert post_res.json()["author_name"] == "Kagawad Elena Reyes"
    assert post_res.json()["creator_role"] == "Barangay Staff"

    # Admin archives the staff account (must reject empty/whitespace reasons)
    admin_csrf, admin_cookie = _login(client, "admin@sabtrack.test")
    blank_reason_res = client.post(
        f"/api/v1/users/{staff.id}/archive",
        json={"reason": "   "},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert blank_reason_res.status_code == 422

    archive_res = client.post(
        f"/api/v1/users/{staff.id}/archive",
        json={"reason": "End of barangay committee term"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert archive_res.status_code == 200
    archived_user = archive_res.json()
    assert archived_user["is_archived"] is True
    assert archived_user["is_active"] is False
    assert archived_user["archive_reason"] == "End of barangay committee term"

    # Archived account cannot use old session cookie or sign in
    old_session_check = client.get(
        "/api/v1/auth/me",
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert old_session_check.status_code == 401

    login_attempt = client.post(
        "/api/v1/auth/login",
        json={"email": staff.email, "password": "ValidPass123"},
    )
    assert login_attempt.status_code == 403
    assert "archived" in login_attempt.json()["error"]["message"].lower()

    # Password reset cannot reactivate archived account
    raw_reset = generate_session_token()
    db_session.add(
        PasswordResetToken(
            user_id=staff.id,
            token_hash=hash_token(raw_reset),
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        )
    )
    db_session.commit()
    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_reset, "new_password": "NewValidPass1"},
    )
    assert reset_res.status_code == 400

    # Staff announcement STILL exists, stays published, and preserves creator attribution
    admin_list = client.get(
        "/api/v1/announcements?management=true",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert admin_list.status_code == 200
    matching = [a for a in admin_list.json()["items"] if a["id"] == ann_id]
    assert len(matching) == 1
    ann = matching[0]
    assert ann["is_active"] is True
    assert ann["is_public"] is True
    assert ann["author_name"] == "Kagawad Elena Reyes"
    assert ann["creator_role"] == "Barangay Staff"
    assert ann["creator_account_status"] == "ARCHIVED"

    # Scenario B: Admin edits announcement without overwriting original creator attribution
    edit_res = client.patch(
        f"/api/v1/announcements/{ann_id}",
        json={"content": "<p>Collection on <strong>Monday</strong> resumes at <strong>7 AM</strong>.</p>"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert edit_res.status_code == 200
    edited = edit_res.json()
    assert edited["author_name"] == "Kagawad Elena Reyes"
    assert edited["creator_role"] == "Barangay Staff"
    assert edited["last_editor_name"] == "Test Administrator"
    assert edited["last_editor_role"] == "Barangay Administrator"
    assert "<strong>7 AM</strong>" in edited["content"]

    # Resident view sees active announcement cleanly with institutional attribution & zero private remarks
    _, res_cookie = _login(client, "resident@sabtrack.test")
    res_feed = client.get(
        "/api/v1/announcements",
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    assert res_feed.status_code == 200
    res_ann = next(a for a in res_feed.json()["items"] if a["id"] == ann_id)
    assert res_ann["published_by"] == "Barangay Sabang"
    assert res_ann["author_name"] == "Barangay Sabang"
    assert res_ann["author_id"] is None
    assert res_ann["last_editor_name"] is None
    assert res_ann["archive_reason"] is None

    # Scenario H: Public endpoint serves public notice without exposing creator identity or internal metadata
    client.cookies.clear()
    pub_detail = client.get(f"/api/v1/public/announcements/{ann_id}")
    assert pub_detail.status_code == 200
    pub_json = pub_detail.json()
    assert pub_json["published_by"] == "Barangay Sabang"
    assert "Kagawad Elena Reyes" not in str(pub_json)
    assert "End of barangay committee term" not in str(pub_json)

    # Scenario C: Restore archived staff account with mandatory remarks; old cookie stays revoked
    restore_res = client.post(
        f"/api/v1/users/{staff.id}/restore",
        json={"reason": "Reappointed as waste management coordinator"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert restore_res.status_code == 200
    assert restore_res.json()["is_archived"] is False
    assert restore_res.json()["is_active"] is True
    assert client.get("/api/v1/auth/me", cookies={settings.SESSION_COOKIE_NAME: staff_cookie}).status_code == 401
    _login(client, staff.email, "ValidPass123")


def test_announcement_archive_restore_and_missing_creator_fallback(client: TestClient, db_session):
    admin_csrf, admin_cookie = _login(client, "admin@sabtrack.test")

    # Legacy announcement with missing attribution never fabricates a name
    orphan = Announcement(
        title="Legacy Imported Community Bulletin",
        content="Historical notice without recorded creator account reference.",
        category=AnnouncementCategory.GENERAL,
        is_pinned=False,
        is_active=True,
        is_public=False,
        author_id=None,
        creator_name_snapshot=None,
    )
    db_session.add(orphan)
    db_session.commit()
    db_session.refresh(orphan)

    list_res = client.get(
        "/api/v1/announcements?management=true",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    orphan_item = next(a for a in list_res.json()["items"] if a["id"] == orphan.id)
    assert orphan_item["author_name"] == "Creator unavailable"
    assert orphan_item["creator_account_status"] == "UNAVAILABLE"

    # Make public, archive announcement, verify hidden from public, then restore -> stays non-public
    client.patch(
        f"/api/v1/announcements/{orphan.id}/public-visibility",
        json={"is_public": True},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    arch_res = client.post(
        f"/api/v1/announcements/{orphan.id}/archive",
        json={"reason": "Notice superseded"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert arch_res.status_code == 200
    assert arch_res.json()["is_active"] is False
    assert arch_res.json()["is_public"] is False

    restore_res = client.post(
        f"/api/v1/announcements/{orphan.id}/restore",
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert restore_res.status_code == 200
    assert restore_res.json()["is_active"] is True
    assert restore_res.json()["is_public"] is False


def test_resident_and_staff_archival_preserves_reports_claims_ledger_and_analytics(
    client: TestClient, db_session
):
    """Verifies Scenarios D, E, F, and G end-to-end."""
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    staff = db_session.scalar(select(User).where(User.email == "staff@sabtrack.test"))

    report = Report(
        resident_id=resident.id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Uncollected bags along corner",
        description="Three garbage sacks left uncollected since Friday morning.",
        location_text="Beside Mabini corner store",
        incident_location="General Luna St.",
        status=ReportStatus.SUBMITTED,
        photo_url="/uploads/evidence-demo.jpg",
    )
    db_session.add(report)
    db_session.flush()

    initiative = Initiative(
        title="Purok Riverbank Clean-Up",
        description="Clean-up participation drive",
        points_reward=25,
        event_date="2026-12-20",
        location="Barangay Sabang Hall",
        is_active=True,
    )
    db_session.add(initiative)
    db_session.flush()

    claim = ParticipationClaim(
        resident_id=resident.id,
        initiative_id=initiative.id,
        activity_title="Joined Saturday Cleanup",
        description="Assisted in sorting recyclable plastics along Purok 1.",
        activity_type=ClaimActivityType.COMMUNITY_CLEANUP,
        points_requested=25,
    )
    db_session.add(claim)
    db_session.commit()

    # Staff reviews both report and participation claim
    staff_csrf, staff_cookie = _login(client, staff.email)
    status_res = client.patch(
        f"/api/v1/reports/{report.id}/status",
        json={"status": "RESOLVED", "remarks": "Collected during morning dispatch."},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert status_res.status_code == 200

    verify_claim = client.patch(
        f"/api/v1/gamification/claims/{claim.id}/review",
        json={"status": "APPROVED", "points_awarded": 25, "review_notes": "Verified photo."},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert verify_claim.status_code == 200

    admin_csrf, admin_cookie = _login(client, "admin@sabtrack.test")
    baseline_res = client.get(
        "/api/v1/analytics/overview?dataset_mode=all",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert baseline_res.status_code == 200
    baseline_analytics = baseline_res.json()

    # Scenario F: Permanent deletion must be blocked (409) when historical records depend on user
    blocked_res_del = client.delete(
        f"/api/v1/users/{resident.id}",
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert blocked_res_del.status_code == 409
    assert "archive this account instead" in blocked_res_del.json()["error"]["message"].lower()

    blocked_staff_del = client.delete(
        f"/api/v1/users/{staff.id}",
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert blocked_staff_del.status_code == 409

    # Archive both resident and staff accounts
    assert (
        client.post(
            f"/api/v1/users/{resident.id}/archive",
            json={"reason": "Resident moved outside barangay"},
            headers={"x-csrf-token": admin_csrf},
            cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/users/{staff.id}/archive",
            json={"reason": "Staff member transferred"},
            headers={"x-csrf-token": admin_csrf},
            cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
        ).status_code
        == 200
    )

    # Report history, actor attribution, participation claim, and points ledger remain intact
    rep_detail = client.get(
        f"/api/v1/reports/{report.id}",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert rep_detail.status_code == 200
    rep_json = rep_detail.json()
    assert rep_json["resident_name"] == "Test Resident"
    assert any(
        h["new_status"] == "RESOLVED" and h["changed_by_name"] == "Test Staff Reviewer"
        for h in rep_json["status_history"]
    )

    ledger_entries = db_session.scalars(
        select(PointsLedger).where(PointsLedger.resident_id == resident.id)
    ).all()
    assert len(ledger_entries) >= 1

    # Account details endpoint returns contribution summary & audit trail
    detail_res = client.get(
        f"/api/v1/users/{resident.id}",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert detail_res.status_code == 200
    assert detail_res.json()["contributions"]["reports_submitted_count"] >= 1
    assert detail_res.json()["contributions"]["has_protected_records"] is True

    # Privacy check: unauthenticated & other resident cannot access archived resident's private details/reports
    other_res = User(
        email="other.resident@sabtrack.test",
        hashed_password=hash_password("ValidPass123"),
        full_name="Other Citizen",
        role=UserRole.RESIDENT,
        is_active=True,
        is_archived=False,
    )
    db_session.add(other_res)
    db_session.commit()
    _, other_cookie = _login(client, other_res.email, "ValidPass123")
    assert (
        client.get(
            f"/api/v1/reports/{report.id}",
            cookies={settings.SESSION_COOKIE_NAME: other_cookie},
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/users/{resident.id}",
            cookies={settings.SESSION_COOKIE_NAME: other_cookie},
        ).status_code
        == 403
    )

    # Scenario G: Business Analytics historical metrics remain identical after account archival
    post_archive_res = client.get(
        "/api/v1/analytics/overview?dataset_mode=all",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert post_archive_res.status_code == 200
    post_archive_analytics = post_archive_res.json()
    assert post_archive_analytics["total_reports"] == baseline_analytics["total_reports"]
    assert post_archive_analytics["resolved_reports"] == baseline_analytics["resolved_reports"]


def test_last_active_admin_cannot_be_archived_or_demoted(client: TestClient, db_session):
    admin_csrf, admin_cookie = _login(client, "admin@sabtrack.test")
    admin_user = db_session.scalar(select(User).where(User.email == "admin@sabtrack.test"))

    # Demoting self fails (400)
    self_demote = client.patch(
        f"/api/v1/users/{admin_user.id}/role",
        json={"role": "BARANGAY_STAFF"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert self_demote.status_code == 400

    # Create a second admin and verify archiving or deleting the *only* remaining active admin fails
    second_admin = User(
        email="second.admin@sabtrack.test",
        hashed_password=hash_password("ValidPass123"),
        full_name="Second Admin",
        role=UserRole.BARANGAY_ADMIN,
        is_active=True,
        is_archived=False,
    )
    db_session.add(second_admin)
    db_session.commit()
    db_session.refresh(second_admin)

    # First admin can archive second admin since first admin remains active
    res = client.post(
        f"/api/v1/users/{second_admin.id}/archive",
        json={"reason": "Temporary admin cleanup"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert res.status_code == 200

    # Attempting to archive self (now the sole active admin) fails
    self_arch = client.post(
        f"/api/v1/users/{admin_user.id}/archive",
        json={"reason": "Attempt self archive"},
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert self_arch.status_code == 400
