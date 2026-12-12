from datetime import date, datetime, timedelta, timezone
from sqlalchemy import text
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.analytics.modeling import (
    build_contiguous_count_series,
    build_model_validation,
    build_predictive_bundle,
    compute_regression_metrics,
    fit_ols_linear_regression,
    predict_ols_series,
)
from app.modules.areas.models import Area
from app.modules.gamification.models import (
    ClaimActivityType,
    ClaimStatus,
    ParticipationClaim,
    PointsLedger,
    TransactionType,
)
from app.modules.reports.models import Report, ReportCategory, ReportStatus, ReportStatusHistory
from tests.conftest import TestingSessionLocal


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    return data["csrf_token"], res.cookies.get(settings.SESSION_COOKIE_NAME)


def test_overview_refresh_matches_sql_after_new_report(client, db_session):
    _, admin_cookie = _login(client, "admin@sabtrack.test")
    scope = {"dataset_mode": "production", "category": "ILLEGAL_DUMPING", "status": "SUBMITTED"}
    cookies = {settings.SESSION_COOKIE_NAME: admin_cookie}
    before = client.get("/api/v1/analytics/overview", params=scope, cookies=cookies)
    assert before.status_code == 200

    resident_csrf, resident_cookie = _login(client, "resident@sabtrack.test")
    created = client.post(
        "/api/v1/reports",
        headers={"x-csrf-token": resident_csrf},
        cookies={settings.SESSION_COOKIE_NAME: resident_cookie},
        json={
            "category": "ILLEGAL_DUMPING",
            "title": "Dumped bags near the public road",
            "description": "Several waste bags were left on the road this morning.",
            "incident_location": "General Luna St.",
            "location_text": "Beside the public waiting shed",
            "photo_url": "/api/v1/uploads/demo-analytics-report.jpg",
        },
    )
    assert created.status_code == 201, created.text

    refreshed = client.get("/api/v1/analytics/overview", params=scope, cookies=cookies)
    assert refreshed.status_code == 200
    report_count = db_session.scalar(text("""
        SELECT COUNT(*) FROM reports
        WHERE is_demo_data = FALSE AND category = 'ILLEGAL_DUMPING' AND status = 'SUBMITTED'
          AND (disposition IS NULL OR
               (disposition = 'ARCHIVED' AND disposition_reason = 'ADMINISTRATIVE_CORRECTION'))
    """))
    result = refreshed.json()
    assert result["total_reports"] == before.json()["total_reports"] + 1 == report_count
    assert sum(point["submitted_count"] for point in result["descriptive"]["historical_trend_series"]) == report_count
    assert "Beside the public waiting shed" not in refreshed.text


def test_analytics_rbac_and_empty_state_handling(client: TestClient):
    """Verifies RBAC (admin/staff allowed, resident/anon denied) and safe zero-denominator handling."""
    csrf_admin, cookie_admin = _login(client, "admin@sabtrack.test")
    res = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total_reports"] == 0
    assert data["resolution_rate_pct"] is None
    assert data["predictive"]["status"] == "INSUFFICIENT_DATA"
    assert data["predictive"]["projected_weekly_reports"] is None
    assert data["model_validation"]["status"] == "INSUFFICIENT_DATA"
    assert data["model_validation"]["out_of_sample_metrics"] is None

    # Staff view allowed
    csrf_staff, cookie_staff = _login(client, "staff@sabtrack.test")
    res_staff = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_staff},
        cookies={settings.SESSION_COOKIE_NAME: cookie_staff},
    )
    assert res_staff.status_code == 200

    # Resident denied
    csrf_res, cookie_res = _login(client, "resident@sabtrack.test")
    res_resident = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_res},
        cookies={settings.SESSION_COOKIE_NAME: cookie_res},
    )
    assert res_resident.status_code == 403

    # Unauthenticated denied
    client.cookies.clear()
    assert client.get("/api/v1/analytics/overview").status_code == 401


