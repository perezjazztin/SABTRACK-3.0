from typing import Literal, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_permission, require_role
from app.core.security import Permission, UserRole
from app.modules.analytics.schemas import (
    AnalyticsOverviewResponse,
    NarrativeSummaryResponse,
    WhatIfScenarioRequest,
    WhatIfScenarioResult,
)
from app.modules.analytics.assistant import AnalyticsQuestion, query_analytics
from app.modules.analytics.service import AnalyticsService
from app.modules.identity.models import User

router = APIRouter()


@router.get(
    "/overview",
    response_model=AnalyticsOverviewResponse,
    summary="Get aggregated business analytics overview, OLS forecasts, model validation, and prescriptive advisory",
)
def get_analytics_overview(
    days: Optional[int] = Query(default=None, ge=1, le=3650),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    area_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    granularity: Literal["daily", "weekly"] = Query(default="daily"),
    horizon_days: int = Query(default=7, ge=3, le=30),
    dataset_mode: Literal["all", "production", "demo"] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANALYTICS_READ)),
):
    """Retrieve descriptive aggregations, OLS report count forecasting, chronological validation metrics,
    and rule-based prescriptive recommendations with zero PII (RA 10173).
    """
    return AnalyticsService.get_overview_analytics(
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


@router.post(
    "/prescriptive/simulate",
    response_model=WhatIfScenarioResult,
    summary="Evaluate interactive advisory What-If capacity & influx scenario",
)
def simulate_prescriptive_scenario(
    payload: WhatIfScenarioRequest,
    days: Optional[int] = Query(default=None, ge=1, le=3650),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    area_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    granularity: Literal["daily", "weekly"] = Query(default="daily"),
    horizon_days: int = Query(default=7, ge=3, le=30),
    dataset_mode: Literal["all", "production", "demo"] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANALYTICS_READ)),
):
    """Computes transparent queueing scenario outcomes based on historical telemetry, OLS forecast (if sufficient),
    and administrator-supplied capacity/influx assumptions.
    """
    return AnalyticsService.run_what_if_scenario(
        db=db,
        req=payload,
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


@router.post(
    "/narrative-summary",
    response_model=NarrativeSummaryResponse,
    summary="Generate AI-assisted executive narrative summary for admins",
)
def generate_narrative_summary_endpoint(
    days: Optional[int] = Query(default=None, ge=1, le=3650),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    area_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    granularity: Literal["daily", "weekly"] = Query(default="daily"),
    horizon_days: int = Query(default=7, ge=3, le=30),
    dataset_mode: Literal["all", "production", "demo"] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.BARANGAY_ADMIN)),
):
    """Generates draft narrative executive briefing grounded exclusively in verified analytics outputs.
    Exclusively available for Barangay Admins. Emits zero resident PII."""
    return AnalyticsService.generate_narrative_summary(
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


@router.post("/ask", dependencies=[Depends(require_role(UserRole.BARANGAY_ADMIN))])
def ask_analytics(
    payload: AnalyticsQuestion,
    days: Optional[int] = Query(default=None, ge=1, le=3650),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    area_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    granularity: Literal["daily", "weekly"] = Query(default="daily"),
    horizon_days: int = Query(default=7, ge=3, le=30),
    dataset_mode: Literal["all", "production", "demo"] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANALYTICS_READ)),
):
    return query_analytics(
        db, payload, days=days, start_date=start_date, end_date=end_date,
        area_id=area_id, category=category, status=status, granularity=granularity,
        horizon_days=horizon_days, dataset_mode=dataset_mode,
    )
