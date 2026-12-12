from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from app.modules.areas.models import Area
from app.modules.reports.models import Report, ReportCategory, ReportStatus
from app.core.config import settings
from app.modules.analytics.assistant import resolve_dates
from tests.test_analytics import _login


def test_analytics_chat(client, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    csrf, cookie = _login(client, "resident@sabtrack.test")
    created = client.post(
        "/api/v1/reports", headers={"x-csrf-token": csrf},
        cookies={settings.SESSION_COOKIE_NAME: cookie},
        json={
            "category": "ILLEGAL_DUMPING", "title": "Dumped bags near the public road",
            "description": "Several waste bags were left on the road this morning.",
            "incident_location": "General Luna St.", "location_text": "Beside the public waiting shed",
            "photo_url": "/api/v1/uploads/demo-analytics-report.jpg",
        },
    )
    assert created.status_code == 201
    for role in ("resident", "staff", "admin"):
        csrf, cookie = _login(client, role + "@sabtrack.test")
        if role == "admin":
            overview = client.get("/api/v1/analytics/overview?days=30&dataset_mode=production",
                                  cookies={settings.SESSION_COOKIE_NAME: cookie}).json()
            assert overview["total_reports"] > 0
        for topic in ("summary", "trend", "areas", "categories", "forecast", "actions"):
            res = client.post("/api/v1/analytics/ask?days=30&dataset_mode=production",
                              headers={"x-csrf-token": csrf},
                              cookies={settings.SESSION_COOKIE_NAME: cookie},
                              json={"question": topic})
            if role != "admin":
                assert res.status_code == 403
                break
            assert res.status_code == 200, res.text
            assert res.json()["topic"] == topic
            assert "Last 30 days" in res.json()["reply"]
            assert "General Luna" not in res.text
            if topic == "summary":
                assert res.json()["reply"].startswith(f"{overview['total_reports']} reports")
            if topic == "forecast":
                assert "Forecast unavailable" in res.json()["reply"]


def test_question_scope_matches_database_and_dashboard(client, db_session, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    area = Area(name="Purok 8 Centro", code="PRK-08", is_demo_data=False)
    db_session.add(area)
    db_session.flush()
    now = datetime.now(timezone.utc)
    for age in range(42):
        db_session.add(Report(
            area_id=area.id, resident_id=1, category=ReportCategory.ILLEGAL_DUMPING,
            title="Collection", description="Test report", location_text="Centro",
            status=ReportStatus.RESOLVED if age % 2 else ReportStatus.SUBMITTED,
            is_demo_data=False, created_at=now-timedelta(days=age),
        ))
    db_session.commit()
    csrf, cookie = _login(client, "admin@sabtrack.test")
    cookies = {settings.SESSION_COOKIE_NAME: cookie}

    def ask(question, previous="", **scope):
        response = client.post(
            "/api/v1/analytics/ask", params={"dataset_mode": "production", "days": 30, **scope},
            headers={"x-csrf-token": csrf}, cookies=cookies,
            json={"question": question, "previous_topic": previous},
        )
        assert response.status_code == 200, response.text
        return response.json()

    result = ask("How many illegal dumping reports were submitted in Purok 8 in the last 7 days?")
    scope = result["filters"]
    assert scope["area_id"] == area.id and scope["days"] == 7 and "status" not in scope
    assert scope["category"] == "ILLEGAL_DUMPING"
    count = db_session.scalar(select(func.count(Report.id)).where(
        Report.area_id == area.id, Report.created_at > now-timedelta(days=7)))
    assert count == 7 and result["reply"].startswith(f"{count} reports")
    dashboard = client.get("/api/v1/analytics/overview", params=scope, cookies=cookies).json()
    assert dashboard["total_reports"] == count
    assert f"{dashboard['resolution_rate_pct']}%" in result["reply"]
    resolved = ask("What about resolved reports?", "summary", **scope)
    assert resolved["filters"]["status"] == "RESOLVED"
    assert resolved["reply"].startswith("3 reports")
    assert "filters" not in ask("How many reports in Purok 999?")
    assert "filters" not in ask("Reports from 2026-02-30")
    assert "filters" not in ask("Forecast next 90 days")
    forecast = ask("Forecast the next 14 days", days=42)
    assert forecast["filters"]["horizon_days"] == 14
    overview = client.get("/api/v1/analytics/overview", params=forecast["filters"], cookies=cookies).json()
    projection = overview["predictive"]["projected_horizon_reports"]
    assert projection is not None and str(projection) in forecast["reply"]
    assert "Purok 8 Centro" in ask("Show area hotspots")["reply"]
    assert "ILLEGAL_DUMPING" in ask("Show categories")["reply"]
    assert "15 to 15" in ask("Compare reporting trends")["reply"]
    for action in overview["prescriptive"]["recommendations"][:3]:
        assert action["recommended_action"] in ask("Recommend actions", days=42)["reply"]


def test_calendar_scope_and_forecast_overrides():
    today = date(2024, 3, 1)
    scope = {"days": 30}
    resolve_dates("last month", scope, today)
    assert scope == {"start_date": "2024-02-01", "end_date": "2024-02-29", "days": None}
    resolve_dates("last week", scope, today)
    assert scope["start_date"] == "2024-02-19" and scope["end_date"] == "2024-02-25"
    resolve_dates("2024-01-30 to 2024-02-02", scope, today)
    assert scope["start_date"] == "2024-01-30" and scope["end_date"] == "2024-02-02"
    resolve_dates("nakaraang 7 araw", scope, today)
    assert scope == {"days": 7, "start_date": None, "end_date": None}
    resolve_dates("14-day forecast", scope, today)
    assert scope["days"] == 7 and scope["horizon_days"] == 14

    resolve_dates("how many reports in november?", scope, today)
    assert scope["start_date"] == "2023-11-01" and scope["end_date"] == "2023-11-30"
    resolve_dates("reports for february 2024", scope, today)
    assert scope["end_date"] == "2024-02-29"
