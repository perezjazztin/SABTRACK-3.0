"""Comprehensive Verification Test Suite for SABTRACK Synthetic Data & Analytics.

Tests and validates:
1. Exact count: exactly 500 synthetic waste reports.
2. Real data safety: existing real user records untouched throughout all operations.
3. Complete coverage: all 7 areas and all 6 valid waste categories represented.
4. Status & History consistency: chronological progression for all 5 valid statuses.
5. 7-day reporting window: every day of the latest 7-day window contains records.
6. Trend modes: UPWARD, DOWNWARD, and STABLE linear regression trends.
7. Risk tiers: HIGH_RISK, MODERATE_RISK, and LOW_RISK scenarios simultaneously present and testable.
8. Prescriptive analytics: dynamic prescriptive action items, fleet routes, and simulation savings.
9. Gamification: participation claims and points ledger records properly seeded.
10. Idempotency: re-running seeder does not create duplicates.
"""

import os
import sys
from datetime import datetime, timezone, timedelta
from sqlalchemy import select, func

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

from app.core.database import SessionLocal
from app.modules.reports.models import Report, ReportStatus, ReportCategory, ReportStatusHistory
from app.modules.areas.models import Area
from app.modules.gamification.models import ParticipationClaim, PointsLedger, ClaimStatus
from app.modules.analytics.service import AnalyticsService
import importlib.util

spec = importlib.util.spec_from_file_location(
    "seed_synthetic_reports",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "seed-synthetic-reports.py")),
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
seed_synthetic_reports = module.seed_synthetic_reports


