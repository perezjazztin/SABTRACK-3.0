from datetime import datetime, timezone
from sqlalchemy import select
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.areas.models import Area
from app.modules.identity.models import User
from app.modules.reports.locations import OTHER_SABANG_LOCATION
from app.modules.reports.models import Report, ReportCategory, ReportStatus


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!") -> tuple[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    return data["csrf_token"], res.cookies.get(settings.SESSION_COOKIE_NAME)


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


def test_reporting_outside_resident_area_updates_report_area_and_analytics_without_mutating_profile(
    client: TestClient, db_session,
):
    areas = _seed_sabang_areas(db_session)
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    assert resident is not None
    # Resident's registered area is Sector 2 (e.g. Monte Claro)
    resident.area_id = areas["SECTOR_TUE_FRI"].id
    db_session.commit()

    csrf, cookie = _login(client, "resident@sabtrack.test")
    headers = {"x-csrf-token": csrf}
    cookies = {settings.SESSION_COOKIE_NAME: cookie}

    # Report incident in General Luna St. (outside resident's Sector 2 profile)
    res = client.post(
        "/api/v1/reports",
        json={
            "category": "UNCOLLECTED_GARBAGE",
            "title": "Garbage pile at General Luna waiting shed",
            "description": "Garbage bags stacked beside the public waiting shed since dawn.",
            "incident_location": "General Luna St.",
            "location_text": "Beside the public waiting shed",
            "photo_url": "/api/v1/uploads/demo-other-area.jpg",
        },
        headers=headers,
        cookies=cookies,
    )
    assert res.status_code == 201
    created = res.json()
    assert created["incident_location"] == "General Luna St."
    assert created["location_text"] == "Beside the public waiting shed"
    assert created["area_id"] == areas["GEN_LUNA_ST"].id
    assert created["area_name"] == "General Luna St."

    # Resident profile area_id remains unchanged
    db_session.refresh(resident)
    assert resident.area_id == areas["SECTOR_TUE_FRI"].id

    # Analytics attributes the report to General Luna St., not Sector 2
    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")
    analytics = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert analytics.status_code == 200
    hotspots = analytics.json()["descriptive"]["area_hotspots"]
    assert any(h["area_id"] == areas["GEN_LUNA_ST"].id and h["report_count"] == 1 for h in hotspots)
    assert all(h["area_id"] != areas["SECTOR_TUE_FRI"].id for h in hotspots)


def test_unlisted_location_requires_specific_description_and_remains_unassigned(client: TestClient, db_session):
    _seed_sabang_areas(db_session)
    csrf, cookie = _login(client, "resident@sabtrack.test")
    headers = {"x-csrf-token": csrf}
    cookies = {settings.SESSION_COOKIE_NAME: cookie}

    # Unlisted location with missing/whitespace specific description must fail
    bad = client.post(
        "/api/v1/reports",
        json={
            "category": "ILLEGAL_DUMPING",
            "title": "Illegal dump on boundary alley",
            "description": "Mixed construction and household sacks near the boundary creek.",
            "incident_location": OTHER_SABANG_LOCATION,
            "location_text": "   ",
            "photo_url": "/api/v1/uploads/demo-unlisted.jpg",
        },
        headers=headers,
        cookies=cookies,
    )
    assert bad.status_code == 422

    # Unlisted location claiming an unrelated area_id must be rejected
    tampered = client.post(
        "/api/v1/reports",
        json={
            "category": "ILLEGAL_DUMPING",
            "title": "Illegal dump on boundary alley",
            "description": "Mixed construction and household sacks near the boundary creek.",
            "incident_location": OTHER_SABANG_LOCATION,
            "area_id": 1,
            "location_text": "Sitio Pag-asa, near boundary bridge",
            "photo_url": "/api/v1/uploads/demo-unlisted.jpg",
        },
        headers=headers,
        cookies=cookies,
    )
    assert tampered.status_code == 422

    # Valid unlisted location submission stays unassigned (area_id = None)
    ok = client.post(
        "/api/v1/reports",
        json={
            "category": "ILLEGAL_DUMPING",
            "title": "Illegal dump on boundary alley",
            "description": "Mixed construction and household sacks near the boundary creek.",
            "incident_location": OTHER_SABANG_LOCATION,
            "location_text": "Sitio Pag-asa, near boundary bridge",
            "photo_url": "/api/v1/uploads/demo-unlisted.jpg",
        },
        headers=headers,
        cookies=cookies,
    )
    assert ok.status_code == 201
    data = ok.json()
    assert data["incident_location"] == OTHER_SABANG_LOCATION
    assert data["location_text"] == "Sitio Pag-asa, near boundary bridge"
    assert data["area_id"] is None
    assert data["area_name"] is None


