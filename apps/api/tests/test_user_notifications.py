from sqlalchemy import select
from starlette.testclient import TestClient

from app.core.config import settings
from app.core.security import UserRole, hash_password
from app.modules.areas.models import Area
from app.modules.gamification.models import ClaimActivityType, ClaimStatus, PointsLedger
from app.modules.identity.models import User
from app.modules.notifications.models import UserNotification
from app.modules.notifications.user_notifications import create_notifications_for_users
from app.modules.reports.models import Report, ReportStatus


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    return data["csrf_token"], res.cookies.get(settings.SESSION_COOKIE_NAME)


def _create_second_resident(db_session, email: str = "resident2@sabtrack.test", area_id=None) -> User:
    user = User(
        email=email,
        hashed_password=hash_password("TestSecretPassword123!"),
        full_name="Second Resident",
        role=UserRole.RESIDENT,
        area_id=area_id,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def test_announcements_create_per_user_unread_and_decrement_independently(client: TestClient, db_session):
    resident2 = _create_second_resident(db_session)

    admin_csrf, admin_cookie = _login(client, "admin@sabtrack.test")
    published_ids = []
    for idx in range(3):
        res = client.post(
            "/api/v1/announcements",
            json={
                "title": f"Barangay Notice #{idx + 1}",
                "content": "Official solid waste management bulletin for Barangay Sabang.",
                "category": "CLEANUP_DRIVE" if idx < 2 else "EMERGENCY",
                "is_pinned": False,
            },
            headers={"x-csrf-token": admin_csrf},
            cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
        )
        assert res.status_code == 201
        published_ids.append(res.json()["id"])

    # Admin who authored them should have 0 unread for their own notices
    admin_sum = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    ).json()
    assert admin_sum["module_counts"].get("announcements", 0) == 0

    # Resident 1 sees 3 unread announcements (2 CLEANUP_DRIVE, 1 EMERGENCY)
    res1_csrf, res1_cookie = _login(client, "resident@sabtrack.test")
    sum1 = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    ).json()
    assert sum1["module_counts"]["announcements"] == 3
    assert sum1["sub_counts"]["announcements:CLEANUP_DRIVE"] == 2
    assert sum1["sub_counts"]["announcements:EMERGENCY"] == 1

    # Resident 1 reads 1 announcement -> count drops from 3 to 2
    mark_res = client.post(
        "/api/v1/notifications/mark-read",
        json={"entity_type": "announcement", "entity_id": str(published_ids[0])},
        headers={"x-csrf-token": res1_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    )
    assert mark_res.status_code == 200
    assert mark_res.json()["marked_count"] == 1
    assert mark_res.json()["summary"]["module_counts"]["announcements"] == 2
    assert mark_res.json()["summary"]["sub_counts"]["announcements:CLEANUP_DRIVE"] == 1

    # Repeated viewing does not decrement again
    repeat_res = client.post(
        "/api/v1/notifications/mark-read",
        json={"entity_type": "announcement", "entity_id": str(published_ids[0])},
        headers={"x-csrf-token": res1_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    )
    assert repeat_res.status_code == 200
    assert repeat_res.json()["marked_count"] == 0
    assert repeat_res.json()["summary"]["module_counts"]["announcements"] == 2

    # Sign out & re-login preserves read/unread state
    client.post(
        "/api/v1/auth/logout",
        headers={"x-csrf-token": res1_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    )
    res1_csrf_new, res1_cookie_new = _login(client, "resident@sabtrack.test")
    sum1_after_relogin = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie_new},
    ).json()
    assert sum1_after_relogin["module_counts"]["announcements"] == 2

    # Resident 2 still has all 3 unread announcements untouched
    res2_csrf, res2_cookie = _login(client, resident2.email)
    sum2 = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: res2_cookie},
    ).json()
    assert sum2["module_counts"]["announcements"] == 3

    # Resident 2 marks all announcements as read -> count becomes 0 (key absent)
    mark_all_res = client.post(
        "/api/v1/notifications/mark-all-read",
        json={"module": "announcements"},
        headers={"x-csrf-token": res2_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res2_cookie},
    )
    assert mark_all_res.status_code == 200
    assert mark_all_res.json()["marked_count"] == 3
    assert mark_all_res.json()["summary"]["module_counts"].get("announcements", 0) == 0