def verify_analytics_state(expected_trend: str = "UPWARD") -> None:
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        print(f"\n========================================================")
        print(f"--- RUNNING ANALYTICS VERIFICATION (Expected: {expected_trend}) ---")
        print(f"========================================================")

        # 1. Exact Counts
        demo_count = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True))
        real_count = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False))
        
        print(f"[CHECK 1] Demo Reports Count: {demo_count} (Must be EXACTLY 500)")
        assert demo_count == 500, f"Expected 500 demo reports, found {demo_count}"
        
        print(f"[CHECK 2] Real User Reports Count: {real_count} (Must be >= 1)")
        assert real_count >= 1, "Real reports missing or deleted!"

        # Verify real report integrity (ID=4, faithvalencia026@gmail.com)
        real_rep = db.scalar(select(Report).where(Report.is_demo_data == False))
        assert real_rep is not None
        assert real_rep.id == 4
        assert real_rep.resident_id == 5
        print(f"  -> Real report ID=4 untouched: '{real_rep.title}' by resident_id={real_rep.resident_id}")

        # 2. Area Coverage
        areas = db.scalars(select(Area)).all()
        area_ids = {a.id for a in areas}
        demo_area_ids = set(db.scalars(select(Report.area_id).where(Report.is_demo_data == True).distinct()).all())
        
        print(f"[CHECK 3] Area Coverage: {len(demo_area_ids)} / {len(area_ids)} Areas Represented")
        for a in areas:
            cnt = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True, Report.area_id == a.id))
            print(f"  - {a.code:18} ({a.name:32}): {cnt:3} reports")
            assert cnt > 0, f"Area {a.code} has 0 reports!"

        # 3. Category Coverage
        print(f"[CHECK 4] Category Coverage: All 6 Valid Categories Represented")
        for cat in ReportCategory:
            cnt = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True, Report.category == cat))
            pct = round((cnt / 500.0) * 100.0, 1)
            print(f"  - {cat.value:22}: {cnt:3} reports ({pct}%)")
            assert cnt > 0, f"Category {cat.value} has 0 reports!"

        # Verify dominant category is UNCOLLECTED_GARBAGE (>= 40%)
        uncollected_cnt = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True, Report.category == ReportCategory.UNCOLLECTED_GARBAGE))
        assert (uncollected_cnt / 500.0) >= 0.40, "UNCOLLECTED_GARBAGE must be >= 40% for dominant category testing"

        # 4. Status Coverage & History Consistency
        print(f"[CHECK 5] Status Coverage & History Consistency: All 5 Valid Statuses")
        for st in ReportStatus:
            cnt = db.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True, Report.status == st))
            print(f"  - {st.value:15}: {cnt:3} reports")
            assert cnt > 0, f"Status {st.value} has 0 reports!"

        # Sample and verify status histories
        resolved_sample = db.scalars(select(Report).where(Report.is_demo_data == True, Report.status == ReportStatus.RESOLVED).limit(10)).all()
        for r in resolved_sample:
            statuses = [h.new_status for h in r.status_history]
            assert "SUBMITTED" in statuses
            assert "UNDER_REVIEW" in statuses
            assert "IN_PROGRESS" in statuses
            assert "RESOLVED" in statuses
            assert r.updated_at >= r.created_at
        print(f"  -> Audit trail verified: RESOLVED reports have full SUBMITTED->UNDER_REVIEW->IN_PROGRESS->RESOLVED progression.")

        rejected_sample = db.scalars(select(Report).where(Report.is_demo_data == True, Report.status == ReportStatus.REJECTED).limit(5)).all()
        for r in rejected_sample:
            statuses = [h.new_status for h in r.status_history]
            assert "SUBMITTED" in statuses
            assert "REJECTED" in statuses
            assert any(h.remarks for h in r.status_history if h.new_status == "REJECTED")
        print(f"  -> Audit trail verified: REJECTED reports have remarks explaining justification.")

        # 5. Historical Coverage across 90 Days
        oldest_report = db.scalar(select(Report).where(Report.is_demo_data == True).order_by(Report.created_at.asc()))
        newest_report = db.scalar(select(Report).where(Report.is_demo_data == True).order_by(Report.created_at.desc()))
        span_days = (newest_report.created_at - oldest_report.created_at).days
        print(f"[CHECK 6] 90-Day Span Coverage:")
        print(f"  - Oldest Demo Report: {oldest_report.created_at.isoformat()}")
        print(f"  - Newest Demo Report: {newest_report.created_at.isoformat()}")
        print(f"  - Date Span Covered : {span_days} days (Spans ~90 days)")
        assert span_days >= 85, f"Span {span_days} days is less than the required 90-day coverage"

        # 6. Latest 7-day reporting window
        now_date = now.date()
        print(f"[CHECK 7] Recent 7-Day Window Daily Distribution:")
        for i in range(6, -1, -1):
            target_date = now_date - timedelta(days=i)
            day_cnt = db.scalar(
                select(func.count(Report.id)).where(
                    Report.is_demo_data == True,
                    func.date(Report.created_at) == target_date,
                )
            )
            print(f"  - Day {target_date.isoformat()} (t-{i}): {day_cnt} reports")
            assert day_cnt > 0, f"Day {target_date} has 0 reports!"

        # 7. Analytics Engine Execution & Predictive Verification
        overview = AnalyticsService.get_overview_analytics(db)
        print(f"[CHECK 8] Analytics Engine Execution:")
        print(f"  - Total Reports Calculated: {overview.total_reports}")
        print(f"  - Resolution Rate: {overview.resolution_rate_pct}%")
        print(f"  - Avg Resolution Days: {overview.resolution_performance.avg_resolution_days} days")
        print(f"  - Median Resolution Days: {overview.resolution_performance.median_resolution_days} days")
        print(f"  - Trend Direction: {overview.predictive.trend_direction} (Expected: {expected_trend})")
        print(f"  - Projected Weekly Reports: {overview.predictive.projected_weekly_reports}")
        print(f"  - Projected Truck Runs: {overview.predictive.projected_truck_runs_needed}")
        assert overview.predictive.trend_direction == expected_trend, f"Expected trend {expected_trend}, got {overview.predictive.trend_direction}"

        # 8. Risk Level Representation
        risk_levels_present = {item.risk_level for item in overview.predictive.area_risk_forecasts}
        print(f"[CHECK 9] Area Risk Level Scenarios Present: {risk_levels_present}")
        assert "HIGH_RISK" in risk_levels_present, "HIGH_RISK scenario missing!"
        assert "MODERATE_RISK" in risk_levels_present, "MODERATE_RISK scenario missing!"
        assert "LOW_RISK" in risk_levels_present, "LOW_RISK scenario missing!"
        for rf in overview.predictive.area_risk_forecasts:
            print(f"  - {rf.area_name:32}: Overflow Prob={rf.overflow_probability_pct:4.1f}% | Risk={rf.risk_level:13} | Dominant={rf.predicted_dominant_category}")

        # 9. Prescriptive Analytics Verification
        print(f"[CHECK 10] Prescriptive Analytics Actions & Simulation:")
        prescriptive = overview.prescriptive
        assert prescriptive is not None
        assert len(prescriptive.prescribed_actions) >= 3
        for act in prescriptive.prescribed_actions:
            print(f"  - [{act.urgency:9}] {act.action_id}: {act.title}")
        print(f"  - Recommended Truck Runs: {prescriptive.resource_allocation.recommended_truck_runs}")
        print(f"  - Projected Risk Reduction: {prescriptive.impact_simulation.projected_risk_reduction_pct}%")
        print(f"  - Estimated Operational Savings: PHP {prescriptive.impact_simulation.estimated_cost_savings_php:,.2f}")

        # 10. Gamification & Ledger Verification
        claims_awarded = db.scalar(select(func.count(ParticipationClaim.id)).where(ParticipationClaim.status == ClaimStatus.APPROVED))
        points_total = db.scalar(select(func.sum(PointsLedger.points))) or 0
        print(f"[CHECK 11] Gamification & Civic Ledger:")
        print(f"  - Approved Claims Awarded: {claims_awarded}")
        print(f"  - Total SAB-Points in Ledger: {points_total}")
        assert claims_awarded >= 10
        assert points_total >= 400

        print(f"\n>>> ALL VERIFICATION CHECKS PASSED FOR TREND={expected_trend}! <<<\n")

    finally:
        db.close()


def run_full_suite():
    print("\n=======================================================================")
    print("      SABTRACK 3.0 SYNTHETIC DATA & ANALYTICS VERIFICATION SUITE")
    print("=======================================================================")

    # Test 1: Verify current UPWARD trend
    verify_analytics_state(expected_trend="UPWARD")

    # Test 2: Seed and verify DOWNWARD trend
    print("\n>>> Testing Seeder with --trend downward ...")
    seed_synthetic_reports(trend="downward", force=True)
    verify_analytics_state(expected_trend="DOWNWARD")

    # Test 3: Seed and verify STABLE trend
    print("\n>>> Testing Seeder with --trend stable ...")
    seed_synthetic_reports(trend="stable", force=True)
    verify_analytics_state(expected_trend="STABLE")

    # Test 4: Restore to default UPWARD trend for final demonstration
    print("\n>>> Restoring Default Seeding with --trend upward ...")
    seed_synthetic_reports(trend="upward", force=True)
    verify_analytics_state(expected_trend="UPWARD")

    print("\n=======================================================================")
    print("  [SUCCESS] 100% OF VERIFICATION CHECKS PASSED ACROSS ALL SCENARIOS!  ")
    print("=======================================================================\n")


if __name__ == "__main__":
    run_full_suite()