def test_backend_rejects_missing_invalid_or_manipulated_location_inputs(client: TestClient, db_session):
    areas = _seed_sabang_areas(db_session)
    csrf, cookie = _login(client, "resident@sabtrack.test")
    headers = {"x-csrf-token": csrf}
    cookies = {settings.SESSION_COOKIE_NAME: cookie}

    base = {
        "category": "OVERFLOWING_BIN",
        "title": "Overflowing waste receptacle",
        "description": "Waste bin has spilled onto the pedestrian walkway.",
        "photo_url": "/api/v1/uploads/demo-invalid.jpg",
    }

    invalid_payloads = [
        # Missing incident_location
        {**base, "location_text": "Block 5, beside the basketball court"},
        # Empty / whitespace incident_location
        {**base, "incident_location": "   ", "location_text": "Block 5, beside the basketball court"},
        # Disallowed overview option or sector heading
        {**base, "incident_location": "All Barangay Sabang (Full Overview)", "location_text": "Corner store"},
        {**base, "incident_location": "Sector 2", "location_text": "Block 5, beside court"},
        # Unrecognized location outside Barangay Sabang
        {**base, "incident_location": "Barangay Balintawak", "location_text": "Near market"},
        # Manipulated area_id conflicting with Monte Claro (Sector 2)
        {
            **base,
            "incident_location": "Monte Claro",
            "area_id": areas["GEN_LUNA_ST"].id,
            "location_text": "Block 5, beside court",
        },
        {
            **base,
            "incident_location": "Monte Claro",
            "area_id": 99999,
            "location_text": "Block 5, beside court",
        },
        # Empty / whitespace / too-short location_text
        {**base, "incident_location": "Monte Claro", "location_text": ""},
        {**base, "incident_location": "Monte Claro", "location_text": "     "},
        {**base, "incident_location": "Monte Claro", "location_text": "ab"},
    ]

    for payload in invalid_payloads:
        res = client.post("/api/v1/reports", json=payload, headers=headers, cookies=cookies)
        assert res.status_code == 422, f"Expected 422 for payload {payload}, got {res.status_code}"

    # Verify zero incomplete reports were persisted
    assert db_session.scalars(select(Report)).all() == []


def test_staff_search_and_area_filter_and_historical_report_preservation(client: TestClient, db_session):
    areas = _seed_sabang_areas(db_session)
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    assert resident is not None

    # Pre-existing historical report without incident_location
    historical = Report(
        resident_id=resident.id,
        area_id=areas["GEN_LUNA_ST"].id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Legacy uncollected waste",
        description="Historical report created before structured dropdown.",
        location_text="Old waiting shed near market",
        incident_location=None,
        photo_url="/api/v1/uploads/demo-legacy.jpg",
        status=ReportStatus.SUBMITTED,
        is_demo_data=True,
        created_at=datetime(2026, 5, 1, tzinfo=timezone.utc),
    )
    db_session.add(historical)
    db_session.commit()

    csrf, cookie = _login(client, "resident@sabtrack.test")
    headers = {"x-csrf-token": csrf}
    cookies = {settings.SESSION_COOKIE_NAME: cookie}

    # New structured report in Sector 2 (Monte Claro)
    r_monte = client.post(
        "/api/v1/reports",
        json={
            "category": "OVERFLOWING_BIN",
            "title": "Bin overflow at Monte Claro park",
            "description": "Commercial waste bins overflowing near subdivision gate.",
            "incident_location": "Monte Claro",
            "location_text": "Block 5, beside the basketball court",
            "photo_url": "/api/v1/uploads/demo-monte.jpg",
        },
        headers=headers,
        cookies=cookies,
    )
    assert r_monte.status_code == 201
    monte_id = r_monte.json()["id"]

    # Unlisted location report
    r_other = client.post(
        "/api/v1/reports",
        json={
            "category": "ILLEGAL_DUMPING",
            "title": "Unlisted creek dumping",
            "description": "Dumped sacks near unlisted easement path.",
            "incident_location": OTHER_SABANG_LOCATION,
            "location_text": "Sitio Masagana creek easement",
            "photo_url": "/api/v1/uploads/demo-other.jpg",
        },
        headers=headers,
        cookies=cookies,
    )
    assert r_other.status_code == 201

    # Editing incident_location re-maps area_id on the server
    edit_res = client.patch(
        f"/api/v1/reports/{monte_id}",
        json={
            "category": "OVERFLOWING_BIN",
            "title": "Bin overflow at P. Laygo corner",
            "description": "Commercial waste bins overflowing near subdivision gate.",
            "incident_location": "City Park & 105",
            "location_text": "Corner near entrance guardhouse",
        },
        headers=headers,
        cookies=cookies,
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["incident_location"] == "City Park & 105"
    assert edit_res.json()["area_id"] == areas["SECTOR_WED_SAT"].id

    # Staff can search by street, landmark, or sector name and filter by area/unassigned across complete dataset
    _, staff_cookie = _login(client, "staff@sabtrack.test")
    staff_cookies = {settings.SESSION_COOKIE_NAME: staff_cookie}

    by_street = client.get("/api/v1/reports?search=City%20Park", cookies=staff_cookies).json()
    assert [item["id"] for item in by_street["items"]] == [monte_id]

    by_landmark = client.get("/api/v1/reports?search=guardhouse", cookies=staff_cookies).json()
    assert [item["id"] for item in by_landmark["items"]] == [monte_id]

    by_sector_name = client.get("/api/v1/reports?search=Wednesday", cookies=staff_cookies).json()
    assert [item["id"] for item in by_sector_name["items"]] == [monte_id]

    by_area_filter = client.get(
        f"/api/v1/reports?area_id={areas['GEN_LUNA_ST'].id}",
        cookies=staff_cookies,
    ).json()
    assert [item["id"] for item in by_area_filter["items"]] == [historical.id]
    assert by_area_filter["items"][0]["location_text"] == "Old waiting shed near market"
    assert by_area_filter["items"][0]["incident_location"] is None

    unassigned = client.get("/api/v1/reports?unassigned_area=true", cookies=staff_cookies).json()
    assert [item["id"] for item in unassigned["items"]] == [r_other.json()["id"]]
