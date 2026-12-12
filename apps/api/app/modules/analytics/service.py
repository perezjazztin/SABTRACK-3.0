import json
import statistics
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

import httpx
from fastapi import HTTPException
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, lazyload, selectinload

from app.core.config import settings
from app.core.logging import logger
from app.modules.analytics.modeling import (
    build_area_forecasts,
    build_contiguous_count_series,
    build_model_validation,
    build_predictive_bundle,
)
from app.modules.analytics.schemas import (
    AnalyticsFilterState,
    AnalyticsOverviewResponse,
    AreaHotspotItem,
    BacklogAgingBucket,
    CategoryBreakdownItem,
    DatasetProfile,
    DayOfWeekCount,
    DecisionSupportInsight,
    DescriptiveAnalytics,
    EngagementMetrics,
    GeographicSummary,
    HeatmapCell,
    LocationFrequencyItem,
    NarrativeSummaryResponse,
    ParticipationTrendPoint,
    PointsLedgerBreakdownItem,
    PrescriptiveAnalytics,
    PrescriptiveRecommendationItem,
    ResolutionMetrics,
    StatusBreakdownItem,
    TrendDataPoint,
    WhatIfScenarioRequest,
    WhatIfScenarioResult,
)
from app.modules.areas.models import Area
from app.modules.gamification.models import (
    CORRECTION_TYPES,
    ClaimStatus,
    Initiative,
    ParticipationClaim,
    PointsLedger,
)
from app.modules.identity.models import is_seed_account, User
from app.modules.reports.preparation import prepared_report_rows
from app.modules.reports.locations import validate_incident_location_choice
from app.modules.reports.models import Report, ReportCategory, ReportStatus, ReportStatusHistory

DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
PH_TZ = timezone(timedelta(hours=8))
STATUS_ORDER = {
    ReportStatus.SUBMITTED.value: 0,
    ReportStatus.UNDER_REVIEW.value: 1,
    ReportStatus.IN_PROGRESS.value: 2,
    ReportStatus.RESOLVED.value: 3,
    ReportStatus.REJECTED.value: 4,
}
OPEN_STATUS_VALUES = {
    ReportStatus.SUBMITTED.value,
    ReportStatus.UNDER_REVIEW.value,
    ReportStatus.IN_PROGRESS.value,
}


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _to_ph_date(dt: datetime) -> date:
    """Converts any DB timestamp to Philippine local calendar date (Asia/Manila, UTC+8)."""
    return _to_utc(dt).astimezone(PH_TZ).date()


def _status_str(status: Any) -> str:
    return status.value if hasattr(status, "value") else str(status)


def _category_str(cat: Any) -> str:
    return cat.value if hasattr(cat, "value") else str(cat)


def _extract_resolved_at(report: Report) -> Optional[datetime]:
    """Finds the earliest RESOLVED transition timestamp chronologically; falls back to updated_at."""
    resolved_entries = [
        _to_utc(h.created_at)
        for h in getattr(report, "status_history", [])
        if not h.action and _status_str(h.new_status) == ReportStatus.RESOLVED.value
    ]
    if resolved_entries:
        return min(resolved_entries)
    if _status_str(report.status) == ReportStatus.RESOLVED.value:
        return _to_utc(report.updated_at)
    return None


def _explain_volume_change(reports, start: date, end: date, today: date, area_map):
    """Compare equal complete calendar windows inside the current report filters."""
    end = min(end, today - timedelta(days=1))
    available = (end - start).days + 1
    width = 28 if available >= 56 else 7 if available >= 14 else available // 2
    if width < 1:
        return None
    mid = end - timedelta(days=width - 1)
    first = mid - timedelta(days=width)
    totals = [0, 0]
    categories = [Counter(), Counter()]
    areas = [Counter(), Counter()]
    for report in reports:
        day = _to_ph_date(report.created_at)
        if first <= day <= end:
            index = int(day >= mid)
            totals[index] += 1
            categories[index][_category_str(report.category).replace("_", " ").title()] += 1
            areas[index][area_map.get(report.area_id, "Unassigned area")] += 1
    before, after = totals
    if not before and not after:
        return None
    change = after - before
    details = [
        f"{first} to {mid - timedelta(days=1)} had {before} submissions. "
        f"{mid} to {end} had {after} ({change:+d})."
    ]
    drivers = []
    for label, (old, new) in (("Category", categories), ("Area", areas)):
        names = sorted(old.keys() | new.keys())
        if len(names) < 2:
            continue
        direction = 1 if change >= 0 else -1
        name = max(names, key=lambda key: direction * (new[key] - old[key]))
        delta = new[name] - old[name]
        if not delta:
            continue
        details.append(
            f"{label} breakdown — {name} went from {old[name]} to {new[name]} ({delta:+d}), "
            f"with all other {label.lower()} groups combined at {change - delta:+d}."
        )
        drivers.append(name)
    if drivers:
        details.append("These separate breakdowns overlap and do not establish a cause.")
    target = " and ".join(drivers) or "the selected reports"
    return DecisionSupportInsight(
        title=f"Report volume across two {width}-day periods",
        level="WARNING" if change > 0 else "NEUTRAL",
        observation=" ".join(details),
        recommendation=f"Review {target} against pickup logs for these dates before adjusting collection schedules.",
    )


