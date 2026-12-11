import pytest
from starlette.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.areas.models import Area


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


@pytest.fixture
def test_area(db_session: Session) -> Area:
    area = Area(code="ZONE-A", name="Purok Ilang-Ilang", is_active=True, is_demo_data=True)
    db_session.add(area)
    db_session.commit()
    db_session.refresh(area)
    return area


def test_admin_can_create_schedule(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    payload = {
        "area_id": test_area.id,
        "day_of_week": "MONDAY",
        "waste_type": "BIODEGRADABLE",
        "start_time": "06:00 AM",
        "end_time": "09:00 AM",
        "notes": "Place green bins curbside before 6 AM",
    }

    res = client.post(
        "/api/v1/schedules",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 201
    data = res.json()
    assert data["area_id"] == test_area.id
    assert data["day_of_week"] == "MONDAY"
    assert data["waste_type"] == "BIODEGRADABLE"
    assert data["start_time"] == "06:00 AM"


def test_resident_cannot_create_schedule(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "resident@sabtrack.test")

    payload = {
        "area_id": test_area.id,
        "day_of_week": "TUESDAY",
        "waste_type": "NON_BIODEGRADABLE",
        "start_time": "07:00 AM",
        "end_time": "10:00 AM",
    }

    res = client.post(
        "/api/v1/schedules",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    # 403 Forbidden because resident lacks schedules:manage permission
    assert res.status_code == 403


def test_anyone_can_read_and_filter_schedules(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # Create 2 schedules
    client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "WEDNESDAY",
            "waste_type": "RECYCLABLE",
            "start_time": "08:00 AM",
            "end_time": "11:00 AM",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    # Read without filter
    res = client.get("/api/v1/schedules")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 1

    # Filter by area_id
    res_filtered = client.get(f"/api/v1/schedules?area_id={test_area.id}")
    assert res_filtered.status_code == 200
    assert len(res_filtered.json()["items"]) >= 1


def test_admin_can_deactivate_schedule(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # Create schedule
    create_res = client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "FRIDAY",
            "waste_type": "BIODEGRADABLE",
            "start_time": "06:00 AM",
            "end_time": "09:00 AM",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    schedule_id = create_res.json()["id"]

    # Deactivate
    del_res = client.delete(
        f"/api/v1/schedules/{schedule_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert del_res.status_code == 200

    # Verify not in active list
    list_res = client.get(f"/api/v1/schedules?area_id={test_area.id}")
    active_ids = [s["id"] for s in list_res.json()["items"]]
    assert schedule_id not in active_ids


def test_admin_can_broadcast_advisory(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    payload = {
        "area_id": test_area.id,
        "title": "Truck 3 Hydraulic Maintenance Delay",
        "message": "Collection scheduled for Oct 25 morning will proceed starting 1:00 PM due to truck maintenance.",
        "advisory_type": "DELAY",
        "effective_date": "2026-10-25",
    }

    res = client.post(
        "/api/v1/schedules/advisories",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["title"] == payload["title"]
    assert data["advisory_type"] == "DELAY"

    # Read advisories
    adv_res = client.get("/api/v1/schedules/advisories")
    assert adv_res.status_code == 200
    assert adv_res.json()["total"] >= 1


def test_user_can_subscribe_schedule_email_notification(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # Create a schedule
    create_res = client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "THURSDAY",
            "waste_type": "RECYCLABLE",
            "start_time": "08:00 AM",
            "end_time": "11:00 AM",
            "notes": "Bring dry recyclables to collection gate",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    schedule_id = create_res.json()["id"]

    # Subscribe with explicit email
    resident_csrf, _ = _login(client, "resident@sabtrack.test")
    sub_res = client.post(
        f"/api/v1/schedules/{schedule_id}/notify",
        json={"email": "sabang.resident@example.com"},
        headers={"x-csrf-token": resident_csrf},
    )
    assert sub_res.status_code == 200
    data = sub_res.json()
    assert data["schedule_id"] == schedule_id
    assert data["recipient_email"] == "sabang.resident@example.com"
    assert "Subscription saved" in data["message"]
    assert data["confirmation_sent"] is False
    assert data["day_of_week"] == "THURSDAY"
    assert data["waste_type"] == "RECYCLABLE"


def test_authenticated_resident_can_subscribe_using_session_email(client: TestClient, test_area: Area):
    admin_csrf, admin_session = _login(client, "admin@sabtrack.test")

    create_res = client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "SATURDAY",
            "waste_type": "SPECIAL_HAZARDOUS",
            "start_time": "09:00 AM",
            "end_time": "12:00 PM",
        },
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_session},
    )
    schedule_id = create_res.json()["id"]

    # Login as resident
    resident_csrf, resident_session = _login(client, "resident@sabtrack.test")

    # Post with empty email, expecting fallback to session user email
    sub_res = client.post(
        f"/api/v1/schedules/{schedule_id}/notify",
        json={},
        headers={"x-csrf-token": resident_csrf},
        cookies={settings.SESSION_COOKIE_NAME: resident_session},
    )
    assert sub_res.status_code == 200
    assert sub_res.json()["recipient_email"] == "resident@sabtrack.test"


def test_subscribe_requires_session_and_csrf_and_valid_schedule(client: TestClient):
    path = "/api/v1/schedules/9999/notify"
    assert client.post(path, json={"email": "resident@example.com"}).status_code == 401
    csrf, _ = _login(client, "resident@sabtrack.test")
    assert client.post(path, json={}).status_code == 403
    headers = {"x-csrf-token": csrf}

    for email in ("not-an-email", "resident@@example.com", "resident @example.com", "resident.@example.com"):
        bad_email_res = client.post(path, json={"email": email}, headers=headers)
        assert bad_email_res.status_code == 400

    not_found_res = client.post(path, json={"email": "resident@example.com"}, headers=headers)
    assert not_found_res.status_code == 404

def test_admin_can_update_schedule(client: TestClient, test_area: Area):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # 1. Create schedule
    create_res = client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "MONDAY",
            "waste_type": "BIODEGRADABLE",
            "start_time": "06:00 AM",
            "end_time": "09:00 AM",
            "notes": "Original note",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert create_res.status_code == 201
    schedule_id = create_res.json()["id"]

    # 2. Update schedule
    update_res = client.put(
        f"/api/v1/schedules/{schedule_id}",
        json={
            "day_of_week": "TUESDAY",
            "waste_type": "RECYCLABLE",
            "start_time": "07:00 AM",
            "end_time": "10:00 AM",
            "notes": "Updated note: dry recyclables only",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert update_res.status_code == 200
    data = update_res.json()
    assert data["day_of_week"] == "TUESDAY"
    assert data["waste_type"] == "RECYCLABLE"
    assert data["start_time"] == "07:00 AM"
    assert data["end_time"] == "10:00 AM"
    assert data["notes"] == "Updated note: dry recyclables only"


def test_resident_cannot_update_schedule(client: TestClient, test_area: Area):
    # Admin creates schedule
    admin_csrf, admin_session = _login(client, "admin@sabtrack.test")
    create_res = client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "WEDNESDAY",
            "waste_type": "BIODEGRADABLE",
            "start_time": "06:00 AM",
            "end_time": "09:00 AM",
        },
        headers={"x-csrf-token": admin_csrf},
        cookies={settings.SESSION_COOKIE_NAME: admin_session},
    )
    schedule_id = create_res.json()["id"]

    # Resident tries to update schedule
    res_csrf, res_session = _login(client, "resident@sabtrack.test")
    update_res = client.put(
        f"/api/v1/schedules/{schedule_id}",
        json={"day_of_week": "THURSDAY"},
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_session},
    )
    assert update_res.status_code == 403


def test_schedule_reminder_dispatches_day_before_and_on_day_without_duplicates(
    client: TestClient,
    db_session,
    test_area: Area,
    monkeypatch,
):
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.modules.notifications.service import email_service
    from app.modules.schedules.models import Schedule, ScheduleNotificationSubscription, DayOfWeek, WasteType
    from app.modules.schedules.service import dispatch_due_schedule_reminders

    manila_tz = timezone(timedelta(hours=8))
    sched = Schedule(
        area_id=test_area.id,
        day_of_week=DayOfWeek.FRIDAY,
        waste_type=WasteType.BIODEGRADABLE,
        start_time="06:00 AM",
        end_time="09:00 AM",
        is_active=True,
    )
    db_session.add(sched)
    db_session.commit()
    db_session.refresh(sched)

    sent_calls = []

    def fake_send_schedule_reminder(**kwargs):
        sent_calls.append(kwargs)
        return True

    monkeypatch.setattr(email_service, "send_schedule_reminder", fake_send_schedule_reminder)

    # Subscribe on Tuesday before testing subsequent reminder dates.
    tuesday = datetime(2026, 12, 1, 10, 0, tzinfo=manila_tz)
    monkeypatch.setattr("app.modules.schedules.service.manila_now", lambda: tuesday)
    csrf, _ = _login(client, "resident@sabtrack.test")
    res = client.post(
        f"/api/v1/schedules/{sched.id}/notify",
        json={"email": "Weekly.Resident@example.com"},
        headers={"x-csrf-token": csrf},
    )
    assert res.status_code == 200
    assert "day before and on the day of" in res.json()["message"].lower()

    sub = db_session.scalar(
        select(ScheduleNotificationSubscription).where(
            ScheduleNotificationSubscription.schedule_id == sched.id,
            ScheduleNotificationSubscription.recipient_email == "weekly.resident@example.com",
        )
    )
    assert sub is not None
    assert sub.is_active is True

    # Reset calls from initial subscription confirmation
    sent_calls.clear()

    # 1. Tuesday (3 days prior): nothing due
    counts = dispatch_due_schedule_reminders(db_session, now_local=tuesday)
    assert counts == {"day_before_sent": 0, "on_day_sent": 0}
    assert len(sent_calls) == 0

    # 2. Thursday (day before Friday 2026-12-04): sends DAY_BEFORE once
    thursday_am = datetime(2026, 12, 3, 8, 0, tzinfo=manila_tz)
    counts = dispatch_due_schedule_reminders(db_session, now_local=thursday_am)
    assert counts == {"day_before_sent": 1, "on_day_sent": 0}
    assert len(sent_calls) == 1
    assert sent_calls[0]["reminder_stage"] == "DAY_BEFORE"
    assert sent_calls[0]["collection_date_str"] == "December 04, 2026"

    # Re-run same Thursday: no duplicate
    thursday_pm = datetime(2026, 12, 3, 18, 0, tzinfo=manila_tz)
    assert dispatch_due_schedule_reminders(db_session, now_local=thursday_pm) == {"day_before_sent": 0, "on_day_sent": 0}
    assert len(sent_calls) == 1

    # 3. Friday morning before 09:00 AM (on collection day): sends ON_DAY once
    friday_early = datetime(2026, 12, 4, 5, 30, tzinfo=manila_tz)
    counts = dispatch_due_schedule_reminders(db_session, now_local=friday_early)
    assert counts == {"day_before_sent": 0, "on_day_sent": 1}
    assert len(sent_calls) == 2
    assert sent_calls[1]["reminder_stage"] == "ON_DAY"
    assert sent_calls[1]["collection_date_str"] == "December 04, 2026"

    # Re-run same Friday: no duplicate
    friday_mid = datetime(2026, 12, 4, 7, 30, tzinfo=manila_tz)
    assert dispatch_due_schedule_reminders(db_session, now_local=friday_mid) == {"day_before_sent": 0, "on_day_sent": 0}
    assert len(sent_calls) == 2

    # 4. Next week Thursday & Friday: sends next cycle reminders
    next_thursday = datetime(2026, 12, 10, 8, 0, tzinfo=manila_tz)
    assert dispatch_due_schedule_reminders(db_session, now_local=next_thursday) == {"day_before_sent": 1, "on_day_sent": 0}
    next_friday = datetime(2026, 12, 11, 5, 30, tzinfo=manila_tz)
    assert dispatch_due_schedule_reminders(db_session, now_local=next_friday) == {"day_before_sent": 0, "on_day_sent": 1}
    assert len(sent_calls) == 4


def test_subscribing_on_day_before_or_collection_day_triggers_immediate_stage(
    db_session,
    test_area: Area,
    monkeypatch,
):
    from datetime import date, datetime, timedelta, timezone
    from app.modules.notifications.service import email_service
    from app.modules.schedules.models import Schedule, DayOfWeek, WasteType
    from app.modules.schedules.service import subscribe_schedule_reminder, dispatch_due_schedule_reminders

    manila_tz = timezone(timedelta(hours=8))
    sched = Schedule(
        area_id=test_area.id,
        day_of_week=DayOfWeek.WEDNESDAY,
        waste_type=WasteType.NON_BIODEGRADABLE,
        start_time="06:00 AM",
        end_time="09:00 AM",
        is_active=True,
    )
    db_session.add(sched)
    db_session.commit()
    db_session.refresh(sched)

    monkeypatch.setattr(email_service, "send_schedule_reminder", lambda **kwargs: True)

    # Subscribing on Tuesday (day before Wednesday 2026-12-02) -> immediate DAY_BEFORE
    tuesday = datetime(2026, 12, 1, 10, 0, tzinfo=manila_tz)
    sub1, stage1, target1, sent1 = subscribe_schedule_reminder(
        db_session, sched, "eve@example.com", now_local=tuesday
    )
    assert sent1 is True
    assert stage1 == "DAY_BEFORE"
    assert target1 == date(2026, 12, 2)
    assert sub1.last_day_before_sent_for_date == date(2026, 12, 2)

    # Scheduler tick on Tuesday should NOT duplicate DAY_BEFORE, but Wednesday morning sends ON_DAY
    assert dispatch_due_schedule_reminders(db_session, now_local=tuesday) == {"day_before_sent": 0, "on_day_sent": 0}
    wednesday_am = datetime(2026, 12, 2, 5, 30, tzinfo=manila_tz)
    assert dispatch_due_schedule_reminders(db_session, now_local=wednesday_am) == {"day_before_sent": 0, "on_day_sent": 1}

    # Subscribing on Wednesday at 07:00 AM (during pickup window) -> immediate ON_DAY
    wednesday_7am = datetime(2026, 12, 2, 7, 0, tzinfo=manila_tz)
    _, stage2, target2, _ = subscribe_schedule_reminder(
        db_session, sched, "morning@example.com", now_local=wednesday_7am
    )
    assert stage2 == "ON_DAY"
    assert target2 == date(2026, 12, 2)

    # Subscribing on Wednesday at 10:30 AM (after 09:00 AM end_time) -> CONFIRMED for next week
    wednesday_late = datetime(2026, 12, 2, 10, 30, tzinfo=manila_tz)
    _, stage3, target3, _ = subscribe_schedule_reminder(
        db_session, sched, "late@example.com", now_local=wednesday_late
    )
    assert stage3 == "CONFIRMED"
    assert target3 == date(2026, 12, 9)

    monkeypatch.setattr(email_service, "send_schedule_reminder", lambda **kwargs: False)
    failed, _, _, sent = subscribe_schedule_reminder(
        db_session, sched, "failed@example.com", now_local=tuesday
    )
    assert sent is False
    assert failed.last_day_before_sent_for_date is None

    monkeypatch.setattr(email_service, "send_schedule_reminder", lambda **kwargs: True)
    retried, retry_stage, _, retry_sent = subscribe_schedule_reminder(
        db_session, sched, "failed@example.com", now_local=tuesday
    )
    assert retry_stage == "DAY_BEFORE"
    assert retry_sent is True
    assert retried.last_day_before_sent_for_date == date(2026, 12, 2)


def test_advisory_broadcast_and_delete_notify_affected_users_by_email(
    client: TestClient,
    db_session: Session,
    test_area: Area,
    tmp_path,
    monkeypatch,
):
    from app.core.security import UserRole, hash_password
    from app.modules.identity.models import User

    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    other_area = Area(code="ZONE-B", name="Purok Sampaguita", is_active=True, is_demo_data=True)
    db_session.add(other_area)
    db_session.commit()
    db_session.refresh(other_area)

    area_resident = User(
        email="area.a.resident@sabtrack.test",
        hashed_password=hash_password("TestSecretPassword123!"),
        full_name="Area A Resident",
        role=UserRole.RESIDENT,
        area_id=test_area.id,
        is_active=True,
    )
    other_area_resident = User(
        email="area.b.resident@sabtrack.test",
        hashed_password=hash_password("TestSecretPassword123!"),
        full_name="Area B Resident",
        role=UserRole.RESIDENT,
        area_id=other_area.id,
        is_active=True,
    )
    db_session.add_all([area_resident, other_area_resident])
    db_session.commit()

    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")
    create_res = client.post(
        "/api/v1/schedules/advisories",
        json={
            "area_id": test_area.id,
            "title": "Holiday Collection Shift",
            "message": "Morning route moved to 8:00 AM.",
            "advisory_type": "HOLIDAY_SUSPENSION",
            "effective_date": "2026-12-25",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert create_res.status_code == 201
    advisory_id = create_res.json()["id"]

    broadcast_html = " ".join(f.read_text(encoding="utf-8") for f in tmp_path.glob("*.html"))
    assert "area.a.resident@sabtrack.test" in broadcast_html
    assert "resident@sabtrack.test" in broadcast_html
    assert "area.b.resident@sabtrack.test" not in broadcast_html
    assert "[ROUTE ADVISORY] Holiday Collection Shift" in broadcast_html

    for f in tmp_path.glob("*.html"):
        f.unlink()

    # Resident cannot delete advisory
    res_csrf, res_session = _login(client, "resident@sabtrack.test")
    forbidden_res = client.delete(
        f"/api/v1/schedules/advisories/{advisory_id}",
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_session},
    )
    assert forbidden_res.status_code == 403

    # Admin deletes advisory and notifies affected users by email
    del_res = client.delete(
        f"/api/v1/schedules/advisories/{advisory_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert del_res.status_code == 200
    assert del_res.json()["id"] == advisory_id

    cancel_html = " ".join(f.read_text(encoding="utf-8") for f in tmp_path.glob("*.html"))
    assert "area.a.resident@sabtrack.test" in cancel_html
    assert "[ADVISORY LIFTED] Holiday Collection Shift" in cancel_html

    # Removed from active advisories and deleting again returns 404
    active_ids = [a["id"] for a in client.get("/api/v1/schedules/advisories").json()["items"]]
    assert advisory_id not in active_ids
    second_del = client.delete(
        f"/api/v1/schedules/advisories/{advisory_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert second_del.status_code == 404


def test_vercel_sends_advisory_emails_inline_and_reminder_loop_isolates_errors(
    client: TestClient,
    db_session: Session,
    test_area: Area,
    monkeypatch,
):
    from datetime import datetime, timedelta, timezone
    from fastapi import BackgroundTasks
    from app.modules.notifications.service import email_service
    from app.modules.schedules.models import Schedule, ScheduleNotificationSubscription, DayOfWeek, WasteType
    from app.modules.schedules.service import dispatch_due_schedule_reminders

    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.setattr(BackgroundTasks, "add_task", lambda *args, **kwargs: pytest.fail("BackgroundTasks skipped on Vercel"))

    adv_calls = []
    monkeypatch.setattr(email_service, "send_advisory_broadcast", lambda **kw: adv_calls.append(kw) or 1)

    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")
    adv_res = client.post(
        "/api/v1/schedules/advisories",
        json={
            "area_id": test_area.id,
            "title": "Inline Advisory Test",
            "message": "Truck delayed by 30 mins.",
            "advisory_type": "DELAY",
            "effective_date": "2026-12-26",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert adv_res.status_code == 201
    assert len(adv_calls) == 1

    manila_tz = timezone(timedelta(hours=8))
    sched = Schedule(
        area_id=test_area.id,
        day_of_week=DayOfWeek.FRIDAY,
        waste_type=WasteType.BIODEGRADABLE,
        start_time="06:00 AM",
        end_time="09:00 AM",
        is_active=True,
    )
    db_session.add(sched)
    db_session.commit()
    db_session.refresh(sched)

    sub_fail = ScheduleNotificationSubscription(schedule_id=sched.id, recipient_email="fail@example.com", is_active=True)
    sub_ok = ScheduleNotificationSubscription(schedule_id=sched.id, recipient_email="ok@example.com", is_active=True)
    db_session.add_all([sub_fail, sub_ok])
    db_session.commit()

    def flaky_send(**kwargs):
        if kwargs["to_email"] == "fail@example.com":
            raise RuntimeError("transient error")
        return True

    monkeypatch.setattr(email_service, "send_schedule_reminder", flaky_send)
    thursday = datetime(2026, 12, 3, 8, 0, tzinfo=manila_tz)
    counts = dispatch_due_schedule_reminders(db_session, now_local=thursday)
    assert counts == {"day_before_sent": 1, "on_day_sent": 0}
    db_session.refresh(sub_fail)
    db_session.refresh(sub_ok)
    assert sub_fail.last_day_before_sent_for_date is None
    assert sub_ok.last_day_before_sent_for_date is not None
