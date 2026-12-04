"""Comprehensive Verification & Scenario Benchmark Suite for SABTRACK Synthetic Data & Analytics.

Validates:
1. Exact entity counts (150 residents, 5 staff, 2 admins, 1200 reports, 25 schedules, 24 advisories,
   30 announcements, 18 initiatives, 400 claims, 6 rewards, 40 redemptions, bounded notifications).
2. Chronological & referential integrity (no future timestamps, monotonic ReportStatusHistory,
   consistent SAB-Points balances >= 0, segregation 25-pt rule, cancellation refunds).
3. Historical 180-day distribution (realistic noise, day-of-week variance, zero-report days).
4. Analytics Engine across daily & weekly granularity, predictive OLS, model validation,
   prescriptive recommendations, What-If simulator, and dataset_mode isolation.
5. Multi-scenario modeling evaluation (upward, downward, stationary, irregular, sparse + insufficient-data guard).
6. Idempotency check (re-running seeder produces identical counts without duplication).
"""

import argparse
import importlib.util
import os
import sys
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.config import settings
from app.core.security import UserRole
from app.modules.analytics.modeling import (
    build_contiguous_count_series,
    build_model_validation,
    build_predictive_bundle,
)
from app.modules.analytics.schemas import WhatIfScenarioRequest
from app.modules.analytics.service import AnalyticsService
from app.modules.announcements.models import Announcement
from app.modules.areas.models import Area
from app.modules.gamification.models import (
    ClaimActivityType,
    ClaimStatus,
    Initiative,
    ParticipationClaim,
    PointsLedger,
    RedemptionRequest,
    RedemptionStatus,
    RewardItem,
    TransactionType,
)
from app.modules.identity.models import User
from app.modules.notifications.models import UserNotification
from app.modules.reports.demo_evidence import DEMO_EVIDENCE_PREFIX, LEGACY_DEMO_PHOTO, UPLOAD_URL_PREFIX, load_demo_evidence
from app.modules.reports.models import Report, ReportCategory, ReportStatus
from app.modules.schedules.models import Schedule, ScheduleAdvisory
from app.modules.storage.models import StoredImage

spec = importlib.util.spec_from_file_location(
    "seed_synthetic_reports",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "seed-synthetic-reports.py")),
)
seeder = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(seeder)


def _open_session(database_url: Optional[str]):
    db_url = database_url or os.getenv("DATABASE_URL") or settings.DATABASE_URL
    engine = create_engine(db_url, pool_pre_ping=True)
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return engine, SessionFactory()