def test_report_submission_and_status_updates_notify_correct_roles_without_mutating_records(
    client: TestClient, db_session
):
    resident2 = _create_second_resident(db_session)
    res1_csrf, res1_cookie = _login(client, "resident@sabtrack.test")

    # Resident submits report -> Staff & Admin receive unread report notification
    create_res = client.post(
        "/api/v1/reports",
        json={
            "category": "UNCOLLECTED_GARBAGE",
            "title": "Uncollected Waste at Purok 1",
            "description": "Overflowing waste bags blocking sidewalk.",
            "incident_location": "General Luna St.",
            "location_text": "Purok 1 Main Road",
            "photo_url": "https://example.com/evidence.jpg",
        },
        headers={"x-csrf-token": res1_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    )
    assert create_res.status_code == 201
    report_id = create_res.json()["id"]

    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")
    staff_sum = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    ).json()
    assert staff_sum["module_counts"]["reports"] == 1
    assert staff_sum["sub_counts"]["reports:SUBMITTED"] == 1

    # Staff marks notification read -> Report status remains SUBMITTED (record untouched)
    client.post(
        "/api/v1/notifications/mark-read",
        json={"entity_type": "report", "entity_id": str(report_id)},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    db_report = db_session.get(Report, report_id)
    assert db_report.status == ReportStatus.SUBMITTED

    # Staff transitions report to UNDER_REVIEW, then RESOLVED -> resident gets updated status without ghost UNDER_REVIEW badge
    patch1 = client.patch(
        f"/api/v1/reports/{report_id}/status",
        json={"status": "UNDER_REVIEW", "remarks": "Inspecting site"},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert patch1.status_code == 200

    res1_sum_mid = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    ).json()
    assert res1_sum_mid["module_counts"]["reports"] == 1
    assert res1_sum_mid["sub_counts"].get("reports:UNDER_REVIEW") == 1

    patch2 = client.patch(
        f"/api/v1/reports/{report_id}/status",
        json={"status": "RESOLVED", "remarks": "Collected and cleared"},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert patch2.status_code == 200

    res1_sum_final = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    ).json()
    assert res1_sum_final["module_counts"]["reports"] == 1
    assert res1_sum_final["sub_counts"].get("reports:UNDER_REVIEW", 0) == 0
    assert res1_sum_final["sub_counts"].get("reports:RESOLVED") == 1
    # First report resolved also awards points -> points:history notification
    assert res1_sum_final["module_counts"].get("points", 0) >= 1

    # Second resident should NOT receive another resident's report notifications
    _, res2_cookie = _login(client, resident2.email)
    res2_sum = client.get(
        "/api/v1/notifications/summary",
        cookies={settings.SESSION_COOKIE_NAME: res2_cookie},
    ).json()
    assert res2_sum["module_counts"].get("reports", 0) == 0


def test_schedules_claims_redemptions_and_users_notifications(client: TestClient, db_session):
    area1 = Area(code="SEC1", name="Sector 1", description="Zone 1", is_active=True)
    area2 = Area(code="SEC2", name="Sector 2", description="Zone 2", is_active=True)
    db_session.add_all([area1, area2])
    db_session.commit()
    db_session.refresh(area1)
    db_session.refresh(area2)

    resident2 = _create_second_resident(db_session, email="sector2@sabtrack.test", area_id=area2.id)
    res1 = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    res1.area_id = area1.id
    db_session.commit()

    admin_csrf, admin_cookie = _login(client, "admin@sabtrack.test")

    # Advisory for Sector 1 notifies Sector 1 resident & Staff, NOT Sector 2 resident
    adv_res = client.post(
        "/api/v1/schedules/advisories",
        json={
            "area_id": area1.id,
            "title": "Sector 1 Truck Delay",
            "message": "Morning truck delayed by 30 minutes due to maintenance.",
            "advisory_type": "DELAY",
            "effective_date": "2026-12-02",
        },
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert adv_res.status_code == 201

    res1_csrf, res1_cookie = _login(client, "resident@sabtrack.test")
    _, res2_cookie = _login(client, resident2.email)
    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")

    assert client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: res1_cookie}).json()["module_counts"]["schedules"] == 1
    assert client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: res2_cookie}).json()["module_counts"].get("schedules", 0) == 0
    assert client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: staff_cookie}).json()["module_counts"]["schedules"] == 1

    # Resident 1 submits claim -> Staff gets participation:PENDING; Staff approves -> Resident gets points:history
    claim_res = client.post(
        "/api/v1/gamification/claims",
        json={
            "activity_title": "Sorted Recyclables",
            "description": "Separated clean plastics and cardboard.",
            "activity_type": ClaimActivityType.SEGREGATION.value,
            "points_requested": 25,
        },
        headers={"x-csrf-token": res1_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    )
    assert claim_res.status_code == 201
    claim_id = claim_res.json()["id"]

    staff_part_sum = client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: staff_cookie}).json()
    assert staff_part_sum["module_counts"]["participation"] == 1
    assert staff_part_sum["sub_counts"]["participation:PENDING"] == 1

    rev_res = client.patch(
        f"/api/v1/gamification/claims/{claim_id}/review",
        json={"status": ClaimStatus.APPROVED.value, "review_notes": "Verified photo"},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert rev_res.status_code == 200

    res1_pts_sum = client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: res1_cookie}).json()
    assert res1_pts_sum["module_counts"]["points"] >= 1
    assert res1_pts_sum["sub_counts"]["points:history"] >= 1

    # Staff's PENDING notification was cleared upon review
    staff_after_rev = client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: staff_cookie}).json()
    assert staff_after_rev["sub_counts"].get("participation:PENDING", 0) == 0

    # Admin provisions a user -> other Admin/Staff notified; Resident cannot read Admin notification
    user_res = client.post(
        "/api/v1/users",
        json={
            "email": "newstaff@sabtrack.test",
            "password": "TestSecretPassword123!",
            "full_name": "New Staff Member",
            "role": "BARANGAY_STAFF",
        },
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_cookie},
    )
    assert user_res.status_code == 201

    staff_users_sum = client.get("/api/v1/notifications/summary", cookies={settings.SESSION_COOKIE_NAME: staff_cookie}).json()
    assert staff_users_sum["module_counts"]["users"] == 1

    staff_notifs = client.get(
        "/api/v1/notifications?module=users",
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    ).json()["items"]
    assert len(staff_notifs) == 1
    staff_notif_id = staff_notifs[0]["id"]

    # Resident trying to mark Staff's notification as read receives 404
    forbidden_mark = client.post(
        f"/api/v1/notifications/{staff_notif_id}/read",
        headers={"x-csrf-token": res1_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res1_cookie},
    )
    assert forbidden_mark.status_code == 404


