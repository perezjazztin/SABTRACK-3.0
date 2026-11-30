import pytest
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.areas.models import Area
from app.modules.reports.models import Report, ReportCategory, ReportStatus
from tests.conftest import TestingSessionLocal


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


def test_admin_can_access_analytics_overview(client: TestClient):
    """Verifies that an administrator with ANALYTICS_READ can access the analytics overview."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    res = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 200
    data = res.json()
    assert "total_reports" in data
    assert "open_reports" in data
    assert "resolved_reports" in data
    assert "resolution_rate_pct" in data
    assert "category_distribution" in data
    assert "status_distribution" in data
    assert "area_hotspots" in data
    assert "resolution_performance" in data
    assert "community_engagement" in data
    assert "decision_insights" in data
    assert "Step 6" in data["procedure_step"]
    assert "descriptive" in data
    assert "predictive" in data
    assert "prescriptive" in data


def test_staff_can_view_analytics_overview(client: TestClient):
    """Verifies that barangay staff with ANALYTICS_READ can view aggregated analytics in view-only mode."""
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    res = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 200
    data = res.json()
    assert "total_reports" in data
    assert "decision_insights" in data


def test_resident_denied_analytics(client: TestClient):
    """Enforces least-privilege: RESIDENT cannot read analytics."""
    csrf_token, session_cookie = _login(client, "resident@sabtrack.test")

    res = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 403
    data = res.json()
    assert "error" in data
    assert "message" in data["error"]
    assert "permission" in data["error"]["message"].lower()

    # Unauthenticated request
    client.cookies.clear()
    anon_res = client.get("/api/v1/analytics/overview")
    assert anon_res.status_code == 401


def test_analytics_metrics_calculation_and_hotspots(client: TestClient):
    """Validates 6-step analytics calculation: aggregations, hotspot severity grading, and insights."""
    # Seed operational data directly in test database
    db = TestingSessionLocal()
    area1 = Area(code="PRK-01", name="Purok 1 Centro", is_active=True, is_demo_data=False)
    area2 = Area(code="PRK-02", name="Purok 2 Riverside", is_active=True, is_demo_data=False)
    db.add_all([area1, area2])
    db.commit()
    db.refresh(area1)
    db.refresh(area2)
    area1_id = area1.id
    area2_id = area2.id

    # 3 reports in Area 1 (Uncollected garbage), 1 in Area 2 (Illegal dumping)
    r1 = Report(
        resident_id=1,
        area_id=area1_id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Overflowing bin",
        description="Garbage piling up",
        location_text="Corner Purok 1",
        status=ReportStatus.SUBMITTED,
    )
    r2 = Report(
        resident_id=1,
        area_id=area1_id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Uncollected bags",
        description="Trash left behind",
        location_text="Main Road Purok 1",
        status=ReportStatus.IN_PROGRESS,
    )
    r3 = Report(
        resident_id=1,
        area_id=area1_id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Old waste heap",
        description="Cleared yesterday",
        location_text="Purok 1 Alley",
        status=ReportStatus.RESOLVED,
    )
    r4 = Report(
        resident_id=1,
        area_id=area2_id,
        category=ReportCategory.ILLEGAL_DUMPING,
        title="Riverside debris",
        description="Dumping near river",
        location_text="Purok 2 Riverbank",
        status=ReportStatus.SUBMITTED,
    )
    db.add_all([r1, r2, r3, r4])
    db.commit()
    db.close()

    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    res = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 200
    data = res.json()
    assert data["total_reports"] == 4
    assert data["open_reports"] == 3  # 2 SUBMITTED + 1 IN_PROGRESS
    assert data["resolved_reports"] == 1
    assert data["resolution_rate_pct"] == 25.0

    # Area 1: 3 of 4 = 75% -> CRITICAL hotspot
    area1_hotspot = next((h for h in data["area_hotspots"] if h["area_id"] == area1_id), None)
    assert area1_hotspot is not None
    assert area1_hotspot["report_count"] == 3
    assert area1_hotspot["percentage"] == 75.0
    assert area1_hotspot["severity_level"] == "CRITICAL"

    # Category: UNCOLLECTED_GARBAGE is 75% -> Dominant category insight
    assert len(data["category_distribution"]) > 0
    top_cat = data["category_distribution"][0]
    assert top_cat["category"] == "UNCOLLECTED_GARBAGE"
    assert top_cat["percentage"] == 75.0

    # Decision support insights should reflect the hotspot and dominant category
    insights = data["decision_insights"]
    assert len(insights) >= 2
    assert any("Critical Waste Hotspot" in ins["title"] for ins in insights)
    assert any("Dominant Complaint Category" in ins["title"] for ins in insights)


def test_descriptive_and_predictive_analytics_results(client: TestClient):
    """Specifically verifies descriptive historical breakdown and predictive forecasts."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    res = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 200
    data = res.json()

    # 1. Verify Descriptive Analytics
    descriptive = data["descriptive"]
    assert "total_reports" in descriptive
    assert "daily_operational_trend" in descriptive
    assert len(descriptive["daily_operational_trend"]) == 7
    for point in descriptive["daily_operational_trend"]:
        assert "date" in point
        assert "submitted_count" in point
        assert "resolved_count" in point

    # 2. Verify Predictive Analytics
    predictive = data["predictive"]
    assert predictive["forecast_horizon_days"] == 7
    assert predictive["trend_direction"] in ["UPWARD", "DOWNWARD", "STABLE"]
    assert isinstance(predictive["projected_weekly_reports"], (int, float))
    assert isinstance(predictive["projected_truck_runs_needed"], int)
    assert predictive["projected_truck_runs_needed"] >= 1
    assert "area_risk_forecasts" in predictive
    assert len(predictive["area_risk_forecasts"]) > 0

    # Check risk forecast structure
    for forecast in predictive["area_risk_forecasts"]:
        assert "area_name" in forecast
        assert "overflow_probability_pct" in forecast
        assert 0.0 <= forecast["overflow_probability_pct"] <= 100.0
        assert forecast["risk_level"] in ["HIGH_RISK", "MODERATE_RISK", "LOW_RISK"]
        assert "proactive_dispatch_action" in forecast
        assert len(forecast["proactive_dispatch_action"]) > 0

    # 3. Verify Prescriptive Analytics
    prescriptive = data["prescriptive"]
    assert "optimization_strategy" in prescriptive
    assert "prescribed_actions" in prescriptive
    assert len(prescriptive["prescribed_actions"]) >= 2
    for action in prescriptive["prescribed_actions"]:
        assert "action_id" in action
        assert "title" in action
        assert action["category"] in [
            "ROUTING_AND_DISPATCH",
            "CIVIC_INCENTIVES",
            "ENFORCEMENT_AND_MONITORING",
            "INFRASTRUCTURE",
        ]
        assert action["urgency"] in ["IMMEDIATE", "HIGH", "MEDIUM"]
        assert "prescribed_action" in action
        assert "required_resources" in action
        assert "expected_impact" in action
        assert action["impact_score"] >= 0.0

    # Verify Resource Optimization Plan
    resource_alloc = prescriptive["resource_allocation"]
    assert "recommended_truck_runs" in resource_alloc
    assert resource_alloc["recommended_truck_runs"] >= 1
    assert "optimal_fleet_distribution" in resource_alloc
    assert len(resource_alloc["optimal_fleet_distribution"]) >= 2
    for route in resource_alloc["optimal_fleet_distribution"]:
        assert "vehicle_id" in route
        assert "assigned_purok" in route
        assert "collection_window" in route
        assert route["target_capacity_kg"] > 0
        assert route["priority_level"] in ["CRITICAL", "HIGH", "ROUTINE"]

    assert resource_alloc["personnel_deployment_count"] >= 4
    assert resource_alloc["estimated_operational_cost_php"] > 0

    # Verify Impact Simulation
    simulation = prescriptive["impact_simulation"]
    assert "baseline_projected_reports" in simulation
    assert "mitigated_projected_reports" in simulation
    assert simulation["mitigated_projected_reports"] <= simulation["baseline_projected_reports"]
    assert simulation["projected_risk_reduction_pct"] > 0.0
    assert simulation["mitigated_backlog_clearance_days"] <= simulation["baseline_backlog_clearance_days"]
    assert simulation["estimated_cost_savings_php"] >= 0.0