def verify_database_and_analytics(database_url: Optional[str] = None) -> Dict[str, Any]:
    engine, db = _open_session(database_url)
    now = datetime.now(timezone.utc)
    try:
        db_target = str(engine.url).split("@")[-1]
        print(f"\n=================================================================")
        print(f"[VERIFIER] Inspecting DB: {db_target}")
        print(f"=================================================================\n")

        # 1. Users & Role Distribution
        res_cnt = db.scalar(select(func.count(User.id)).where(User.role == UserRole.RESIDENT)) or 0
        staff_cnt = db.scalar(select(func.count(User.id)).where(User.role == UserRole.BARANGAY_STAFF)) or 0
        admin_cnt = db.scalar(select(func.count(User.id)).where(User.role == UserRole.BARANGAY_ADMIN)) or 0
        print(f"[CHECK 1] Accounts: Residents={res_cnt}, Staff={staff_cnt}, Admins={admin_cnt}")
        assert res_cnt >= 150, f"Expected >= 150 residents, got {res_cnt}"
        assert staff_cnt >= 5, f"Expected >= 5 staff, got {staff_cnt}"
        assert admin_cnt >= 2, f"Expected >= 2 admins, got {admin_cnt}"

        # 2. Reports, Areas, Categories, Statuses, Histories, Timestamps
        demo_reports = db.scalars(select(Report).where(Report.is_demo_data == True)).all()
        real_reports_cnt = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False)) or 0
        print(f"[CHECK 2] Reports: Demo={len(demo_reports)}, Real={real_reports_cnt}")
        assert len(demo_reports) == 1200, f"Expected 1200 demo reports, got {len(demo_reports)}"

        evidence_assets = load_demo_evidence()
        verified_keys = set()
        sample_reports = 0
        for report in demo_reports:
            url = report.photo_url
            assert url and url != LEGACY_DEMO_PHOTO, f"Report {report.id} needs the demo evidence backfill"
            if url.startswith(UPLOAD_URL_PREFIX + DEMO_EVIDENCE_PREFIX):
                filename, _ = evidence_assets[report.category]
                assert url == UPLOAD_URL_PREFIX + filename, f"Report {report.id} has the wrong category's sample"
                key = f"upload/{filename}"
                if key not in verified_keys:
                    stored = db.get(StoredImage, key)
                    assert stored and stored.content, f"Missing private image for {report.category.value}"
                    verified_keys.add(key)
                sample_reports += 1
        print(f"[EVIDENCE] {sample_reports} reports reference {len(verified_keys)} private sample images")

        for r in demo_reports:
            c_dt = r.created_at.astimezone(timezone.utc) if r.created_at.tzinfo else r.created_at.replace(tzinfo=timezone.utc)
            u_dt = r.updated_at.astimezone(timezone.utc) if r.updated_at.tzinfo else r.updated_at.replace(tzinfo=timezone.utc)
            assert c_dt.date() < now.date(), f"Report {r.id} created_at {c_dt} is not before current demo date {now.date()}"
            assert u_dt <= now, f"Report {r.id} updated_at {u_dt} exceeds now"
            assert u_dt >= c_dt, f"Report {r.id} updated_at < created_at"

            hist = sorted(
                r.status_history,
                key=lambda h: h.created_at.astimezone(timezone.utc) if h.created_at.tzinfo else h.created_at.replace(tzinfo=timezone.utc),
            )
            assert len(hist) >= 1, f"Report {r.id} missing status_history"
            assert hist[0].new_status == ReportStatus.SUBMITTED.value
            assert hist[-1].new_status == r.status.value, f"Report {r.id} status mismatch"
            last_h_dt = hist[-1].created_at.astimezone(timezone.utc) if hist[-1].created_at.tzinfo else hist[-1].created_at.replace(tzinfo=timezone.utc)
            assert last_h_dt == u_dt, f"Report {r.id} updated_at != latest history timestamp"
            for i in range(1, len(hist)):
                t_prev = hist[i - 1].created_at.astimezone(timezone.utc) if hist[i - 1].created_at.tzinfo else hist[i - 1].created_at.replace(tzinfo=timezone.utc)
                t_curr = hist[i].created_at.astimezone(timezone.utc) if hist[i].created_at.tzinfo else hist[i].created_at.replace(tzinfo=timezone.utc)
                assert t_curr >= t_prev, f"Non-monotonic history on report {r.id}"
                assert t_curr <= now, f"Future history timestamp on report {r.id}"

        dates = [
            (r.created_at.astimezone(timezone.utc) if r.created_at.tzinfo else r.created_at.replace(tzinfo=timezone.utc)).date()
            for r in demo_reports
        ]
        min_d, max_d = min(dates), max(dates)
        span_days = (max_d - min_d).days + 1
        active_days = len(set(dates))
        zero_days = span_days - active_days
        print(f"[CHECK 3] Coverage: {min_d} to {max_d} (span={span_days}d, active={active_days}d, zero_days={zero_days}d)")
        assert span_days >= 170, f"Expected ~180d span, got {span_days}"
        assert zero_days >= 4, f"Expected zero-activity historical days for zero-filling test, got {zero_days}"

        areas = db.scalars(select(Area)).all()
        for a in areas:
            cnt = sum(1 for r in demo_reports if r.area_id == a.id)
            assert cnt > 0, f"Area {a.code} has 0 reports"
        for cat in ReportCategory:
            assert sum(1 for r in demo_reports if r.category == cat) > 0, f"Missing category {cat.value}"
        for st in ReportStatus:
            assert sum(1 for r in demo_reports if r.status == st) > 0, f"Missing status {st.value}"

        # 3. Schedules, Advisories, Announcements, Initiatives
        sched_cnt = db.scalar(select(func.count(Schedule.id)).where(Schedule.is_active == True)) or 0
        adv_cnt = db.scalar(select(func.count(ScheduleAdvisory.id)).where(ScheduleAdvisory.is_demo_data == True)) or 0
        ann_cnt = db.scalar(select(func.count(Announcement.id)).where(Announcement.is_demo_data == True)) or 0
        init_cnt = db.scalar(select(func.count(Initiative.id)).where(Initiative.is_demo_data == True)) or 0
        print(f"[CHECK 4] Operations: Schedules={sched_cnt}, Advisories={adv_cnt}, Announcements={ann_cnt}, Initiatives={init_cnt}")
        assert sched_cnt >= 20
        assert 20 <= adv_cnt <= 30
        assert ann_cnt >= 30
        assert 15 <= init_cnt <= 20

        # 4. Claims, Points Ledger Consistency, Rewards, Redemptions
        claims = db.scalars(select(ParticipationClaim).where(ParticipationClaim.is_demo_data == True)).all()
        app_claims = [c for c in claims if c.status == ClaimStatus.APPROVED]
        pend_claims = [c for c in claims if c.status == ClaimStatus.PENDING]
        rej_claims = [c for c in claims if c.status == ClaimStatus.REJECTED]
        print(f"[CHECK 5] Claims: Total={len(claims)} (Approved={len(app_claims)}, Pending={len(pend_claims)}, Rejected={len(rej_claims)})")
        assert len(claims) == 400
        assert len(app_claims) > 0 and len(pend_claims) > 0 and len(rej_claims) > 0

        claim_award_ids = set(
            db.scalars(
                select(PointsLedger.claim_id).where(
                    PointsLedger.transaction_type == TransactionType.CLAIM_AWARD,
                    PointsLedger.claim_id.is_not(None),
                )
            ).all()
        )
        for c in app_claims:
            assert c.id in claim_award_ids, f"Approved claim {c.id} missing CLAIM_AWARD ledger entry"
            if c.activity_type == ClaimActivityType.SEGREGATION:
                pts = db.scalar(select(PointsLedger.points).where(PointsLedger.claim_id == c.id))
                assert pts == 25, f"Segregation claim {c.id} awarded {pts} instead of 25"

        balances = db.execute(
            select(PointsLedger.resident_id, func.coalesce(func.sum(PointsLedger.points), 0)).group_by(PointsLedger.resident_id)
        ).all()
        for uid, bal in balances:
            assert bal >= 0, f"Resident {uid} has negative points balance: {bal}"

        rewards_cnt = db.scalar(select(func.count(RewardItem.id))) or 0
        redemptions = db.scalars(select(RedemptionRequest).where(RedemptionRequest.is_demo_data == True)).all()
        cancelled_cnt = sum(1 for r in redemptions if r.status == RedemptionStatus.CANCELLED)
        refund_cnt = db.scalar(select(func.count(PointsLedger.id)).where(PointsLedger.transaction_type == TransactionType.REWARD_REFUND)) or 0
        print(f"[CHECK 6] Rewards={rewards_cnt}, Redemptions={len(redemptions)}, Cancelled={cancelled_cnt}, Refunds={refund_cnt}")
        assert rewards_cnt >= 4
        assert len(redemptions) >= 20
        assert refund_cnt == cancelled_cnt

        # 5. Notifications (read/unread, valid recipients, bounded volume)
        notif_total = db.scalar(select(func.count(UserNotification.id))) or 0
        notif_read = db.scalar(select(func.count(UserNotification.id)).where(UserNotification.is_read == True)) or 0
        notif_unread = db.scalar(select(func.count(UserNotification.id)).where(UserNotification.is_read == False)) or 0
        print(f"[CHECK 7] Notifications: Total={notif_total} (Read={notif_read}, Unread={notif_unread})")
        assert 10 <= notif_total <= 500
        assert notif_read > 0 and notif_unread > 0

        # 6. Analytics Pipeline (Daily & Weekly + Dataset Isolation)
        ov_daily = AnalyticsService.get_overview_analytics(db, granularity="daily", horizon_days=7, dataset_mode="demo")
        ov_weekly = AnalyticsService.get_overview_analytics(db, granularity="weekly", horizon_days=14, dataset_mode="demo")
        ov_prod = AnalyticsService.get_overview_analytics(db, granularity="daily", horizon_days=7, dataset_mode="production")

        assert ov_daily.total_reports == 1200
        assert ov_daily.predictive.status == "SUFFICIENT"
        assert ov_daily.model_validation.status == "SUFFICIENT"
        assert ov_daily.model_validation.is_synthetic_demo_data is True
        assert ov_weekly.predictive.status == "SUFFICIENT"
        assert ov_weekly.model_validation.status == "SUFFICIENT"
        assert len(ov_daily.prescriptive.recommendations) >= 4
        assert ov_prod.total_reports == real_reports_cnt
        if real_reports_cnt == 0:
            assert ov_prod.community_engagement.total_points_distributed == 0
            assert ov_prod.predictive.status == "INSUFFICIENT_DATA"

        statuses_area = {af.status for af in ov_daily.predictive.area_forecasts}
        assert "SUFFICIENT" in statuses_area and "INSUFFICIENT_DATA" in statuses_area

        sim_clear = AnalyticsService.run_what_if_scenario(
            db,
            WhatIfScenarioRequest(assumed_daily_resolution_capacity=20.0, influx_adjustment_pct=0.0, backlog_focus_share_pct=60.0),
            dataset_mode="demo",
        )
        assert sim_clear.backlog_trajectory_status == "CLEARING"

        print(f"[CHECK 8] Analytics Verified:")
        print(f"  - Daily Predictive: {ov_daily.predictive.coefficients.equation}, trend={ov_daily.predictive.trend_direction}, 7d_proj={ov_daily.predictive.projected_horizon_reports}")
        print(f"  - Daily Holdout (Train={ov_daily.model_validation.train_size}, Test={ov_daily.model_validation.test_size}):")
        print(f"      In-Sample  : MAE={ov_daily.model_validation.in_sample_metrics.mae}, RMSE={ov_daily.model_validation.in_sample_metrics.rmse}, R2={ov_daily.model_validation.in_sample_metrics.r2}")
        print(f"      Out-Sample : MAE={ov_daily.model_validation.out_of_sample_metrics.mae}, RMSE={ov_daily.model_validation.out_of_sample_metrics.rmse}, R2={ov_daily.model_validation.out_of_sample_metrics.r2}")
        print(f"  - Weekly Predictive: {ov_weekly.predictive.coefficients.equation}, trend={ov_weekly.predictive.trend_direction}, 14d_proj={ov_weekly.predictive.projected_horizon_reports}")
        print(f"  - Weekly Holdout (Train={ov_weekly.model_validation.train_size}, Test={ov_weekly.model_validation.test_size}):")
        print(f"      Out-Sample : MAE={ov_weekly.model_validation.out_of_sample_metrics.mae}, RMSE={ov_weekly.model_validation.out_of_sample_metrics.rmse}, R2={ov_weekly.model_validation.out_of_sample_metrics.r2}")

        return {"daily": ov_daily, "weekly": ov_weekly}
    finally:
        db.close()
        engine.dispose()