def test_dedup_prevents_duplicate_notifications_and_ws_scoping(client: TestClient, db_session):
    res1 = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    resident2 = _create_second_resident(db_session)

    # Deduplication check
    first = create_notifications_for_users(
        db_session,
        [res1.id],
        module="awareness",
        event_type="MATERIAL_ADDED",
        entity_type="awareness",
        entity_id="guide-1",
        dedup_key="awareness:guide-1",
        title="New Composting Guide",
    )
    second = create_notifications_for_users(
        db_session,
        [res1.id],
        module="awareness",
        event_type="MATERIAL_ADDED",
        entity_type="awareness",
        entity_id="guide-1",
        dedup_key="awareness:guide-1",
        title="New Composting Guide",
    )
    assert first == [res1.id]
    assert second == []

    count = len(
        db_session.scalars(
            select(UserNotification).where(
                UserNotification.recipient_id == res1.id,
                UserNotification.dedup_key == "awareness:guide-1",
            )
        ).all()
    )
    assert count == 1

    # Authenticated WebSocket scoping: only Resident 1 receives Resident 1 notification event
    _, res1_cookie = _login(client, "resident@sabtrack.test")
    _, res2_cookie = _login(client, resident2.email)

    with client.websocket_connect("/api/v1/ws", cookies={settings.SESSION_COOKIE_NAME: res1_cookie}) as ws1:
        handshake1 = ws1.receive_json()
        assert handshake1["authenticated"] is True

        with client.websocket_connect("/api/v1/ws", cookies={settings.SESSION_COOKIE_NAME: res2_cookie}) as ws2:
            handshake2 = ws2.receive_json()
            assert handshake2["authenticated"] is True

            client.cookies.clear()
            with client.websocket_connect("/api/v1/ws") as ws_anon:
                handshake_anon = ws_anon.receive_json()
                assert handshake_anon["authenticated"] is False

                create_notifications_for_users(
                    db_session,
                    [res1.id],
                    module="points",
                    sub_key="history",
                    event_type="POINTS_AWARDED",
                    entity_type="points_ledger",
                    entity_id="999",
                    dedup_key="ledger:999",
                    title="+50 SAB-Points",
                )

                ev1 = ws1.receive_json()
                assert ev1["type"] == "NOTIFICATION_CREATED"
                assert ev1["entity"] == "notifications"

                # ws2 and ws_anon should NOT receive Resident 1's notification; verify via ping/pong
                ws2.send_text("ping")
                assert ws2.receive_text() == "pong"
                ws_anon.send_text("ping")
                assert ws_anon.receive_text() == "pong"