def test_admin_can_generate_narrative_summary(client: TestClient):
    """Verifies that an administrator can generate an AI-assisted executive narrative summary."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    res = client.post(
        "/api/v1/analytics/narrative-summary",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 200
    data = res.json()
    assert "executive_summary" in data
    assert len(data["executive_summary"]) > 50
    assert "key_findings" in data
    assert isinstance(data["key_findings"], list)
    assert len(data["key_findings"]) >= 3
    assert "recommended_actions" in data
    assert isinstance(data["recommended_actions"], list)
    assert len(data["recommended_actions"]) >= 2
    assert "model_used" in data
    assert "governance_disclaimer" in data
    assert "RA 10173" in data["governance_disclaimer"]
    assert "metrics_snapshot" in data
    assert "total_reports" in data["metrics_snapshot"]


def test_non_admin_cannot_generate_narrative_summary(client: TestClient):
    """Verifies that non-admin accounts (resident, staff) cannot access narrative summary generation."""
    # 1. Resident
    csrf_res, cookie_res = _login(client, "resident@sabtrack.test")
    res_resident = client.post(
        "/api/v1/analytics/narrative-summary",
        headers={"x-csrf-token": csrf_res},
        cookies={settings.SESSION_COOKIE_NAME: cookie_res},
    )
    assert res_resident.status_code == 403

    # 2. Staff (view-only on analytics, cannot generate admin executive narrative memo)
    csrf_staff, cookie_staff = _login(client, "staff@sabtrack.test")
    res_staff = client.post(
        "/api/v1/analytics/narrative-summary",
        headers={"x-csrf-token": csrf_staff},
        cookies={settings.SESSION_COOKIE_NAME: cookie_staff},
    )
    assert res_staff.status_code == 403