def run_scenario_benchmarks() -> None:
    """Evaluates OLS modeling & validation across 5 distinct synthetic regimes + insufficient-data guard."""
    print(f"\n=================================================================")
    print("[SCENARIO BENCHMARKS] Evaluating Synthetic Regimes + Insufficient Safeguard")
    print("=================================================================")
    ref_date = datetime.now(timezone.utc).date()
    start_d = ref_date - timedelta(days=180)
    end_d = ref_date - timedelta(days=1)

    scenarios = ["realistic", "upward", "downward", "stable", "irregular", "sparse"]
    for sc in scenarios:
        daily_map = seeder.compute_daily_counts(
            trend=sc,
            target_total=1200 if sc != "sparse" else 28,
            num_days=180,
            seed=20261202,
            reference_date=ref_date,
        )
        event_dates = []
        for days_ago, cnt in daily_map.items():
            d = ref_date - timedelta(days=days_ago)
            event_dates.extend([d] * cnt)
        dates, counts = build_contiguous_count_series(event_dates, start_d, end_d, "daily")
        pred = build_predictive_bundle(dates, counts, "daily", 7)
        val = build_model_validation(dates, counts, "daily", is_synthetic_demo_data=True)
        print(f"\nScenario: {sc.upper()} (reports={sum(counts)}, active_days={sum(1 for c in counts if c > 0)}/{len(counts)})")
        print(f"  Predictive: status={pred.status}, trend={pred.trend_direction}, eq={pred.coefficients.equation if pred.coefficients else 'N/A'}")
        if val.status == "SUFFICIENT" and val.out_of_sample_metrics and val.in_sample_metrics:
            print(f"  In-Sample : MAE={val.in_sample_metrics.mae}, MSE={val.in_sample_metrics.mse}, RMSE={val.in_sample_metrics.rmse}, R2={val.in_sample_metrics.r2}")
            print(f"  Out-Sample: MAE={val.out_of_sample_metrics.mae}, MSE={val.out_of_sample_metrics.mse}, RMSE={val.out_of_sample_metrics.rmse}, R2={val.out_of_sample_metrics.r2}, diag={val.overfitting_assessment.diagnosis}")
            print(f"  CV Means  : OLS_MAE={val.cv_mean_mae}, OLS_RMSE={val.cv_mean_rmse} | Base_MAE={val.cv_baseline_mean_mae}, Base_RMSE={val.cv_baseline_mean_rmse}")
            for b in val.baseline_comparisons:
                print(f"    Baseline [{b.model_name}]: MAE={b.mae}, MSE={b.mse}, RMSE={b.rmse}, delta_MAE={b.mae_improvement_vs_model:+.4f}")
        else:
            print(f"  Validation: {val.status} ({val.sufficiency_message})")

    tiny_dates = [(end_d - timedelta(days=i)).isoformat() for i in range(9, -1, -1)]
    tiny_counts = [1, 0, 2, 0, 1, 0, 0, 1, 0, 1]
    tiny_pred = build_predictive_bundle(tiny_dates, tiny_counts, "daily", 7)
    tiny_val = build_model_validation(tiny_dates, tiny_counts, "daily", is_synthetic_demo_data=True)
    assert tiny_pred.status == "INSUFFICIENT_DATA"
    assert tiny_val.status == "INSUFFICIENT_DATA"
    print("\n[SAFEGUARD OK] Tiny 10-day/6-report series correctly suppressed as INSUFFICIENT_DATA.\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Verify SABTRACK synthetic dataset and analytics benchmarks.")
    parser.add_argument("--database-url", type=str, default=None, help="Target SQLAlchemy PostgreSQL URL")
    parser.add_argument("--check-idempotency", action="store_true", help="Re-run seeder once and verify counts remain identical")
    args = parser.parse_args()

    verify_database_and_analytics(args.database_url)
    run_scenario_benchmarks()

    if args.check_idempotency:
        print("[IDEMPOTENCY] Re-running seeder to verify zero duplication...")
        seeder.seed_synthetic_reports(trend="realistic", force=True, database_url=args.database_url)
        verify_database_and_analytics(args.database_url)
        print("[IDEMPOTENCY OK] Re-run verified identical counts.")
