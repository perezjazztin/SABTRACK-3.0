from sqlalchemy import select
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.areas.models import Area
from app.modules.identity.models import User
from app.modules.reports.models import Report, ReportCategory, ReportStatus
from app.modules.schedules.models import DayOfWeek, Schedule, ScheduleNotificationSubscription, WasteType
from tests.conftest import TEST_PASSWORD


def _seed_sabang_areas(db_session) -> dict[str, Area]:
    defs = [
        ("GEN_LUNA_ST", "General Luna St."),
        ("SECTOR_MON_THU", "Sector 1 (Monday & Thursday)"),
        ("SECTOR_TUE_FRI", "Sector 2 (Tuesday & Friday)"),
        ("SECTOR_WED_SAT", "Sector 3 (Wednesday & Saturday)"),
    ]
    areas = {}
    for code, name in defs:
        area = Area(code=code, name=name, is_active=True, is_demo_data=False)
        db_session.add(area)
        areas[code] = area
    db_session.commit()
    for area in areas.values():
        db_session.refresh(area)
    return areas


def _login(client: TestClient, email: str, password: str = TEST_PASSWORD) -> tuple[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    return res.json()["csrf_token"], res.cookies.get(settings.SESSION_COOKIE_NAME)


def test_registration_requires_valid_compatible_residential_location_without_street_address(
    client: TestClient, db_session,
):
    areas = _seed_sabang_areas(db_session)

    # Rejects missing area_id / residential_location, invalid IDs, and incompatible sector+street combinations
    bad_payloads = [
        {"email": "bad1@sabtrack.test", "password": "ValidPassword1", "full_name": "Bad One"},
        {
            "email": "bad2@sabtrack.test",
            "password": "ValidPassword1",
            "full_name": "Bad Two",
            "area_id": areas["SECTOR_TUE_FRI"].id,
        },
        {
            "email": "bad3@sabtrack.test",
            "password": "ValidPassword1",
            "full_name": "Bad Three",
            "area_id": 9999,
            "residential_location": "Monte Claro",
        },
        {
            "email": "bad4@sabtrack.test",
            "password": "ValidPassword1",
            "full_name": "Bad Four",
            "area_id": areas["SECTOR_MON_THU"].id,
            "residential_location": "Monte Claro",  # Sector 2 street submitted with Sector 1
        },
        {
            "email": "bad5@sabtrack.test",
            "password": "ValidPassword1",
            "full_name": "Bad Five",
            "area_id": areas["SECTOR_TUE_FRI"].id,
            "residential_location": "Other location within Barangay Sabang",
        },
    ]
    for payload in bad_payloads:
        res = client.post("/api/v1/auth/register", json=payload)
        assert res.status_code == 422, f"Expected 422 for {payload}, got {res.status_code}"
        assert db_session.scalar(select(User).where(User.email == payload["email"])) is None

    # Succeeds without any specific house/block/lot address when valid sector + subdivision are provided
    ok = client.post(
        "/api/v1/auth/register",
        json={
            "email": "monte.resident@sabtrack.test",
            "password": "ValidPassword1",
            "full_name": "Monte Resident",
            "resident_id_num": "SAB-2026-4100",
            "area_id": areas["SECTOR_TUE_FRI"].id,
            "residential_location": "monte claro",  # canonicalizes case
        },
    )
    assert ok.status_code == 201
    user_data = ok.json()
    assert user_data["area_id"] == areas["SECTOR_TUE_FRI"].id
    assert user_data["area_name"] == "Sector 2 (Tuesday & Friday)"
    assert user_data["residential_location"] == "Monte Claro"


def test_profile_location_update_preserves_legacy_reports_analytics_and_explicit_reminders(
    client: TestClient, db_session,
):
    areas = _seed_sabang_areas(db_session)
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    assert resident is not None
    # Start as a legacy resident with incomplete geographical data (residential_location=None, area_id=None)
    assert resident.area_id is None and resident.residential_location is None

    # Pre-existing report submitted under General Luna St.
    report = Report(
        resident_id=resident.id,
        area_id=areas["GEN_LUNA_ST"].id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Existing report on General Luna St.",
        description="Old bags piled near public waiting shed.",
        incident_location="General Luna St.",
        location_text="Beside the public waiting shed",
        photo_url="/api/v1/uploads/demo-legacy.jpg",
        status=ReportStatus.SUBMITTED,
        is_demo_data=False,
    )
    # Explicit schedule reminder subscription
    sched = Schedule(
        area_id=areas["SECTOR_TUE_FRI"].id,
        day_of_week=DayOfWeek.TUESDAY,
        waste_type=WasteType.BIODEGRADABLE,
        start_time="06:00 AM",
        end_time="10:00 AM",
        is_active=True,
        is_demo_data=False,
    )
    db_session.add_all([report, sched])
    db_session.commit()
    db_session.refresh(sched)

    sub = ScheduleNotificationSubscription(
        schedule_id=sched.id,
        user_id=resident.id,
        recipient_email=resident.email,
        resident_name=resident.full_name,
        is_active=True,
    )
    db_session.add(sub)
    db_session.commit()

    # Legacy resident can still sign in and access /auth/me
    csrf, cookie = _login(client, "resident@sabtrack.test")
    headers = {"x-csrf-token": csrf}
    cookies = {settings.SESSION_COOKIE_NAME: cookie}
    me = client.get("/api/v1/auth/me", cookies=cookies)
    assert me.status_code == 200
    assert me.json()["user"]["residential_location"] is None

    # Rejects missing CSRF or incompatible sector+street without modifying DB
    assert client.patch(
        "/api/v1/auth/me/residential-location",
        json={"area_id": areas["SECTOR_MON_THU"].id, "residential_location": "Centro"},
        cookies=cookies,
    ).status_code == 403

    bad_combo = client.patch(
        "/api/v1/auth/me/residential-location",
        json={"area_id": areas["SECTOR_MON_THU"].id, "residential_location": "Monte Claro"},
        headers=headers,
        cookies=cookies,
    )
    assert bad_combo.status_code == 422
    db_session.refresh(resident)
    assert resident.area_id is None and resident.residential_location is None

    # Rejects account mismatch on expected_account_id
    conflict = client.patch(
        f"/api/v1/auth/me/residential-location?expected_account_id={resident.id + 999}",
        json={"area_id": areas["SECTOR_MON_THU"].id, "residential_location": "Centro"},
        headers=headers,
        cookies=cookies,
    )
    assert conflict.status_code == 409

    # Valid update persists in DB and reflects immediately in /auth/me
    updated = client.patch(
        f"/api/v1/auth/me/residential-location?expected_account_id={resident.id}",
        json={"area_id": areas["SECTOR_MON_THU"].id, "residential_location": "Centro"},
        headers=headers,
        cookies=cookies,
    )
    assert updated.status_code == 200
    assert updated.json()["area_id"] == areas["SECTOR_MON_THU"].id
    assert updated.json()["area_name"] == "Sector 1 (Monday & Thursday)"
    assert updated.json()["residential_location"] == "Centro"

    me_after = client.get("/api/v1/auth/me", cookies=cookies).json()["user"]
    assert me_after["area_id"] == areas["SECTOR_MON_THU"].id
    assert me_after["residential_location"] == "Centro"

    # Historical report and analytics remain under GEN_LUNA_ST, NOT SECTOR_MON_THU
    db_session.refresh(report)
    assert report.area_id == areas["GEN_LUNA_ST"].id
    assert report.incident_location == "General Luna St."
    assert report.location_text == "Beside the public waiting shed"

    # Explicit reminder subscription is preserved untouched
    db_session.refresh(sub)
    assert sub.is_active is True and sub.schedule_id == sched.id

    # Non-residents cannot update resident location endpoint
    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")
    assert client.patch(
        "/api/v1/auth/me/residential-location",
        json={"area_id": areas["SECTOR_MON_THU"].id, "residential_location": "Centro"},
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    ).status_code == 403

    # Analytics preserves historical report under General Luna St.
    analytics = client.get(
        "/api/v1/analytics/overview",
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    ).json()
    hotspots = analytics["descriptive"]["area_hotspots"]
    assert any(h["area_id"] == areas["GEN_LUNA_ST"].id and h["report_count"] == 1 for h in hotspots)
    assert all(h["area_id"] != areas["SECTOR_MON_THU"].id for h in hotspots)


def test_sector_form_resolves_by_code_when_ids_differ(db_session):
    from fastapi import HTTPException
    from app.modules.reports.locations import resolve_residential_location
    import pytest

    area = Area(code="SECTOR_TUE_FRI", name="Sector 2", is_active=True)
    db_session.add(area)
    db_session.commit()
    assert area.id != 3
    assert resolve_residential_location(db_session, 3, "Monte Claro", "SECTOR_TUE_FRI") == (
        area.id, "Monte Claro"
    )
    with pytest.raises(HTTPException):
        resolve_residential_location(db_session, 3, "Centro", "SECTOR_TUE_FRI")
    area.is_active = False
    db_session.commit()
    with pytest.raises(HTTPException):
        resolve_residential_location(db_session, 3, "Monte Claro", "SECTOR_TUE_FRI")