def test_descriptive_aggregations_filters_and_insufficient_data_suppression(client: TestClient):
    """Tests descriptive metrics, filters, backlog aging, participation ledger, and dataset isolation."""
    db = TestingSessionLocal()
    now = datetime.now(timezone.utc)
    area1 = Area(code="PRK-01", name="Purok 1 Centro", is_active=True, is_demo_data=False)
    area2 = Area(code="PRK-02", name="Purok 2 Riverside", is_active=True, is_demo_data=False)
    db.add_all([area1, area2])
    db.commit()
    db.refresh(area1)
    db.refresh(area2)

    # 3 real reports in Area 1, 1 demo report in Area 2
    r1 = Report(
        resident_id=1,
        area_id=area1.id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Uncollected sacks",
        description="Left on curb",
        location_text="Waiting Shed P1",
        incident_location="Centro",
        latitude=13.951234,
        longitude=121.161234,
        status=ReportStatus.SUBMITTED,
        is_demo_data=False,
        created_at=now - timedelta(days=10),
    )
    r2 = Report(
        resident_id=1,
        area_id=area1.id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Overflowing corner",
        description="Bins full",
        location_text="Waiting Shed P1",
        incident_location="Centro",
        latitude=999,
        longitude=121.16,
        status=ReportStatus.IN_PROGRESS,
        is_demo_data=False,
        created_at=now - timedelta(days=4),
    )
    r3 = Report(
        resident_id=1,
        area_id=area1.id,
        category=ReportCategory.UNCOLLECTED_GARBAGE,
        title="Cleared heap",
        description="Resolved after 2 days",
        location_text="Market Road",
        status=ReportStatus.RESOLVED,
        is_demo_data=False,
        created_at=now - timedelta(days=3),
        updated_at=now - timedelta(days=1),
    )
    r_demo = Report(
        resident_id=1,
        area_id=area2.id,
        category=ReportCategory.ILLEGAL_DUMPING,
        title="Synthetic demo incident",
        description="Demo only",
        location_text="Demo Bank",
        status=ReportStatus.SUBMITTED,
        is_demo_data=True,
        created_at=now - timedelta(days=1),
    )
    db.add_all([r1, r2, r3, r_demo])
    db.flush()
    db.add(
        ReportStatusHistory(
            report_id=r3.id,
            previous_status="SUBMITTED",
            new_status="RESOLVED",
            changed_by_user_id=1,
            created_at=now - timedelta(days=1),
        )
    )
    db.add(
        ParticipationClaim(
            resident_id=1,
            activity_title="Cleanup Purok 1",
            description="Verified sweep",
            activity_type=ClaimActivityType.COMMUNITY_CLEANUP,
            points_requested=50,
            status=ClaimStatus.APPROVED,
            is_demo_data=False,
        )
    )
    db.add(
        PointsLedger(
            resident_id=1,
            points=50,
            transaction_type=TransactionType.CLAIM_AWARD,
            description="Claim reward",
        )
    )
    demo_claim = ParticipationClaim(
        resident_id=1,
        activity_title="Synthetic Demo Cleanup",
        description="Demo claim",
        activity_type=ClaimActivityType.COMMUNITY_CLEANUP,
        points_requested=100,
        status=ClaimStatus.APPROVED,
        is_demo_data=True,
    )
    db.add(demo_claim)
    db.flush()
    db.add(
        PointsLedger(
            resident_id=1,
            points=100,
            transaction_type=TransactionType.CLAIM_AWARD,
            claim_id=demo_claim.id,
            description="Synthetic claim reward",
        )
    )
    db.commit()
    db.close()

    csrf_admin, cookie_admin = _login(client, "admin@sabtrack.test")

    # 1. Mixed mode returns all 4
    res_all = client.get(
        "/api/v1/analytics/overview",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert res_all.status_code == 200
    data_all = res_all.json()
    assert data_all["total_reports"] == 4
    assert data_all["dataset_profile"]["contains_demo_data"] is True
    assert data_all["dataset_profile"]["production_reports_count"] == 3
    assert data_all["dataset_profile"]["demo_reports_count"] == 1
    assert data_all["predictive"]["status"] == "INSUFFICIENT_DATA"

    # 2. Production-only filter isolates genuine records (excludes synthetic r_demo)
    res_prod = client.get(
        "/api/v1/analytics/overview?dataset_mode=production",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert res_prod.status_code == 200
    data_prod = res_prod.json()
    assert data_prod["total_reports"] == 3
    assert data_prod["dataset_profile"]["contains_demo_data"] is False
    assert data_prod["open_reports"] == 2
    assert data_prod["resolved_reports"] == 1
    assert data_prod["resolution_rate_pct"] == 33.3
    assert data_prod["resolution_performance"]["avg_resolution_days"] == 2.0
    assert data_prod["descriptive"]["top_locations"][0]["location_text"] == "Centro"
    assert data_prod["descriptive"]["top_locations"][0]["count"] == 2
    assert "Waiting Shed P1" not in res_prod.text
    assert "Market Road" not in res_prod.text
    assert data_prod["descriptive"]["geographic_summary"]["points"] == []
    assert data_prod["dataset_profile"]["geocoded_reports_count"] == 1
    assert data_prod["community_engagement"]["claim_approval_rate_pct"] == 100.0
    assert data_prod["community_engagement"]["total_points_distributed"] == 50

    # 3. Demo-only filter isolates synthetic records (excludes production records)
    res_demo = client.get(
        "/api/v1/analytics/overview?dataset_mode=demo",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert res_demo.status_code == 200
    data_demo = res_demo.json()
    assert data_demo["total_reports"] == 1
    assert data_demo["dataset_profile"]["is_demonstration_only"] is True
    assert data_demo["community_engagement"]["total_points_distributed"] == 100


def test_ols_modeling_leakage_prevention_and_validation_math():
    """Unit tests verifying exact OLS math, non-negative clamping, zero-leakage holdout, and CV folds."""
    # Exact linear series: y = 2 + 0.5*t for t = 0..29 (30 observations)
    start = date(2026, 9, 1)
    dates = [(start + timedelta(days=i)).isoformat() for i in range(30)]
    counts = [int(2 + (i // 2)) for i in range(30)]  # noisy step-linear positive trend

    b0, b1 = fit_ols_linear_regression([float(i) for i in range(30)], [float(c) for c in counts])
    assert b1 > 0.4

    # Non-negative clamping applies to negative predictions
    clamped = predict_ols_series(intercept=-5.0, slope=-1.0, x_values=[0.0, 1.0, 2.0])
    assert clamped == [0.0, 0.0, 0.0]

    # Constant test variance -> R2 must be None (no zero division)
    const_metrics = compute_regression_metrics([5, 5, 5], [4.0, 5.0, 6.0])
    assert const_metrics.r2 is None
    assert round(const_metrics.mae, 4) == round(2.0 / 3.0, 4)

    # Predictive bundle check
    pred = build_predictive_bundle(dates=dates, counts=counts, granularity="daily", horizon_days=7)
    assert pred.status == "SUFFICIENT"
    assert pred.trend_direction == "UPWARD"
    assert len(pred.forecast_series) == 7
    assert all(fp.predicted_count >= 0.0 for fp in pred.forecast_series)

    # Leakage prevention check: modifying test split counts MUST NOT change training-split predictions
    val_orig = build_model_validation(
        dates=dates, counts=counts, granularity="daily", is_synthetic_demo_data=False
    )
    assert val_orig.status == "SUFFICIENT"
    assert val_orig.train_size == 24
    assert val_orig.test_size == 6
    assert len(val_orig.cv_folds) >= 2
    # Pre-holdout CV folds must remain strictly before the holdout split
    assert all(f.test_end <= dates[val_orig.train_size - 1] for f in val_orig.cv_folds)
    assert len(val_orig.baseline_comparisons) == 5
    baseline_names = {b.model_name for b in val_orig.baseline_comparisons}
    assert "Seasonal Naive (Prior Weekday, lag=7)" in baseline_names
    assert "Multiple Linear Regression (Time + Weekday)" in baseline_names
    assert len(val_orig.rolling_origin_comparisons) >= 4
    assert val_orig.regression_diagnostics is not None

    mutated_counts = list(counts)
    mutated_counts[-1] = 999  # extreme perturbation strictly in test slice
    mutated_counts[-2] = 999
    val_mutated = build_model_validation(
        dates=dates, counts=mutated_counts, granularity="daily", is_synthetic_demo_data=False
    )

    orig_train_preds = [p.predicted_count for p in val_orig.actual_vs_predicted if p.split == "TRAIN"]
    mut_train_preds = [p.predicted_count for p in val_mutated.actual_vs_predicted if p.split == "TRAIN"]
    orig_test_preds = [p.predicted_count for p in val_orig.actual_vs_predicted if p.split == "TEST"]
    mut_test_preds = [p.predicted_count for p in val_mutated.actual_vs_predicted if p.split == "TEST"]

    assert orig_train_preds == mut_train_preds
    assert orig_test_preds == mut_test_preds  # forecast parameters depend strictly on train!


def test_end_to_end_multiweek_analytics_validation_prescriptive_and_simulator(client: TestClient):
    """Seeds 35 days of reports across DB and verifies full predictive, validation, prescriptive, simulator & AI briefing."""
    db = TestingSessionLocal()
    now = datetime.now(timezone.utc)
    area1 = Area(code="PRK-01", name="Purok 1 Centro", is_active=True, is_demo_data=False)
    db.add(area1)
    db.commit()
    db.refresh(area1)

    reports = []
    # Seed 35 contiguous days with growing report count (1..4/day)
    for d_ago in range(34, -1, -1):
        cnt = 1 if d_ago > 20 else (2 if d_ago > 8 else 4)
        for k in range(cnt):
            reports.append(
                Report(
                    resident_id=1,
                    area_id=area1.id,
                    category=ReportCategory.UNCOLLECTED_GARBAGE,
                    title=f"Daily incident {d_ago}-{k}",
                    description="Test incident",
                    location_text="Main Road Corridor",
                    status=ReportStatus.SUBMITTED if d_ago < 5 else ReportStatus.RESOLVED,
                    is_demo_data=False,
                    created_at=now - timedelta(days=d_ago),
                )
            )
    db.add_all(reports)
    db.commit()
    db.close()

    csrf_admin, cookie_admin = _login(client, "admin@sabtrack.test")
    res = client.get(
        "/api/v1/analytics/overview?horizon_days=14",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert res.status_code == 200
    data = res.json()

    assert data["predictive"]["status"] == "SUFFICIENT"
    assert data["predictive"]["forecast_horizon_days"] == 14
    assert len(data["predictive"]["forecast_series"]) == 14
    assert data["predictive"]["trend_direction"] == "UPWARD"
    assert data["model_validation"]["status"] == "SUFFICIENT"
    assert data["model_validation"]["out_of_sample_metrics"]["mae"] >= 0.0
    assert data["model_validation"]["out_of_sample_metrics"]["rmse"] >= 0.0
    assert len(data["model_validation"]["cv_folds"]) >= 2

    # Prescriptive rules + interactive simulator endpoint
    presc = data["prescriptive"]
    assert len(presc["recommendations"]) >= 2
    triage = next(rec for rec in presc["recommendations"] if rec["action_id"] == "REC-01")
    aged_over_week = sum(
        bucket["count"] for bucket in data["descriptive"]["backlog_aging"]
        if bucket["bucket"] in ("8-14 days", "15+ days")
    )
    assert f'{data["open_reports"]} report(s) remain unresolved' in triage["identified_concern"]
    assert f"{aged_over_week} aged > 7 days" in triage["identified_concern"]

    sim_res = client.post(
        "/api/v1/analytics/prescriptive/simulate",
        json={
            "assumed_daily_resolution_capacity": 10.0,
            "influx_adjustment_pct": 0.0,
            "backlog_focus_share_pct": 60.0,
        },
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert sim_res.status_code == 200
    sim_data = sim_res.json()
    assert sim_data["backlog_trajectory_status"] == "CLEARING"
    assert sim_data["estimated_days_to_clear_backlog"] is not None

    # Grounded narrative summary (admin-only, staff denied)
    nar_res = client.post(
        "/api/v1/analytics/narrative-summary",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert nar_res.status_code == 200
    nar = nar_res.json()
    assert "RA 10173" in nar["governance_disclaimer"]
    assert "74" in nar["executive_summary"]
    assert nar["metrics_snapshot"]["total_reports"] == 74
    assert nar["metrics_snapshot"]["predictive_status"] == "SUFFICIENT"
    assert len(nar["key_findings"]) >= 3
    assert len(nar["recommended_actions"]) >= 1

    # Also verify deterministic fallback engine when Gemini is unavailable
    orig_key = settings.GEMINI_API_KEY
    settings.GEMINI_API_KEY = ""
    try:
        det_res = client.post(
            "/api/v1/analytics/narrative-summary",
            headers={"x-csrf-token": csrf_admin},
            cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
        )
        assert det_res.status_code == 200
        det_nar = det_res.json()
        assert det_nar["model_used"] == "deterministic-grounded-analytics-engine"
        assert "Ordinary Least Squares (OLS)" in det_nar["executive_summary"]
    finally:
        settings.GEMINI_API_KEY = orig_key

    csrf_staff, cookie_staff = _login(client, "staff@sabtrack.test")
    assert (
        client.post(
            "/api/v1/analytics/narrative-summary",
            headers={"x-csrf-token": csrf_staff},
            cookies={settings.SESSION_COOKIE_NAME: cookie_staff},
        ).status_code
        == 403
    )


def test_filtered_narrative_summary_and_simulator_consistency(client: TestClient):
    """Verifies narrative-summary and prescriptive/simulate honor active filters and match overview span_days."""
    db = TestingSessionLocal()
    now = datetime.now(timezone.utc)
    area1 = Area(code="PRK-01", name="Purok 1 Centro", is_active=True, is_demo_data=False)
    area2 = Area(code="PRK-02", name="Purok 2 Riverside", is_active=True, is_demo_data=False)
    area3 = Area(code="PRK-03", name="Purok 3 Empty", is_active=True, is_demo_data=False)
    db.add_all([area1, area2, area3])
    db.commit()
    db.refresh(area1)
    db.refresh(area2)
    db.refresh(area3)
    a1_id, a2_id, a3_id = area1.id, area2.id, area3.id

    db.add_all([
        Report(
            resident_id=1,
            area_id=a1_id,
            category=ReportCategory.UNCOLLECTED_GARBAGE,
            title="Area 1 recent",
            description="Recent",
            location_text="Zone 1",
            status=ReportStatus.SUBMITTED,
            is_demo_data=False,
            created_at=now - timedelta(days=1),
        ),
        Report(
            resident_id=1,
            area_id=a2_id,
            category=ReportCategory.ILLEGAL_DUMPING,
            title="Area 2 old",
            description="Old",
            location_text="Zone 2",
            status=ReportStatus.RESOLVED,
            is_demo_data=False,
            created_at=now - timedelta(days=20),
            updated_at=now - timedelta(days=19),
        ),
    ])
    db.commit()
    db.close()

    csrf_admin, cookie_admin = _login(client, "admin@sabtrack.test")

    # Filtered overview (days=30, area1, lowercase category)
    ov_res = client.get(
        f"/api/v1/analytics/overview?days=30&area_id={a1_id}&category=uncollected_garbage&horizon_days=14",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert ov_res.status_code == 200
    ov = ov_res.json()
    assert ov["total_reports"] == 1
    default_scen = ov["prescriptive"]["default_scenario"]

    # Matching simulate call with default assumptions must match default_scenario exactly
    sim_res = client.post(
        f"/api/v1/analytics/prescriptive/simulate?days=30&area_id={a1_id}&category=uncollected_garbage&horizon_days=14",
        json={
            "assumed_daily_resolution_capacity": default_scen["assumed_daily_resolution_capacity"],
            "influx_adjustment_pct": default_scen["influx_adjustment_pct"],
            "backlog_focus_share_pct": default_scen["backlog_focus_share_pct"],
        },
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert sim_res.status_code == 200
    sim = sim_res.json()
    assert sim["actual_historical_daily_influx"] == default_scen["actual_historical_daily_influx"]
    assert sim["actual_historical_daily_resolution"] == default_scen["actual_historical_daily_resolution"]

    # Narrative summary must reflect the filtered area1 scope (1 report, Purok 1 Centro), not all 2 reports
    orig_key = settings.GEMINI_API_KEY
    settings.GEMINI_API_KEY = ""
    try:
        nar_res = client.post(
            f"/api/v1/analytics/narrative-summary?days=30&area_id={a1_id}&category=uncollected_garbage&horizon_days=14",
            headers={"x-csrf-token": csrf_admin},
            cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
        )
        assert nar_res.status_code == 200
        nar = nar_res.json()
        assert nar["metrics_snapshot"]["total_reports"] == 1
        assert nar["metrics_snapshot"]["primary_hotspot"] == "Purok 1 Centro"
        assert nar["metrics_snapshot"]["forecast_horizon_days"] == 14
    finally:
        settings.GEMINI_API_KEY = orig_key

    # Filtering to empty area3 must keep area3 label rather than 'Unspecified Purok'
    empty_ov = client.get(
        f"/api/v1/analytics/overview?area_id={a3_id}",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    ).json()
    assert empty_ov["total_reports"] == 0
    assert empty_ov["predictive"]["area_forecasts"][0]["area_name"] == "Purok 3 Empty"


def test_observation_cutoff_stability_and_manual_what_if_influx(client: TestClient):
    """Verifies synthetic series stops at confirmed observation cutoff (no trailing fake zeros) and manual influx works."""
    db = TestingSessionLocal()
    now = datetime.now(timezone.utc)
    area1 = Area(code="PRK-CUTOFF", name="Purok Cutoff", is_active=True, is_demo_data=True)
    db.add(area1)
    db.commit()
    db.refresh(area1)

    # 20 consecutive demo days ending 5 days ago (days_ago 24..5)
    reports = [
        Report(
            resident_id=1,
            area_id=area1.id,
            category=ReportCategory.UNCOLLECTED_GARBAGE,
            title=f"Demo report {d_ago}",
            description="Closed observation window test",
            location_text="Main Road",
            status=ReportStatus.SUBMITTED if d_ago < 8 else ReportStatus.RESOLVED,
            is_demo_data=True,
            created_at=now - timedelta(days=d_ago),
        )
        for d_ago in range(24, 4, -1)
    ]
    db.add_all(reports)
    db.commit()
    db.close()

    csrf_admin, cookie_admin = _login(client, "admin@sabtrack.test")
    ov_res = client.get(
        "/api/v1/analytics/overview?dataset_mode=demo",
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert ov_res.status_code == 200
    ov = ov_res.json()
    assert ov["total_reports"] == 20
    # Must be exactly 20 periods (not padded with 5 fake zeros up to today)
    assert ov["dataset_profile"]["aggregated_periods_count"] == 20
    assert ov["dataset_profile"]["observation_cutoff_date"] == ov["dataset_profile"]["data_end_date"]

    # Manual daily influx override in What-If Simulator
    sim_res = client.post(
        "/api/v1/analytics/prescriptive/simulate?dataset_mode=demo",
        json={
            "assumed_daily_resolution_capacity": 6.0,
            "influx_adjustment_pct": 0.0,
            "backlog_focus_share_pct": 50.0,
            "manual_daily_influx": 4.0,
        },
        headers={"x-csrf-token": csrf_admin},
        cookies={settings.SESSION_COOKIE_NAME: cookie_admin},
    )
    assert sim_res.status_code == 200
    sim = sim_res.json()
    assert sim["uses_manual_influx"] is True
    assert sim["forecast_source"] == "MANUAL_SCENARIO_INPUT"
    assert sim["scenario_daily_influx"] == 4.0
    assert sim["net_daily_backlog_change"] == -2.0
    assert sim["backlog_trajectory_status"] == "CLEARING"


def test_comparison_and_scope_preserve_eligible_reports(db_session):
    from app.modules.analytics.service import AnalyticsService
    from app.modules.identity.models import is_seed_account

    assert is_seed_account("resident.001@sabtrack.example")
    assert is_seed_account("resident.demo@sabtrack.local")
    assert not is_seed_account("demolition@other.test")
    area = Area(name="Centro", code="CENTRO", is_demo_data=False)
    db_session.add(area)
    db_session.flush()
    for day, category, reason in [
        (1, "ILLEGAL_DUMPING", None), (2, "OTHER", None),
        (8, "ILLEGAL_DUMPING", None), (9, "ILLEGAL_DUMPING", None),
        (10, "ILLEGAL_DUMPING", None), (11, "OTHER", "ADMINISTRATIVE_CORRECTION"),
        (12, "OTHER", "DUPLICATE"), (13, "OTHER", "INVALID"),
    ]:
        db_session.add(Report(
            resident_id=1, area_id=area.id if category != "OTHER" else None,
            title="Pickup", description="Incident", location_text="Centro",
            category=category, status="SUBMITTED", is_demo_data=False,
            created_at=datetime(2025, 1, day, 5, tzinfo=timezone.utc),
            disposition="ARCHIVED" if reason else None, disposition_reason=reason,
        ))
    db_session.commit()
    filters = dict(start_date="2025-01-01", end_date="2025-01-14", dataset_mode="production")
    result = AnalyticsService.get_overview_analytics(db_session, **filters)
    assert result.total_reports == 6 and result.open_reports == 5
    assert result.dataset_profile.unassigned_area_count == 2
    insight = result.decision_insights[0].observation
    assert "had 2 submissions" in insight and "had 4 (+2)" in insight
    assert "Illegal Dumping went from 1 to 3 (+2)" in insight
    selected = AnalyticsService.get_overview_analytics(
        db_session, **filters, area_id=area.id, category="ILLEGAL_DUMPING", granularity="weekly"
    )
    assert selected.total_reports == 4
    assert selected.dataset_profile.aggregated_periods_count == 1
    assert selected.dataset_profile.incomplete_periods_excluded == 2
    assert selected.dataset_profile.reporting_days == 14
    assert sum(p.submitted_count for p in selected.descriptive.historical_trend_series) == 4
    assert selected.area_hotspots[0].severity_level == "NORMAL"
    assert not any(r.category in ("CATEGORY_INTERVENTION", "HOTSPOT_MONITORING")
                   for r in selected.prescriptive.recommendations)


def test_preparation_reconciles_dirty_rows_without_mutating_history(client, db_session):
    from app.modules.analytics.service import AnalyticsService
    from app.modules.reports.schemas import ReportCreate
    from pydantic import ValidationError
    import pytest

    filed = datetime(2025, 8, 15, 16, 0, tzinfo=timezone.utc)
    original = dict(
        resident_id=1, category=ReportCategory.ILLEGAL_DUMPING, title="Waste by shelter",
        description="A pile of garbage", location_text="Beside the waiting shed",
        status=ReportStatus.SUBMITTED, is_demo_data=False, created_at=filed,
    )
    changes = [
        {}, {},  # exact copy
        {"created_at": filed + timedelta(seconds=1)},  # distinct submission
        {"created_at": filed - timedelta(seconds=1)},  # previous day in Manila
        {"is_demo_data": True},  # separate dataset
        {"title": "  "}, {"description": "\t\n"}, {"location_text": " "},
        {"created_at": datetime.now(timezone.utc) + timedelta(days=2)},
        {"disposition": "ARCHIVED", "disposition_reason": "DUPLICATE"},
        {"disposition": "WITHDRAWN"}, {"disposition": "ARCHIVED", "disposition_reason": "INVALID"},
        {"title": "Legacy coordinate", "latitude": 123.0, "longitude": 121.0},
        {"title": "Unknown status"},
    ]
    db_session.add_all([Report(**{**original, **change}) for change in changes])
    db_session.commit()
    db_session.execute(text("UPDATE reports SET status='UNKNOWN' WHERE title='Unknown status'"))
    db_session.commit()
    result = AnalyticsService.get_overview_analytics(db_session)
    profile = result.dataset_profile
    assert profile.source_rows == len(changes) == 14
    assert profile.excluded_duplicates == 2
    assert profile.excluded_invalid == 5
    assert profile.excluded_lifecycle == 2
    assert result.total_reports == profile.total_reports_in_scope == 5
    assert profile.geocoded_reports_count == 0
    assert profile.production_reports_count == 4 and profile.demo_reports_count == 1
    assert sum(point.submitted_count for point in result.descriptive.historical_trend_series) == 5
    scoped = AnalyticsService.get_overview_analytics(
        db_session, start_date="2025-08-16", end_date="2025-08-16", dataset_mode="production"
    )
    assert scoped.total_reports == 3
    assert scoped.dataset_profile.source_rows == 11
    assert db_session.scalar(text("SELECT COUNT(*) FROM reports")) == len(changes)
    _login(client, "admin@sabtrack.test")
    for query in ("start_date=bad", "start_date=2025-01-08&end_date=2025-01-01", "status=UNKNOWN"):
        assert client.get("/api/v1/analytics/overview?" + query).status_code == 422
    payload = dict(category="OTHER", title="  Waste by shelter  ", description="  Left near the fence  ",
                   location_text="Main road", incident_location="General Luna St.", photo_url="/photo.jpg")
    assert ReportCreate(**payload).title == "Waste by shelter"
    for field in ("title", "description"):
        with pytest.raises(ValidationError):
            ReportCreate(**{**payload, field: " " * 20})