class AnalyticsService:
    """Business Analytics Service implementing Descriptive, Predictive (OLS Regression),
    Chronological Model Validation, Rule-Based Prescriptive Recommendations, and Grounded Narrative Summaries.
    All endpoints operate exclusively on aggregated numerical/categorical metrics with zero PII (RA 10173).
    """

    @staticmethod
    def _date_bounds(filters: AnalyticsFilterState, today: date):
        try:
            start = date.fromisoformat(filters.start_date) if filters.start_date else None
            end = date.fromisoformat(filters.end_date) if filters.end_date else None
        except ValueError as exc:
            raise HTTPException(422, "Use valid dates in YYYY-MM-DD format.") from exc
        if start is None and filters.days:
            start = (end or today) - timedelta(days=filters.days - 1)
        if start and end is None:
            end = today
        if end and (end > today or (start and start > end)):
            raise HTTPException(422, "Use an ordered date range ending no later than today.")
        return start, end

    @classmethod
    def get_overview_analytics(
        cls,
        db: Session,
        days: Optional[int] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        area_id: Optional[int] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        granularity: Literal["daily", "weekly"] = "daily",
        horizon_days: int = 7,
        dataset_mode: Literal["all", "production", "demo"] = "all",
    ) -> AnalyticsOverviewResponse:
        now = datetime.now(timezone.utc)
        now_date = now.astimezone(PH_TZ).date()
        safe_horizon = max(3, min(30, horizon_days))
        safe_granularity: Literal["daily", "weekly"] = (
            "weekly" if granularity == "weekly" else "daily"
        )
        safe_dataset_mode: Literal["all", "production", "demo"] = (
            dataset_mode if dataset_mode in ("all", "production", "demo") else "all"
        )

        filters = AnalyticsFilterState(
            days=days,
            start_date=start_date,
            end_date=end_date,
            area_id=area_id,
            category=category,
            status=status,
            granularity=safe_granularity,
            horizon_days=safe_horizon,
            dataset_mode=safe_dataset_mode,
        )

        start_bound, end_bound = cls._date_bounds(filters, now_date)
        scope = []
        # Convert local midnight to UTC before binding, including on SQLite.
        if start_bound:
            scope.append(Report.created_at >= datetime.combine(
                start_bound, datetime.min.time(), PH_TZ
            ).astimezone(timezone.utc))
        if end_bound:
            scope.append(Report.created_at < datetime.combine(
                end_bound + timedelta(days=1), datetime.min.time(), PH_TZ
            ).astimezone(timezone.utc))
        if safe_dataset_mode != "all":
            scope.append(Report.is_demo_data.is_(safe_dataset_mode == "demo"))
        if area_id is not None:
            scope.append(Report.area_id == area_id)
        for value, column, enum in (
            (category, Report.category, ReportCategory), (status, Report.status, ReportStatus)
        ):
            if value and value.strip().upper() != "ALL":
                try:
                    scope.append(column == enum(value.strip().upper()))
                except ValueError as exc:
                    raise HTTPException(422, "Choose a valid report category or status.") from exc

        prepared = prepared_report_rows(now, *scope)
        # Read counts and incidents in the same snapshot. Malformed legacy rows
        # never enter ORM enum conversion or the reporting calculations.
        rows = db.execute(
            select(prepared.c.outcome, Report)
            .select_from(prepared)
            .outerjoin(Report, and_(Report.id == prepared.c.id, prepared.c.outcome == "included"))
            .options(
                lazyload(Report.resident), lazyload(Report.area),
                selectinload(Report.status_history).lazyload(ReportStatusHistory.changed_by),
            )
        )
        outcomes = Counter()
        reports = []
        for outcome, report in rows:
            outcomes[outcome] += 1
            if report is not None:
                reports.append(report)
        total_reports = len(reports)

        # Dataset Provenance & Synthetic/Demo Data Identification
        demo_count = sum(1 for r in reports if r.is_demo_data)
        prod_count = total_reports - demo_count
        contains_demo = demo_count > 0
        is_demo_only = contains_demo and prod_count == 0

        report_dates = [_to_ph_date(r.created_at) for r in reports]
        min_rep_date = min(report_dates) if report_dates else None
        max_rep_date = max(report_dates) if report_dates else None

        # Anchor series strictly to confirmed report observation bounds (never pad unobserved future days)
        series_start = start_bound or min_rep_date or (now_date - timedelta(days=6))
        series_end = end_bound or max_rep_date or now_date
        if series_end < series_start:
            series_end = series_start

        active_observation_days = len(set(report_dates))
        span_days = ((max_rep_date - min_rep_date).days + 1) if (min_rep_date and max_rep_date) else 0
        geocoded_reports = [
            r for r in reports
            if r.latitude is not None and -90 <= r.latitude <= 90
            and r.longitude is not None and -180 <= r.longitude <= 180
        ]

        if total_reports == 0:
            scope_notice = "No waste reports match the currently selected filters."
        elif is_demo_only:
            scope_notice = (
                f"DEMONSTRATION DATASET ONLY: All {demo_count} analyzed records are marked is_demo_data=True "
                f"(observation window {min_rep_date} to {max_rep_date}). Metrics reflect seeded demonstration data, not real barangay operations."
            )
        elif contains_demo:
            scope_notice = (
                f"MIXED SCOPE NOTICE: Includes {prod_count} production record(s) and {demo_count} synthetic demo record(s). "
                "Switch Dataset Scope to 'Production Only' or 'Demo Synthetic Only' for unmixed modeling."
            )
        else:
            scope_notice = f"Operational production records only ({prod_count} eligible barangay report(s))."

        dataset_profile = DatasetProfile(
            dataset_mode=safe_dataset_mode,
            total_reports_in_scope=total_reports,
            source_rows=sum(outcomes.values()),
            excluded_duplicates=outcomes["duplicate"],
            excluded_invalid=outcomes["invalid"],
            excluded_lifecycle=outcomes["excluded"],
            production_reports_count=prod_count,
            demo_reports_count=demo_count,
            contains_demo_data=contains_demo,
            is_demonstration_only=is_demo_only,
            data_start_date=min_rep_date.isoformat() if min_rep_date else None,
            data_end_date=max_rep_date.isoformat() if max_rep_date else None,
            span_days=span_days,
            reporting_days=max((series_end - series_start).days + 1, 1),
            unassigned_area_count=sum(r.area_id is None for r in reports),
            active_observation_days=active_observation_days,
            observation_cutoff_date=series_end.isoformat() if reports else None,
            geocoded_reports_count=len(geocoded_reports),
            scope_notice=scope_notice,
        )

        # -------------------------------------------------------------
        # Descriptive Analytics Aggregations
        # -------------------------------------------------------------
        status_counts: Dict[str, int] = {}
        category_counts: Dict[str, int] = {}
        area_counts: Dict[Optional[int], int] = {}
        area_open_counts: Dict[Optional[int], int] = {}
        area_resolved_counts: Dict[Optional[int], int] = {}
        area_rejected_counts: Dict[Optional[int], int] = {}
        area_categories: Dict[Optional[int], Dict[str, int]] = {}
        area_dates_map: Dict[Optional[int], List[date]] = {}
        location_counts: Dict[Tuple[str, Optional[int]], int] = {}
        location_open_counts: Dict[Tuple[str, Optional[int]], int] = {}
        dow_counts: Dict[int, int] = {d: 0 for d in range(7)}
        area_dow_counts: Dict[Optional[int], Dict[int, int]] = {}
        aging_counts = {"0-2 days": 0, "3-7 days": 0, "8-14 days": 0, "15+ days": 0}
        resolution_durations: List[float] = []
        resolved_dates_list: List[date] = []

        areas = db.query(Area).all()
        area_map = {a.id: a.name for a in areas}

        for r in reports:
            st = _status_str(r.status)
            cat = _category_str(r.category)
            c_dt = _to_utc(r.created_at)
            c_date = _to_ph_date(r.created_at)

            status_counts[st] = status_counts.get(st, 0) + 1
            category_counts[cat] = category_counts.get(cat, 0) + 1
            area_counts[r.area_id] = area_counts.get(r.area_id, 0) + 1
            area_dates_map.setdefault(r.area_id, []).append(c_date)

            if st in OPEN_STATUS_VALUES and r.disposition is None:
                area_open_counts[r.area_id] = area_open_counts.get(r.area_id, 0) + 1
                age_days = max(0.0, (now - c_dt).total_seconds() / 86400.0)
                if age_days <= 2.0:
                    aging_counts["0-2 days"] += 1
                elif age_days <= 7.0:
                    aging_counts["3-7 days"] += 1
                elif age_days <= 14.0:
                    aging_counts["8-14 days"] += 1
                else:
                    aging_counts["15+ days"] += 1
            elif st == ReportStatus.RESOLVED.value:
                area_resolved_counts[r.area_id] = area_resolved_counts.get(r.area_id, 0) + 1
                res_dt = _extract_resolved_at(r)
                if res_dt is not None and c_dt <= res_dt <= now:
                    resolved_dates_list.append(_to_ph_date(res_dt))
                    duration_days = max(0.0, (res_dt - c_dt).total_seconds() / 86400.0)
                    resolution_durations.append(duration_days)
            elif st == ReportStatus.REJECTED.value:
                area_rejected_counts[r.area_id] = area_rejected_counts.get(r.area_id, 0) + 1

            area_categories.setdefault(r.area_id, {})
            area_categories[r.area_id][cat] = area_categories[r.area_id].get(cat, 0) + 1

            dow = c_date.weekday()
            dow_counts[dow] += 1
            area_dow_counts.setdefault(r.area_id, {d: 0 for d in range(7)})
            area_dow_counts[r.area_id][dow] += 1

            # Allow only the location registry's labels. Report free text may contain personal details.
            try:
                loc_display = validate_incident_location_choice(r.incident_location or r.location_text)
            except ValueError:
                pass
            else:
                loc_key = (loc_display, r.area_id)
                location_counts[loc_key] = location_counts.get(loc_key, 0) + 1
                if st in OPEN_STATUS_VALUES and r.disposition is None:
                    location_open_counts[loc_key] = location_open_counts.get(loc_key, 0) + 1

        resolved_count = status_counts.get(ReportStatus.RESOLVED.value, 0)
        rejected_count = status_counts.get(ReportStatus.REJECTED.value, 0)
        open_count = sum(area_open_counts.values())
        resolution_rate = (
            round((resolved_count / total_reports * 100.0), 1) if total_reports > 0 else None
        )

        status_distribution = [
            StatusBreakdownItem(
                status=st,
                count=cnt,
                percentage=round((cnt / total_reports * 100.0), 1) if total_reports > 0 else 0.0,
            )
            for st, cnt in sorted(status_counts.items(), key=lambda x: STATUS_ORDER.get(x[0], 99))
        ]

        category_distribution = [
            CategoryBreakdownItem(
                category=cat,
                count=cnt,
                percentage=round((cnt / total_reports * 100.0), 1) if total_reports > 0 else 0.0,
            )
            for cat, cnt in sorted(category_counts.items(), key=lambda x: x[1], reverse=True)
        ]

        area_hotspots: List[AreaHotspotItem] = []
        for a_id, cnt in sorted(area_counts.items(), key=lambda x: x[1], reverse=True):
            area_name = area_map.get(
                a_id, "Unassigned area" if a_id is None else f"Area #{a_id}"
            )
            pct = round((cnt / total_reports * 100.0), 1) if total_reports > 0 else 0.0
            if a_id is None or filters.area_id is not None:
                severity = "NORMAL"
            elif total_reports >= 20:
                if pct >= 30.0:
                    severity = "CRITICAL"
                elif pct >= 15.0:
                    severity = "ELEVATED"
                else:
                    severity = "NORMAL"
            else:
                if pct >= 35.0 or cnt >= 5:
                    severity = "CRITICAL"
                elif pct >= 15.0 or cnt >= 2:
                    severity = "ELEVATED"
                else:
                    severity = "NORMAL"

            area_hotspots.append(
                AreaHotspotItem(
                    area_id=a_id,
                    area_name=area_name,
                    report_count=cnt,
                    open_count=area_open_counts.get(a_id, 0),
                    resolved_count=area_resolved_counts.get(a_id, 0),
                    rejected_count=area_rejected_counts.get(a_id, 0),
                    percentage=pct,
                    severity_level=severity,
                )
            )

        top_locations = [
            LocationFrequencyItem(
                location_text=loc,
                area_name=area_map.get(
                    a_id, "Unspecified Sector" if a_id is None else f"Area #{a_id}"
                ),
                count=cnt,
                open_count=location_open_counts.get((loc, a_id), 0),
                percentage=round((cnt / total_reports * 100.0), 1) if total_reports > 0 else 0.0,
            )
            for (loc, a_id), cnt in sorted(
                location_counts.items(), key=lambda x: x[1], reverse=True
            )[:10]
        ]

        backlog_aging = [
            BacklogAgingBucket(
                bucket=bucket,
                count=cnt,
                percentage=round((cnt / open_count * 100.0), 1) if open_count > 0 else 0.0,
            )
            for bucket, cnt in aging_counts.items()
        ]

        day_of_week_distribution = [
            DayOfWeekCount(
                day_index=d,
                day_name=DAY_NAMES[d],
                count=dow_counts[d],
                percentage=round((dow_counts[d] / total_reports * 100.0), 1)
                if total_reports > 0
                else 0.0,
            )
            for d in range(7)
        ]

        # Top 8 areas by report volume for temporal Day-of-Week Heatmap
        temporal_heatmap: List[HeatmapCell] = []
        for hotspot in area_hotspots[:8]:
            dmap = area_dow_counts.get(hotspot.area_id, {d: 0 for d in range(7)})
            for d in range(7):
                temporal_heatmap.append(
                    HeatmapCell(
                        area_name=hotspot.area_name,
                        day_index=d,
                        day_name=DAY_NAMES[d],
                        count=dmap.get(d, 0),
                    )
                )

        # Keep geographic coverage measurable without returning report coordinates.
        geo_cov = round((len(geocoded_reports) / total_reports * 100.0), 1) if total_reports > 0 else 0.0
        geo_note = f"{len(geocoded_reports)} of {total_reports} reports ({geo_cov}%) have valid coordinates."
        geo_note += " Use the service-area chart for geographic comparisons."
        geographic_summary = GeographicSummary(
            geocoded_reports_count=len(geocoded_reports),
            total_reports=total_reports,
            coverage_pct=geo_cov,
            points=[],
            note=geo_note,
        )

        avg_res_days = (
            round(statistics.mean(resolution_durations), 2) if resolution_durations else None
        )
        median_res_days = (
            round(statistics.median(resolution_durations), 2) if resolution_durations else None
        )
        resolution_performance = ResolutionMetrics(
            total_resolved=resolved_count,
            avg_resolution_days=avg_res_days,
            median_resolution_days=median_res_days,
        )

        # Community Engagement & Points Ledger Summary
        claims_stmt = select(ParticipationClaim).options(
            lazyload(ParticipationClaim.resident),
            lazyload(ParticipationClaim.initiative),
            lazyload(ParticipationClaim.reviewer),
        )
        claims_query = db.scalars(claims_stmt).all()
        claims_filtered = [
            c
            for c in claims_query
            if (safe_dataset_mode != "production" or not c.is_demo_data)
            and (safe_dataset_mode != "demo" or c.is_demo_data)
            and (start_bound is None or _to_ph_date(c.created_at) >= start_bound)
            and (end_bound is None or _to_ph_date(c.created_at) <= end_bound)
        ]
        total_claims_submitted = len(claims_filtered)
        total_claims_awarded = sum(1 for c in claims_filtered if c.status == ClaimStatus.APPROVED)
        total_claims_rejected = sum(1 for c in claims_filtered if c.status == ClaimStatus.REJECTED)
        total_claims_pending = sum(1 for c in claims_filtered if c.status == ClaimStatus.PENDING)
        decided_claims = total_claims_awarded + total_claims_rejected
        claim_approval_rate = (
            round((total_claims_awarded / decided_claims * 100.0), 1)
            if decided_claims > 0
            else None
        )
        claim_rejection_rate = (
            round((total_claims_rejected / decided_claims * 100.0), 1)
            if decided_claims > 0
            else None
        )

        if safe_dataset_mode == "all":
            claim_demo_map = {}
            user_emails = {}
        else:
            claim_demo_map = {c.id: bool(c.is_demo_data) for c in claims_query}
            user_emails = {uid: (email or "").lower() for uid, email in db.query(User.id, User.email).all()}

        def _is_demo_ledger(entry: PointsLedger) -> bool:
            if safe_dataset_mode == "all":
                return False
            if entry.claim_id is not None and entry.claim_id in claim_demo_map:
                return claim_demo_map[entry.claim_id]
            return is_seed_account(user_emails.get(entry.resident_id, ""))

        ledger_rows = db.scalars(
            select(PointsLedger).options(
                lazyload(PointsLedger.resident),
                lazyload(PointsLedger.claim),
            )
        ).all()
        ledger_filtered = [
            l
            for l in ledger_rows
            if (safe_dataset_mode != "production" or not _is_demo_ledger(l))
            and (safe_dataset_mode != "demo" or _is_demo_ledger(l))
            and (start_bound is None or _to_ph_date(l.created_at) >= start_bound)
            and (end_bound is None or _to_ph_date(l.created_at) <= end_bound)
        ]
        unique_participants = len(
            {c.resident_id for c in claims_filtered}
            | {l.resident_id for l in ledger_filtered if l.transaction_type not in CORRECTION_TYPES}
        )
        points_sum = sum(l.points for l in ledger_filtered)
        points_awarded_sum = 0
        points_corrected_sum = 0
        points_redeemed_net = 0
        ledger_by_type: Dict[str, List[int]] = {}
        for l in ledger_filtered:
            t_name = l.transaction_type.value if hasattr(l.transaction_type, "value") else str(l.transaction_type)
            if t_name not in ledger_by_type:
                ledger_by_type[t_name] = [0, 0]
            ledger_by_type[t_name][0] += 1
            ledger_by_type[t_name][1] += int(l.points)
            if t_name in ("REWARD_REDEMPTION", "REWARD_REFUND"):
                points_redeemed_net += -int(l.points)
            elif l.transaction_type in CORRECTION_TYPES:
                points_corrected_sum += int(l.points)
            elif int(l.points) > 0:
                points_awarded_sum += int(l.points)

        ledger_breakdown = [
            PointsLedgerBreakdownItem(
                transaction_type=t_name,
                entry_count=pair[0],
                total_points=pair[1],
            )
            for t_name, pair in sorted(ledger_by_type.items(), key=lambda x: x[0])
        ]

        initiatives_all = db.query(Initiative).all()
        active_initiatives = sum(
            1
            for init in initiatives_all
            if init.is_active
            and (safe_dataset_mode != "production" or not init.is_demo_data)
            and (safe_dataset_mode != "demo" or init.is_demo_data)
        )

        # Participation trend series across historical buckets
        part_dates, _ = build_contiguous_count_series(
            [], series_start, series_end, safe_granularity
        )
        claims_sub_by_bucket: Dict[str, int] = {d: 0 for d in part_dates}
        claims_app_by_bucket: Dict[str, int] = {d: 0 for d in part_dates}
        claims_rej_by_bucket: Dict[str, int] = {d: 0 for d in part_dates}
        points_by_bucket: Dict[str, int] = {d: 0 for d in part_dates}

        def _bucket_key(d_val: date) -> str:
            if safe_granularity == "weekly":
                return (d_val - timedelta(days=d_val.weekday())).isoformat()
            return d_val.isoformat()

        for c in claims_filtered:
            bk = _bucket_key(_to_ph_date(c.created_at))
            if bk in claims_sub_by_bucket:
                claims_sub_by_bucket[bk] += 1
                if c.status == ClaimStatus.APPROVED:
                    claims_app_by_bucket[bk] += 1
                elif c.status == ClaimStatus.REJECTED:
                    claims_rej_by_bucket[bk] += 1

        for l in ledger_filtered:
            bk = _bucket_key(_to_ph_date(l.created_at))
            if bk in points_by_bucket:
                points_by_bucket[bk] += int(l.points)

        participation_trend = [
            ParticipationTrendPoint(
                date=d,
                claims_submitted=claims_sub_by_bucket[d],
                claims_approved=claims_app_by_bucket[d],
                claims_rejected=claims_rej_by_bucket[d],
                points_net=points_by_bucket[d],
            )
            for d in part_dates
        ]

        community_engagement = EngagementMetrics(
            total_claims_submitted=total_claims_submitted,
            total_claims_awarded=total_claims_awarded,
            total_claims_rejected=total_claims_rejected,
            total_claims_pending=total_claims_pending,
            unique_participants_count=unique_participants,
            claim_approval_rate_pct=claim_approval_rate,
            claim_rejection_rate_pct=claim_rejection_rate,
            total_points_awarded=int(points_awarded_sum),
            total_points_corrected=points_corrected_sum,
            net_points_awarded=points_awarded_sum + points_corrected_sum,
            total_points_redeemed=int(points_redeemed_net),
            total_points_distributed=int(points_sum),
            active_initiatives_count=active_initiatives,
            ledger_breakdown=ledger_breakdown,
            participation_trend=participation_trend,
        )

        # Daily 7-day trend (trailing 7 calendar days up to series_end)
        daily_7_end = end_bound or max_rep_date or now_date
        daily_7_start = daily_7_end - timedelta(days=6)
        d7_dates, d7_sub = build_contiguous_count_series(
            report_dates, daily_7_start, daily_7_end, "daily"
        )
        _, d7_res = build_contiguous_count_series(
            resolved_dates_list, daily_7_start, daily_7_end, "daily"
        )
        cum_sub_7, cum_res_7 = 0, 0
        daily_operational_trend: List[TrendDataPoint] = []
        for idx, d in enumerate(d7_dates):
            cum_sub_7 += d7_sub[idx]
            cum_res_7 += d7_res[idx]
            daily_operational_trend.append(
                TrendDataPoint(
                    date=d,
                    submitted_count=d7_sub[idx],
                    resolved_count=d7_res[idx],
                    cumulative_submitted=cum_sub_7,
                    cumulative_resolved=cum_res_7,
                )
            )

        # Full historical trend series at selected granularity
        hist_dates, hist_sub = build_contiguous_count_series(
            report_dates, series_start, series_end, safe_granularity
        )
        _, hist_res = build_contiguous_count_series(
            resolved_dates_list, series_start, series_end, safe_granularity
        )
        cum_sub, cum_res = 0, 0
        historical_trend_series: List[TrendDataPoint] = []
        for idx, d in enumerate(hist_dates):
            cum_sub += hist_sub[idx]
            cum_res += hist_res[idx]
            historical_trend_series.append(
                TrendDataPoint(
                    date=d,
                    submitted_count=hist_sub[idx],
                    resolved_count=hist_res[idx],
                    cumulative_submitted=cum_sub,
                    cumulative_resolved=cum_res,
                )
            )

        descriptive = DescriptiveAnalytics(
            total_reports=total_reports,
            open_reports=open_count,
            resolved_reports=resolved_count,
            rejected_reports=rejected_count,
            resolution_rate_pct=resolution_rate,
            avg_resolution_days=avg_res_days,
            median_resolution_days=median_res_days,
            total_claims_awarded=total_claims_awarded,
            total_points_distributed=int(points_sum),
            active_initiatives_count=active_initiatives,
            category_distribution=category_distribution,
            status_distribution=status_distribution,
            area_hotspots=area_hotspots,
            top_locations=top_locations,
            backlog_aging=backlog_aging,
            day_of_week_distribution=day_of_week_distribution,
            temporal_heatmap=temporal_heatmap,
            geographic_summary=geographic_summary,
            daily_operational_trend=daily_operational_trend,
            historical_trend_series=historical_trend_series,
        )

        # -------------------------------------------------------------
        # Predictive Analytics (Genuine OLS Regression) & Validation
        # -------------------------------------------------------------
        # Exclude incomplete current-day or partial boundary ISO weeks from modeling & validation
        period_end_offset = timedelta(days=6 if safe_granularity == "weekly" else 0)
        last_complete_day = min(series_end, now_date - timedelta(days=1))
        keep_indices = [
            idx for idx, label in enumerate(hist_dates)
            if series_start <= date.fromisoformat(label)
            and date.fromisoformat(label) + period_end_offset <= last_complete_day
        ]

        incomplete_excluded = len(hist_dates) - len(keep_indices)
        model_dates = [hist_dates[idx] for idx in keep_indices]
        model_counts = [hist_sub[idx] for idx in keep_indices]

        dataset_profile.aggregated_periods_count = len(model_dates)
        dataset_profile.incomplete_periods_excluded = incomplete_excluded
        if model_dates:
            dataset_profile.observation_cutoff_date = (
                date.fromisoformat(model_dates[-1]) + period_end_offset
            ).isoformat()
        else:
            dataset_profile.observation_cutoff_date = None

        predictive = build_predictive_bundle(
            dates=model_dates,
            counts=model_counts,
            granularity=safe_granularity,
            horizon_days=safe_horizon,
            now=now,
        )

        # Per-area contiguous series (filtered to areas present in scope or active DB areas)
        area_keys = list(area_counts.keys())
        if filters.area_id is None:
            for a in areas:
                if a.id not in area_keys:
                    area_keys.append(a.id)
        if not area_keys:
            area_keys = [filters.area_id] if filters.area_id is not None else [None]

        area_series_map: Dict[Optional[int], Tuple[str, List[int], int, str]] = {}
        for a_id in area_keys:
            a_name = area_map.get(
                a_id, "Unassigned area" if a_id is None else f"Area #{a_id}"
            )
            _, a_counts_full = build_contiguous_count_series(
                area_dates_map.get(a_id, []),
                series_start,
                series_end,
                safe_granularity,
            )
            a_counts = [a_counts_full[idx] for idx in keep_indices] if keep_indices else []
            cats_in_area = area_categories.get(a_id, {})
            dom_cat = (
                sorted(cats_in_area.items(), key=lambda x: x[1], reverse=True)[0][0]
                if cats_in_area
                else "NONE_RECORDED"
            )
            area_series_map[a_id] = (
                a_name,
                a_counts,
                area_open_counts.get(a_id, 0),
                dom_cat,
            )

        predictive.area_forecasts = build_area_forecasts(
            area_series_map=area_series_map,
            total_reports=total_reports,
            dates=model_dates,
            granularity=safe_granularity,
            horizon_days=safe_horizon,
        )

        model_validation = build_model_validation(
            dates=model_dates,
            counts=model_counts,
            granularity=safe_granularity,
            is_synthetic_demo_data=contains_demo,
            horizon_days=safe_horizon,
        )

        # -------------------------------------------------------------
        # Prescriptive Recommendations & Default What-If Scenario
        # -------------------------------------------------------------
        prescriptive = cls._build_prescriptive_analytics(
            descriptive=descriptive,
            community_engagement=community_engagement,
            predictive=predictive,
            model_validation=model_validation,
            dataset_profile=dataset_profile,
            open_count=open_count,
            total_reports=total_reports,
            span_days=max((series_end - series_start).days + 1, 1),
            filters=filters,
        )

        decision_insights = cls._build_decision_insights(
            descriptive=descriptive,
            predictive=predictive,
            area_hotspots=area_hotspots,
            category_distribution=category_distribution if not filters.category else [],
            open_count=open_count,
            resolved_count=resolved_count,
            total_reports=total_reports,
            resolution_rate=resolution_rate,
            community_engagement=community_engagement,
        )

        comparison = _explain_volume_change(reports, series_start, series_end, now_date, area_map)
        if comparison:
            decision_insights.insert(0, comparison)

        return AnalyticsOverviewResponse(
            filters=filters,
            dataset_profile=dataset_profile,
            total_reports=total_reports,
            open_reports=open_count,
            resolved_reports=resolved_count,
            resolution_rate_pct=resolution_rate,
            category_distribution=category_distribution,
            status_distribution=status_distribution,
            area_hotspots=area_hotspots,
            resolution_performance=resolution_performance,
            community_engagement=community_engagement,
            decision_insights=decision_insights,
            generated_at=now,
            descriptive=descriptive,
            predictive=predictive,
            model_validation=model_validation,
            prescriptive=prescriptive,
        )

    @classmethod
    def _build_decision_insights(
        cls,
        descriptive: DescriptiveAnalytics,
        predictive: Any,
        area_hotspots: List[AreaHotspotItem],
        category_distribution: List[CategoryBreakdownItem],
        open_count: int,
        resolved_count: int,
        total_reports: int,
        resolution_rate: Optional[float],
        community_engagement: EngagementMetrics,
    ) -> List[DecisionSupportInsight]:
        insights: List[DecisionSupportInsight] = []

        if predictive.status == "SUFFICIENT":
            if predictive.trend_direction == "UPWARD":
                insights.append(
                    DecisionSupportInsight(
                        title=f"OLS Forecast Trend: Upward ({predictive.projected_horizon_reports} projected reports / {predictive.forecast_horizon_days}d)",
                        level="WARNING",
                        observation=(
                            f"OLS linear regression fitted on {predictive.dataset_size_periods} {predictive.granularity} periods "
                            f"indicates a positive slope ({predictive.coefficients.slope_per_period:+.3f}/period)."
                        ),
                        recommendation="Review upcoming collection schedule adherence and prioritize pending triage items in top hotspots.",
                    )
                )
            elif predictive.trend_direction == "DOWNWARD":
                insights.append(
                    DecisionSupportInsight(
                        title=f"OLS Forecast Trend: Downward ({predictive.projected_horizon_reports} projected reports / {predictive.forecast_horizon_days}d)",
                        level="POSITIVE",
                        observation=(
                            f"OLS linear regression indicates declining report inflow (slope {predictive.coefficients.slope_per_period:+.3f}/period)."
                        ),
                        recommendation="Continue current route coverage and redirect staff effort toward aging backlog tickets.",
                    )
                )
        else:
            insights.append(
                DecisionSupportInsight(
                    title="Forecasting Waiting for Sufficient History",
                    level="NEUTRAL",
                    observation=predictive.sufficiency_message,
                    recommendation="Continue logging verified community reports across multiple weeks before enabling trend forecasts.",
                )
            )

        critical_hotspots = [h for h in area_hotspots if h.severity_level == "CRITICAL"]
        elevated_hotspots = [h for h in area_hotspots if h.severity_level == "ELEVATED"]
        if critical_hotspots:
            top_spot = critical_hotspots[0]
            insights.append(
                DecisionSupportInsight(
                    title=f"Primary Reporting Hotspot: {top_spot.area_name}",
                    level="CRITICAL",
                    observation=(
                        f"{top_spot.area_name} accounts for {top_spot.percentage}% of all reports in scope "
                        f"({top_spot.report_count} total, {top_spot.open_count} currently unresolved)."
                    ),
                    recommendation="Coordinate focused barangay inspection and verify collection timetable compliance in this area.",
                )
            )
        elif elevated_hotspots:
            top_elev = elevated_hotspots[0]
            insights.append(
                DecisionSupportInsight(
                    title=f"Elevated Complaint Concentration: {top_elev.area_name}",
                    level="WARNING",
                    observation=f"{top_elev.area_name} accounts for {top_elev.percentage}% of reports ({top_elev.report_count} total).",
                    recommendation="Review scheduled pickup slots and local drop-off receptivity in this sector.",
                )
            )

        if category_distribution and category_distribution[0].percentage >= 35.0:
            top_cat = category_distribution[0]
            cat_readable = top_cat.category.replace("_", " ").title()
            insights.append(
                DecisionSupportInsight(
                    title=f"Dominant Complaint Category: {cat_readable}",
                    level="WARNING",
                    observation=f"{cat_readable} represents {top_cat.percentage}% of logged reports ({top_cat.count} cases).",
                    recommendation="Tailor barangay information bulletins and field monitoring checklists to this complaint category.",
                )
            )

        if open_count >= 5:
            insights.append(
                DecisionSupportInsight(
                    title=f"Unresolved Triage Backlog ({open_count} Open Reports)",
                    level="WARNING",
                    observation=f"{open_count} complaints remain unresolved across SUBMITTED, UNDER_REVIEW, and IN_PROGRESS queues.",
                    recommendation="Use the What-If Capacity Simulator under Prescriptive Analytics to estimate required daily resolution throughput.",
                )
            )
        elif total_reports > 0 and resolution_rate is not None and resolution_rate >= 75.0:
            insights.append(
                DecisionSupportInsight(
                    title=f"High Historical Resolution Rate ({resolution_rate}%)",
                    level="POSITIVE",
                    observation=f"{resolved_count} of {total_reports} reports have reached RESOLVED status.",
                    recommendation="Maintain current review SLAs and clear any remaining open tickets.",
                )
            )

        if community_engagement.total_claims_submitted > 0:
            insights.append(
                DecisionSupportInsight(
                    title="Community Participation & SAB-Points Activity",
                    level="POSITIVE",
                    observation=(
                        f"{community_engagement.total_claims_awarded} approved claims out of {community_engagement.total_claims_submitted} submitted "
                        f"({community_engagement.total_points_distributed} net ledger SAB-Points)."
                    ),
                    recommendation="Align clean-up initiatives with high-reporting sectors to reinforce source segregation.",
                )
            )

        return insights

    @classmethod
    def _build_prescriptive_analytics(
        cls,
        descriptive: DescriptiveAnalytics,
        community_engagement: EngagementMetrics,
        predictive: Any,
        model_validation: Any,
        dataset_profile: DatasetProfile,
        open_count: int,
        total_reports: int,
        span_days: int,
        filters: AnalyticsFilterState,
    ) -> PrescriptiveAnalytics:
        recommendations: List[PrescriptiveRecommendationItem] = []

        # Rule 1: Unresolved Backlog & Aging
        aged_over_7 = sum(
            b.count for b in descriptive.backlog_aging if b.bucket in ("8-14 days", "15+ days")
        )
        if open_count > 0:
            backlog_ratio = (open_count / max(1, total_reports)) * 100.0
            score = round(min(100.0, 20.0 + min(40.0, open_count * 1.5) + min(40.0, aged_over_7 * 3.0)), 1)
            prio: Literal["CRITICAL", "HIGH", "MODERATE", "LOW"] = (
                "CRITICAL" if (score >= 70 or aged_over_7 >= 5) else ("HIGH" if score >= 45 else "MODERATE")
            )
            recommendations.append(
                PrescriptiveRecommendationItem(
                    action_id="REC-01",
                    title="Triage Open Backlog & Aging Cases",
                    category="TRIAGE_BACKLOG",
                    target_area_name="All Pending Queues",
                    priority_level=prio,
                    priority_score=score,
                    identified_concern=(
                        f"{open_count} report(s) remain unresolved ({backlog_ratio:.1f}% of scope), including {aged_over_7} aged > 7 days."
                    ),
                    supporting_evidence=(
                        f"Status breakdown shows {open_count} open items; historical median resolution turnaround is "
                        f"{descriptive.median_resolution_days if descriptive.median_resolution_days is not None else 'N/A'} days."
                    ),
                    recommended_action=(
                        "Prioritize reviewing the oldest unresolved reports first ('8-14 days' and '15+ days' buckets) and update statuses with verified field remarks."
                    ),
                    rule_or_calculation="Score = min(100, 20 + min(40, open_count * 1.5) + min(40, aged_gt_7d * 3.0)); CRITICAL if >= 70 or aged > 7d >= 5.",
                    assumptions_and_limitations="Assumes staff capacity can be allocated to backlog triage; does not model crew size or travel distances.",
                )
            )

        # Rule 2: Area Concentration Hotspot & Forecast Check
        ranked_areas = [spot for spot in descriptive.area_hotspots if spot.area_id is not None]
        if ranked_areas and filters.area_id is None:
            top_spot = ranked_areas[0]
            matching_area_forecast = next(
                (af for af in predictive.area_forecasts if af.area_id == top_spot.area_id),
                None,
            )
            area_score = round(
                min(100.0, top_spot.percentage * 1.1 + min(30.0, top_spot.open_count * 2.0)),
                1,
            )
            area_prio: Literal["CRITICAL", "HIGH", "MODERATE", "LOW"] = (
                "CRITICAL"
                if top_spot.severity_level == "CRITICAL"
                else ("HIGH" if top_spot.severity_level == "ELEVATED" else "LOW")
            )
            forecast_snippet = (
                f"Area OLS forecasts {matching_area_forecast.predicted_horizon_reports} reports over next {predictive.forecast_horizon_days} days ({matching_area_forecast.trend_direction})."
                if matching_area_forecast and matching_area_forecast.status == "SUFFICIENT"
                else "Area-level time-series forecast is suppressed due to insufficient area observations."
            )
            recommendations.append(
                PrescriptiveRecommendationItem(
                    action_id="REC-02",
                    title=f"Focused Field Monitoring: {top_spot.area_name}",
                    category="HOTSPOT_MONITORING",
                    target_area_id=top_spot.area_id,
                    target_area_name=top_spot.area_name,
                    priority_level=area_prio,
                    priority_score=area_score,
                    identified_concern=(
                        f"{top_spot.area_name} concentrates {top_spot.percentage}% of reports ({top_spot.report_count} total, {top_spot.open_count} unresolved)."
                    ),
                    supporting_evidence=f"Hotspot severity graded {top_spot.severity_level}. {forecast_snippet}",
                    recommended_action=(
                        f"Schedule targeted inspection in {top_spot.area_name}, verify adherence to published collection timetables, and follow up on its {top_spot.open_count} unresolved report(s)."
                    ),
                    rule_or_calculation="Severity CRITICAL when area_share >= 35% or count >= 5; Score = min(100, area_share_pct * 1.1 + min(30, open_in_area * 2.0)).",
                    assumptions_and_limitations="Report concentration reflects citizen reporting engagement as well as waste accumulation; no fleet dispatch optimization is performed without truck inventory data.",
                )
            )

        # Rule 3: Dominant Category Guidance
        if descriptive.category_distribution and total_reports > 0 and not filters.category:
            top_cat = descriptive.category_distribution[0]
            if top_cat.percentage >= 25.0:
                cat_clean = top_cat.category.replace("_", " ").title()
                cat_actions = {
                    "UNCOLLECTED_GARBAGE": "Audit missed collection stops and coordinate schedule reminders via Announcements.",
                    "OVERFLOWING_BIN": "Inspect high-frequency public bin points and review empty frequency where complaints cluster.",
                    "ILLEGAL_DUMPING": "Increase barangay eco-patrol checks at frequently reported locations and issue ordinance advisories.",
                    "IMPROPER_SEGREGATION": "Publish targeted RA 9003 waste sorting guides in the Awareness Hub and incentivize compliance via SAB-Points.",
                    "HAZARDOUS_WASTE": "Publish safe special/hazardous handling instructions and verify isolated disposal protocols.",
                    "OTHER": "Review 'Other' complaint descriptions manually to determine whether a recurring sub-issue needs operational attention.",
                }
                cat_score = round(min(95.0, top_cat.percentage * 1.3), 1)
                recommendations.append(
                    PrescriptiveRecommendationItem(
                        action_id="REC-03",
                        title=f"Address Dominant Complaint Type: {cat_clean}",
                        category="CATEGORY_INTERVENTION",
                        target_area_name="Barangay-Wide",
                        priority_level="HIGH" if top_cat.percentage >= 40.0 else "MODERATE",
                        priority_score=cat_score,
                        identified_concern=f"{cat_clean} represents {top_cat.percentage}% ({top_cat.count}/{total_reports}) of all reports in scope.",
                        supporting_evidence=f"Category breakdown places {cat_clean} #1 among reported complaint classifications.",
                        recommended_action=cat_actions.get(top_cat.category, cat_actions["OTHER"]),
                        rule_or_calculation="Triggered when top category share >= 25%; HIGH if share >= 40%; Score = min(95, category_share_pct * 1.3).",
                        assumptions_and_limitations="Impact magnitude cannot be quantified as an exact percentage reduction without controlled pre/post intervention trials.",
                    )
                )

        # Rule 4: Peak Reporting Day-of-Week Alignment
        if total_reports >= 7 and descriptive.day_of_week_distribution:
            peak_day = max(descriptive.day_of_week_distribution, key=lambda d: d.count)
            if peak_day.count > 0 and peak_day.percentage >= 20.0:
                recommendations.append(
                    PrescriptiveRecommendationItem(
                        action_id="REC-04",
                        title=f"Peak Reporting Day Alignment ({peak_day.day_name})",
                        category="SCHEDULE_ALIGNMENT",
                        target_area_name="Collection Timetable",
                        priority_level="MODERATE",
                        priority_score=round(min(85.0, peak_day.percentage * 1.8), 1),
                        identified_concern=f"{peak_day.day_name} generates {peak_day.percentage}% of weekly complaint submissions ({peak_day.count} reports).",
                        supporting_evidence=f"Day-of-week frequency peaks on {peak_day.day_name} compared to uniform 14.3% baseline.",
                        recommended_action=f"Cross-check published pickup windows on {peak_day.day_name} and preceding days in Collection Schedules for potential service lag.",
                        rule_or_calculation="Triggered when any weekday exceeds 20% share (vs 14.3% uniform expectation) with >= 7 total reports.",
                        assumptions_and_limitations="Submission timestamp reflects when residents report an issue, which may lag behind when waste accumulated.",
                    )
                )

        # Rule 5: Community Participation & Verification Review
        eng = community_engagement
        if eng.total_claims_pending > 0 or (total_reports >= 10 and eng.total_claims_awarded == 0):
            score_eng = round(min(90.0, 35.0 + eng.total_claims_pending * 4.0), 1)
            recommendations.append(
                PrescriptiveRecommendationItem(
                    action_id="REC-05",
                    title="Review Participation Claims & Engagement Linkage",
                    category="CIVIC_ENGAGEMENT",
                    target_area_name="SAB-Points Program",
                    priority_level="HIGH" if eng.total_claims_pending >= 5 else "MODERATE",
                    priority_score=score_eng,
                    identified_concern=(
                        f"{eng.total_claims_pending} participation claim(s) await verification."
                        if eng.total_claims_pending > 0
                        else "Zero approved participation claims recorded alongside active waste complaints."
                    ),
                    supporting_evidence=(
                        f"Claims submitted: {eng.total_claims_submitted}, approved: {eng.total_claims_awarded}, rejected: {eng.total_claims_rejected}."
                    ),
                    recommended_action=(
                        "Verify pending resident claims promptly in Community Participation or launch targeted clean-up initiatives in hotspot sectors."
                    ),
                    rule_or_calculation="Triggered when pending_claims > 0 or (total_reports >= 10 and approved_claims == 0).",
                    assumptions_and_limitations="Participation claims measure logged civic activities and do not directly quantify physical diversion weight.",
                )
            )

        # Rule 6: Data Sufficiency & Geotag Quality Advisory
        if (
            predictive.status == "INSUFFICIENT_DATA"
            or model_validation.status == "INSUFFICIENT_DATA"
            or (total_reports > 0 and dataset_profile.geocoded_reports_count == 0)
        ):
            recommendations.append(
                PrescriptiveRecommendationItem(
                    action_id="REC-06",
                    title="Strengthen Historical & Geospatial Telemetry Coverage",
                    category="DATA_COLLECTION",
                    target_area_name="Data Pipeline Governance",
                    priority_level="HIGH" if predictive.status == "INSUFFICIENT_DATA" else "LOW",
                    priority_score=65.0 if predictive.status == "INSUFFICIENT_DATA" else 30.0,
                    identified_concern=(
                        "Forecasting or out-of-sample validation lacks sufficient time-series depth, or location coordinates are missing."
                    ),
                    supporting_evidence=(
                        f"Observed {predictive.available_periods} periods / {predictive.available_reports} reports; "
                        f"geocoded reports: {dataset_profile.geocoded_reports_count}/{total_reports}."
                    ),
                    recommended_action=(
                        "Maintain consistent daily incident logging over >= 21 calendar days and encourage optional location pin attachment for spatial hotspot precision."
                    ),
                    rule_or_calculation="Triggered when predictive/validation thresholds are unmet (< 21d / < 15 reports) or geocoded coverage is 0%.",
                    assumptions_and_limitations="Improves future statistical power; synthetic demo records must remain segregated via is_demo_data=True.",
                )
            )

        recommendations.sort(key=lambda r: r.priority_score, reverse=True)

        # Default What-If Simulation Scenario anchored on historical resolution throughput
        resolved_in_span = descriptive.resolved_reports
        hist_daily_influx = round(total_reports / max(1, span_days), 2)
        hist_daily_res = round(resolved_in_span / max(1, span_days), 2)
        default_capacity = max(1.0, round(hist_daily_res if hist_daily_res >= 0.5 else max(1.0, hist_daily_influx), 1))

        default_scenario = cls.compute_what_if_scenario(
            open_backlog=open_count,
            hist_daily_influx=hist_daily_influx,
            hist_daily_resolution=hist_daily_res,
            predictive=predictive,
            req=WhatIfScenarioRequest(
                assumed_daily_resolution_capacity=default_capacity,
                influx_adjustment_pct=0.0,
                backlog_focus_share_pct=50.0,
            ),
        )

        return PrescriptiveAnalytics(
            recommendations=recommendations,
            default_scenario=default_scenario,
        )

    @classmethod
    def compute_what_if_scenario(
        cls,
        open_backlog: int,
        hist_daily_influx: float,
        hist_daily_resolution: float,
        predictive: Any,
        req: WhatIfScenarioRequest,
    ) -> WhatIfScenarioResult:
        """Deterministic advisory queueing scenario comparing influx assumptions against assumed resolution capacity."""
        uses_manual = req.manual_daily_influx is not None
        if uses_manual:
            baseline_daily = round(float(req.manual_daily_influx), 2)
            source = "MANUAL_SCENARIO_INPUT"
            scenario_daily_influx = round(
                max(0.0, baseline_daily * (1.0 + req.influx_adjustment_pct / 100.0)), 2
            )
        elif (
            predictive is not None
            and predictive.status == "SUFFICIENT"
            and predictive.projected_horizon_reports is not None
            and predictive.forecast_horizon_days > 0
        ):
            baseline_daily = round(
                predictive.projected_horizon_reports / predictive.forecast_horizon_days, 2
            )
            source = "OLS_REGRESSION"
            scenario_daily_influx = round(
                max(0.0, baseline_daily * (1.0 + req.influx_adjustment_pct / 100.0)), 2
            )
        else:
            baseline_daily = hist_daily_influx
            source = "HISTORICAL_AVERAGE_FALLBACK"
            scenario_daily_influx = round(
                max(0.0, baseline_daily * (1.0 + req.influx_adjustment_pct / 100.0)), 2
            )

        capacity = round(req.assumed_daily_resolution_capacity, 2)
        backlog_dedicated = round(capacity * (req.backlog_focus_share_pct / 100.0), 2)

        # Unified queue balance: Backlog(t) = max(0, Backlog(0) + (Influx - Capacity) * t)
        net_change = round(scenario_daily_influx - capacity, 2)
        proj_7 = round(max(0.0, open_backlog + net_change * 7.0), 1)
        proj_14 = round(max(0.0, open_backlog + net_change * 14.0), 1)

        if open_backlog == 0 and net_change <= 0:
            traj: Literal["CLEARING", "GROWING", "STALLED", "ALREADY_CLEAR"] = "ALREADY_CLEAR"
            eta: Optional[float] = 0.0
        elif net_change < 0:
            traj = "CLEARING"
            eta = round(open_backlog / abs(net_change), 1) if open_backlog > 0 else 0.0
        elif net_change > 0:
            traj = "GROWING"
            eta = None
        else:
            traj = "STALLED"
            eta = None

        formula = (
            f"Projected Backlog(t) = max(0, {open_backlog} + ({scenario_daily_influx}/day - {capacity}/day) * t); "
            f"Net daily change = {net_change:+.2f}/day."
        )

        source_desc = (
            "administrator manual daily influx input"
            if uses_manual
            else (
                "OLS daily forecast average"
                if source == "OLS_REGRESSION"
                else "historical daily average (OLS insufficient)"
            )
        )
        advisory = (
            f"Hypothetical queue estimate using {source_desc} ({scenario_daily_influx}/day) vs assumed resolution capacity ({capacity}/day; "
            f"historical average resolved throughput is {hist_daily_resolution}/day). Remains subject to operational staffing."
        )

        return WhatIfScenarioResult(
            actual_open_backlog=open_backlog,
            actual_historical_daily_influx=hist_daily_influx,
            actual_historical_daily_resolution=hist_daily_resolution,
            forecast_source=source,
            uses_manual_influx=uses_manual,
            baseline_projected_daily_influx=baseline_daily,
            assumed_daily_resolution_capacity=capacity,
            influx_adjustment_pct=req.influx_adjustment_pct,
            backlog_focus_share_pct=req.backlog_focus_share_pct,
            scenario_daily_influx=scenario_daily_influx,
            effective_backlog_clearance_per_day=backlog_dedicated,
            net_daily_backlog_change=net_change,
            projected_backlog_after_7_days=proj_7,
            projected_backlog_after_14_days=proj_14,
            estimated_days_to_clear_backlog=eta,
            backlog_trajectory_status=traj,
            formula_explanation=formula,
            advisory_note=advisory,
        )

    @classmethod
    def run_what_if_scenario(
        cls,
        db: Session,
        req: WhatIfScenarioRequest,
        days: Optional[int] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        area_id: Optional[int] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        granularity: Literal["daily", "weekly"] = "daily",
        horizon_days: int = 7,
        dataset_mode: Literal["all", "production", "demo"] = "all",
    ) -> WhatIfScenarioResult:
        overview = cls.get_overview_analytics(
            db=db,
            days=days,
            start_date=start_date,
            end_date=end_date,
            area_id=area_id,
            category=category,
            status=status,
            granularity=granularity,
            horizon_days=horizon_days,
            dataset_mode=dataset_mode,
        )
        span_days = overview.dataset_profile.reporting_days
        hist_daily_influx = round(overview.total_reports / span_days, 2)
        hist_daily_res = round(overview.resolved_reports / span_days, 2)
        return cls.compute_what_if_scenario(
            open_backlog=overview.open_reports,
            hist_daily_influx=hist_daily_influx,
            hist_daily_resolution=hist_daily_res,
            predictive=overview.predictive,
            req=req,
        )

    @classmethod
    def generate_narrative_summary(
        cls,
        db: Session,
        days: Optional[int] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        area_id: Optional[int] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        granularity: Literal["daily", "weekly"] = "daily",
        horizon_days: int = 7,
        dataset_mode: Literal["all", "production", "demo"] = "all",
    ) -> NarrativeSummaryResponse:
        """Generates AI-assisted executive narrative grounded strictly in verified metrics and validation outputs.
        Zero resident PII is transmitted. Never fabricates savings, truck capacities, or performance scores.
        """
        overview = cls.get_overview_analytics(
            db=db,
            days=days,
            start_date=start_date,
            end_date=end_date,
            area_id=area_id,
            category=category,
            status=status,
            granularity=granularity,
            horizon_days=horizon_days,
            dataset_mode=dataset_mode,
        )
        now = datetime.now(timezone.utc)

        total_reports = overview.total_reports
        open_count = overview.open_reports
        resolved_count = overview.resolved_reports
        resolution_rate = overview.resolution_rate_pct
        avg_res_days = overview.resolution_performance.avg_resolution_days

        primary_hotspot = (
            overview.area_hotspots[0].area_name if overview.area_hotspots else "All Sectors"
        )
        top_cat = (
            overview.category_distribution[0].category.replace("_", " ").title()
            if overview.category_distribution
            else "None Recorded"
        )
        top_cat_pct = (
            overview.category_distribution[0].percentage
            if overview.category_distribution
            else 0.0
        )

        pred = overview.predictive
        val = overview.model_validation
        presc = overview.prescriptive

        val_summary = (
            {
                "status": val.status,
                "out_of_sample_mae": val.out_of_sample_metrics.mae if val.out_of_sample_metrics else None,
                "out_of_sample_rmse": val.out_of_sample_metrics.rmse if val.out_of_sample_metrics else None,
                "out_of_sample_r2": val.out_of_sample_metrics.r2 if val.out_of_sample_metrics else None,
                "diagnosis": val.overfitting_assessment.diagnosis if val.overfitting_assessment else None,
                "best_holdout_model": val.best_holdout_model,
                "is_synthetic_demo_data": val.is_synthetic_demo_data,
            }
            if val
            else {}
        )

        metrics_snapshot: Dict[str, Any] = {
            "dataset_mode": overview.dataset_profile.dataset_mode,
            "contains_demo_data": overview.dataset_profile.contains_demo_data,
            "data_start_date": overview.dataset_profile.data_start_date,
            "data_end_date": overview.dataset_profile.data_end_date,
            "observation_cutoff_date": overview.dataset_profile.observation_cutoff_date,
            "aggregated_periods_count": overview.dataset_profile.aggregated_periods_count,
            "filters": overview.filters.model_dump(),
            "total_reports": total_reports,
            "open_reports": open_count,
            "resolved_reports": resolved_count,
            "resolution_rate_pct": resolution_rate,
            "avg_resolution_days": avg_res_days,
            "primary_hotspot": primary_hotspot,
            "dominant_category": top_cat,
            "dominant_category_pct": top_cat_pct,
            "predictive_status": pred.status,
            "trend_direction": pred.trend_direction,
            "forecast_horizon_days": pred.forecast_horizon_days,
            "projected_horizon_reports": pred.projected_horizon_reports,
            "projected_weekly_reports": pred.projected_weekly_reports,
            "validation": val_summary,
            "total_claims_awarded": overview.community_engagement.total_claims_awarded,
            "total_points_distributed": overview.community_engagement.total_points_distributed,
            "recommendations": [
                {
                    "id": rec.action_id,
                    "title": rec.title,
                    "priority": rec.priority_level,
                    "action": rec.recommended_action,
                }
                for rec in presc.recommendations
            ],
        }

        rate_text = f"{resolution_rate}%" if resolution_rate is not None else "N/A (no reports)"
        turnaround_text = f"{avg_res_days:.2f} days" if avg_res_days is not None else "N/A"
        demo_banner = (
            " NOTE: This briefing reflects synthetic demonstration data (is_demo_data=True) and must not be interpreted as real-world operational accuracy."
            if overview.dataset_profile.contains_demo_data
            else ""
        )

        if pred.status == "SUFFICIENT":
            trend_word = (
                "rising"
                if pred.trend_direction == "UPWARD"
                else ("declining" if pred.trend_direction == "DOWNWARD" else "steady")
            )
            pred_para = (
                f"Looking ahead, past reporting trends (using Ordinary Least Squares (OLS) trend analysis across "
                f"{pred.dataset_size_periods} {pred.granularity} periods) show a {trend_word} pattern, with an estimated "
                f"{pred.projected_horizon_reports} new report(s) expected over the next {pred.forecast_horizon_days} days "
                f"(compared to {pred.recent_equivalent_reports} in the prior {pred.forecast_horizon_days}-day window)."
            )
        else:
            pred_para = (
                f"Forecasting Note: There is not enough past report history yet to estimate future report volume "
                f"({pred.sufficiency_message})."
            )

        if val.status == "SUFFICIENT" and val.out_of_sample_metrics:
            mae_val = val.out_of_sample_metrics.mae
            rmse_val = val.out_of_sample_metrics.rmse
            r2_val = val.out_of_sample_metrics.r2
            diag = val.overfitting_assessment.diagnosis if val.overfitting_assessment else ""
            reliability_note = (
                "making it a steady guide for short-term planning"
                if diag == "BALANCED_FIT"
                else "indicating limited predictive generalization — use forecasts only as a rough guide alongside local field updates"
            )
            r2_fragment = f", R² {r2_val:.3f}" if r2_val is not None else ""
            val_para = (
                f" When tested on unseen holdout periods, the forecast differed from actual counts by an average of "
                f"{mae_val:.2f} report(s) per {pred.granularity[:-2] if pred.granularity == 'daily' else 'week'} "
                f"(MAE {mae_val:.2f}, RMSE {rmse_val:.2f}{r2_fragment}), {reliability_note}."
            )
        else:
            val_para = " Accuracy Check: Skipped until enough multi-week history is available."

        top_rec = presc.recommendations[0] if presc.recommendations else None
        coverage_span = (
            f" ({overview.dataset_profile.data_start_date} to {overview.dataset_profile.data_end_date})"
            if overview.dataset_profile.data_start_date and overview.dataset_profile.data_end_date
            else ""
        )
        exec_summary = (
            f"Summary: Barangay Sabang recorded {total_reports} waste report(s){coverage_span} in this view "
            f"(scope: {overview.dataset_profile.dataset_mode}). "
            f"{resolved_count} have been resolved ({rate_text} completion rate, taking an average of {turnaround_text} each), "
            f"while {open_count} report(s) remain open and waiting for action. "
            f"Most reports came from {primary_hotspot}, and the top concern was {top_cat} ({top_cat_pct}% of reports).\n\n"
            f"{pred_para}{val_para}\n\n"
            + (
                f"Top Next Step ({top_rec.priority_level}): {top_rec.title} — {top_rec.recommended_action}"
                if top_rec
                else "No urgent follow-up actions were triggered for this period."
            )
            + demo_banner
        )

        key_findings = [
            f"Overall Volume & Progress: {total_reports} report(s) logged — {resolved_count} resolved ({rate_text}) and {open_count} still pending.",
            f"Main Reporting Hotspot & Issue: {primary_hotspot} had the highest volume; top issue is {top_cat} ({top_cat_pct}%).",
            pred_para,
            val_para.strip(),
            f"Community Participation: {overview.community_engagement.total_points_distributed} net ledger SAB-Points across {overview.community_engagement.total_claims_awarded} approved clean-up or segregation claims.",
        ]

        prescribed_directives = [
            f"[{rec.priority_level}] {rec.title}: {rec.recommended_action}"
            for rec in presc.recommendations
        ]
        recommended_actions = prescribed_directives or [
            "Maintain standard barangay schedule monitoring and log field updates consistently."
        ]

        model_used = "deterministic-grounded-analytics-engine"

        if settings.GEMINI_API_KEY:
            try:
                prompt_text = (
                    "You are an objective administrative analyst writing for non-technical Barangay Sabang officials. "
                    "Summarize ONLY the supplied verified, privacy-safe analytics metrics below in clear, everyday English.\n"
                    f"Verified Analytics JSON: {json.dumps(metrics_snapshot)}\n"
                    "STRICT GUARDRAILS:\n"
                    "- Write simply and clearly for non-technical readers; avoid statistical jargon and explain numbers in plain language.\n"
                    "- Do NOT invent operational costs, PHP savings, fuel consumption, truck capacities, or risk reduction percentages not present in the JSON.\n"
                    "- If predictive_status or validation.status is 'INSUFFICIENT_DATA', explicitly state in plain words that there is not enough history yet rather than inventing predictions or accuracy scores.\n"
                    "- Never treat R-squared as percentage prediction accuracy.\n"
                    "- If contains_demo_data is true, explicitly note that sample demonstration records are included.\n"
                    'Respond strictly as JSON: {"executive_summary": "...", "key_findings": ["..."], "recommended_actions": ["..."]}'
                )
                endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key={settings.GEMINI_API_KEY}"
                resp = httpx.post(
                    endpoint,
                    json={
                        "contents": [{"parts": [{"text": prompt_text}]}],
                        "generationConfig": {
                            "temperature": 0.1,
                            "response_mime_type": "application/json",
                        },
                    },
                    timeout=8.0,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    raw_content = (
                        data.get("candidates", [{}])[0]
                        .get("content", {})
                        .get("parts", [{}])[0]
                        .get("text", "")
                    )
                    parsed = json.loads(raw_content)
                    if "executive_summary" in parsed and "key_findings" in parsed:
                        exec_summary = parsed["executive_summary"]
                        key_findings = parsed["key_findings"]
                        gemini_actions = parsed.get("recommended_actions", [])
                        recommended_actions = prescribed_directives + [
                            a
                            for a in gemini_actions
                            if not any(rec.action_id in a for rec in presc.recommendations)
                        ]
                        model_used = "gemini-flash-lite-latest"
            except Exception as exc:
                logger.warning("Gemini narrative synthesis fallback to deterministic engine: %s", exc)

        return NarrativeSummaryResponse(
            title="Official Solid Waste Governance Executive Decision-Support Memorandum",
            executive_summary=exec_summary,
            key_findings=key_findings,
            recommended_actions=recommended_actions,
            model_used=model_used,
            generated_at=now,
            governance_disclaimer="Draft Decision-Support Aid • Prepared for Barangay Sabang Solid Waste Management Committee • Subject to human review • Aggregated telemetry with no resident PII displayed (RA 10173 aligned).",
            metrics_snapshot=metrics_snapshot,
            prescriptive=presc,
        )
