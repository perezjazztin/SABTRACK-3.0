from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


# -------------------------------------------------------------
# Filter & Dataset Provenance Metadata
# -------------------------------------------------------------
class AnalyticsFilterState(BaseModel):
    days: Optional[int] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    area_id: Optional[int] = None
    category: Optional[str] = None
    status: Optional[str] = None
    granularity: Literal["daily", "weekly"] = "daily"
    horizon_days: int = 7
    dataset_mode: Literal["all", "production", "demo"] = "all"


class DatasetProfile(BaseModel):
    dataset_mode: Literal["all", "production", "demo"]
    total_reports_in_scope: int
    source_rows: int = 0
    excluded_duplicates: int = 0
    excluded_invalid: int = 0
    excluded_lifecycle: int = 0
    production_reports_count: int
    demo_reports_count: int
    contains_demo_data: bool
    is_demonstration_only: bool
    data_start_date: Optional[str] = None
    data_end_date: Optional[str] = None
    span_days: int = 0
    reporting_days: int = 1
    unassigned_area_count: int = 0
    active_observation_days: int = 0
    aggregated_periods_count: int = 0
    observation_cutoff_date: Optional[str] = None
    incomplete_periods_excluded: int = 0
    timezone_label: str = "Asia/Manila (UTC+8)"
    geocoded_reports_count: int = 0
    scope_notice: str


# -------------------------------------------------------------
# Descriptive Analytics Schema Elements
# -------------------------------------------------------------
class CategoryBreakdownItem(BaseModel):
    category: str
    count: int
    percentage: float


class StatusBreakdownItem(BaseModel):
    status: str
    count: int
    percentage: float = 0.0


class AreaHotspotItem(BaseModel):
    area_id: Optional[int]
    area_name: str
    report_count: int
    open_count: int = 0
    resolved_count: int = 0
    rejected_count: int = 0
    percentage: float
    severity_level: str  # 'CRITICAL' | 'ELEVATED' | 'NORMAL'


class LocationFrequencyItem(BaseModel):
    location_text: str
    area_name: str
    count: int
    open_count: int = 0
    percentage: float


class BacklogAgingBucket(BaseModel):
    bucket: str  # '0-2 days' | '3-7 days' | '8-14 days' | '15+ days'
    count: int
    percentage: float


class DayOfWeekCount(BaseModel):
    day_index: int  # 0=Mon .. 6=Sun
    day_name: str
    count: int
    percentage: float


class HeatmapCell(BaseModel):
    area_name: str
    day_index: int
    day_name: str
    count: int


class GeographicClusterPoint(BaseModel):
    area_id: Optional[int]
    area_name: str
    latitude: float
    longitude: float
    report_count: int
    open_count: int


class GeographicSummary(BaseModel):
    geocoded_reports_count: int
    total_reports: int
    coverage_pct: float
    points: List[GeographicClusterPoint]
    note: str


class ResolutionMetrics(BaseModel):
    total_resolved: int
    avg_resolution_days: Optional[float] = None
    median_resolution_days: Optional[float] = None


class PointsLedgerBreakdownItem(BaseModel):
    transaction_type: str
    entry_count: int
    total_points: int


class ParticipationTrendPoint(BaseModel):
    date: str
    claims_submitted: int
    claims_approved: int
    claims_rejected: int
    points_net: int


class EngagementMetrics(BaseModel):
    total_claims_submitted: int = 0
    total_claims_awarded: int
    total_claims_rejected: int = 0
    total_claims_pending: int = 0
    unique_participants_count: int = 0
    claim_approval_rate_pct: Optional[float] = None
    claim_rejection_rate_pct: Optional[float] = None
    total_points_awarded: int = 0
    total_points_corrected: int = 0
    net_points_awarded: int = 0
    total_points_redeemed: int = 0
    total_points_distributed: int
    active_initiatives_count: int
    ledger_breakdown: List[PointsLedgerBreakdownItem] = Field(default_factory=list)
    participation_trend: List[ParticipationTrendPoint] = Field(default_factory=list)


class DecisionSupportInsight(BaseModel):
    title: str
    level: str  # 'CRITICAL' | 'WARNING' | 'POSITIVE' | 'NEUTRAL'
    observation: str
    recommendation: str


class TrendDataPoint(BaseModel):
    date: str  # YYYY-MM-DD
    submitted_count: int
    resolved_count: int
    cumulative_submitted: int = 0
    cumulative_resolved: int = 0


class DescriptiveAnalytics(BaseModel):
    total_reports: int
    open_reports: int
    resolved_reports: int
    rejected_reports: int = 0
    resolution_rate_pct: Optional[float] = None
    avg_resolution_days: Optional[float] = None
    median_resolution_days: Optional[float] = None
    total_claims_awarded: int
    total_points_distributed: int
    active_initiatives_count: int
    category_distribution: List[CategoryBreakdownItem]
    status_distribution: List[StatusBreakdownItem]
    area_hotspots: List[AreaHotspotItem]
    top_locations: List[LocationFrequencyItem] = Field(default_factory=list)
    backlog_aging: List[BacklogAgingBucket] = Field(default_factory=list)
    day_of_week_distribution: List[DayOfWeekCount] = Field(default_factory=list)
    temporal_heatmap: List[HeatmapCell] = Field(default_factory=list)
    geographic_summary: Optional[GeographicSummary] = None
    daily_operational_trend: List[TrendDataPoint]
    historical_trend_series: List[TrendDataPoint] = Field(default_factory=list)


# -------------------------------------------------------------
# Predictive Analytics Schema Elements (Genuine OLS Linear Regression)
# -------------------------------------------------------------
class ForecastPoint(BaseModel):
    date: str
    period_index: int
    predicted_count: float
    lower_bound: float
    upper_bound: float
    baseline_moving_avg: float


class HistoricalFittedPoint(BaseModel):
    date: str
    period_index: int
    actual_count: int
    fitted_count: float


class ModelCoefficients(BaseModel):
    intercept: float
    slope_per_period: float
    equation: str
    residual_std_error: Optional[float] = None


class AreaForecastItem(BaseModel):
    area_id: Optional[int]
    area_name: str
    historical_count: int
    open_count: int
    historical_share_pct: float
    status: Literal["SUFFICIENT", "INSUFFICIENT_DATA"]
    sufficiency_note: str
    predicted_horizon_reports: Optional[float] = None
    slope_per_period: Optional[float] = None
    trend_direction: str  # 'UPWARD' | 'DOWNWARD' | 'STABLE' | 'INSUFFICIENT_DATA'
    dominant_category: str
    recommended_monitoring_focus: str


class PredictiveAnalytics(BaseModel):
    status: Literal["SUFFICIENT", "INSUFFICIENT_DATA"]
    sufficiency_message: str
    required_min_periods: int
    required_min_reports: int
    available_periods: int
    available_reports: int
    available_active_periods: int
    algorithm: str = "Ordinary Least Squares (OLS) Simple Linear Regression with Non-Negative Clamping"
    prediction_target: str = "Future Waste Report Count (not physical waste weight)"
    granularity: Literal["daily", "weekly"] = "daily"
    forecast_horizon_days: int = 7
    forecast_horizon_periods: int = 7
    training_period_start: Optional[str] = None
    training_period_end: Optional[str] = None
    dataset_size_periods: int = 0
    generated_at: Optional[datetime] = None
    coefficients: Optional[ModelCoefficients] = None
    trend_direction: str  # 'UPWARD' | 'DOWNWARD' | 'STABLE' | 'INSUFFICIENT_DATA'
    projected_horizon_reports: Optional[float] = None
    projected_weekly_reports: Optional[float] = None
    recent_equivalent_reports: Optional[float] = None
    projected_change_pct: Optional[float] = None
    baseline_moving_avg_horizon: Optional[float] = None
    post_processing_rule: str = "Clamp predicted report counts at >= 0.0 during both model evaluation and forecasting."
    assumptions_and_limitations: List[str] = Field(default_factory=list)
    historical_fitted_series: List[HistoricalFittedPoint] = Field(default_factory=list)
    forecast_series: List[ForecastPoint] = Field(default_factory=list)
    area_forecasts: List[AreaForecastItem] = Field(default_factory=list)


# -------------------------------------------------------------
# Model Validation & Evaluation Schema Elements
# -------------------------------------------------------------
class RegressionMetricsBundle(BaseModel):
    sample_size: int
    mae: float
    mse: float
    rmse: float
    r2: Optional[float] = None
    r2_note: Optional[str] = None


class BaselineModelComparison(BaseModel):
    model_name: str
    description: str
    mae: float
    mse: float
    rmse: float
    mae_improvement_vs_model: float  # negative means OLS has lower error


class ValidationPoint(BaseModel):
    date: str
    period_index: int
    split: Literal["TRAIN", "TEST"]
    actual_count: int
    predicted_count: float
    baseline_predicted: float
    residual: float


class CrossValidationFoldResult(BaseModel):
    fold: int
    train_start: str
    train_end: str
    test_start: str
    test_end: str
    train_size: int
    test_size: int
    ols_mae: float
    ols_rmse: float
    baseline_mae: float
    baseline_rmse: float


class RollingOriginModelResult(BaseModel):
    model_name: str
    origins_evaluated: int
    horizon_periods: int
    mae: float
    mse: float
    rmse: float
    r2: Optional[float] = None


class RegressionDiagnostics(BaseModel):
    residual_mean: float
    residual_std: float
    residual_min: float
    residual_max: float
    lag1_autocorrelation: Optional[float] = None
    variance_ratio_late_vs_early: Optional[float] = None
    outlier_count: int = 0
    assumption_notes: List[str] = Field(default_factory=list)


class OverfittingAssessment(BaseModel):
    diagnosis: Literal[
        "BALANCED_FIT",
        "LIMITED_GENERALIZATION",
        "POTENTIAL_OVERFITTING",
        "HIGH_ERROR_UNDERFITTING",
        "INSUFFICIENT_FOR_DIAGNOSIS",
    ]
    summary: str
    train_rmse: Optional[float] = None
    test_rmse: Optional[float] = None
    rmse_ratio: Optional[float] = None


class ModelValidationAnalytics(BaseModel):
    status: Literal["SUFFICIENT", "INSUFFICIENT_DATA"]
    sufficiency_message: str
    is_synthetic_demo_data: bool = False
    evaluation_method: str
    train_period: Optional[str] = None
    test_period: Optional[str] = None
    train_size: int = 0
    test_size: int = 0
    data_validation_checks: List[str] = Field(default_factory=list)
    leakage_prevention_notes: List[str] = Field(default_factory=list)
    in_sample_metrics: Optional[RegressionMetricsBundle] = None
    out_of_sample_metrics: Optional[RegressionMetricsBundle] = None
    baseline_comparisons: List[BaselineModelComparison] = Field(default_factory=list)
    rolling_origin_horizon_periods: int = 7
    rolling_origin_comparisons: List[RollingOriginModelResult] = Field(default_factory=list)
    best_validation_model: Optional[str] = None
    best_holdout_model: Optional[str] = None
    regression_diagnostics: Optional[RegressionDiagnostics] = None
    overfitting_assessment: Optional[OverfittingAssessment] = None
    actual_vs_predicted: List[ValidationPoint] = Field(default_factory=list)
    cv_folds: List[CrossValidationFoldResult] = Field(default_factory=list)
    cv_mean_mae: Optional[float] = None
    cv_mean_rmse: Optional[float] = None
    cv_baseline_mean_mae: Optional[float] = None
    cv_baseline_mean_rmse: Optional[float] = None
    model_limitations: List[str] = Field(default_factory=list)


# -------------------------------------------------------------
# Prescriptive Analytics & Interactive What-If Scenario Schemas
# -------------------------------------------------------------
class PrescriptiveRecommendationItem(BaseModel):
    action_id: str
    title: str
    category: Literal[
        "TRIAGE_BACKLOG",
        "HOTSPOT_MONITORING",
        "CATEGORY_INTERVENTION",
        "SCHEDULE_ALIGNMENT",
        "CIVIC_ENGAGEMENT",
        "DATA_COLLECTION",
    ]
    target_area_id: Optional[int] = None
    target_area_name: str
    priority_level: Literal["CRITICAL", "HIGH", "MODERATE", "LOW"]
    priority_score: float
    identified_concern: str
    supporting_evidence: str
    recommended_action: str
    rule_or_calculation: str
    assumptions_and_limitations: str


class WhatIfScenarioRequest(BaseModel):
    assumed_daily_resolution_capacity: float = Field(default=3.0, ge=0.1, le=100.0)
    influx_adjustment_pct: float = Field(default=0.0, ge=-75.0, le=200.0)
    backlog_focus_share_pct: float = Field(default=50.0, ge=10.0, le=90.0)
    manual_daily_influx: Optional[float] = Field(default=None, ge=0.0, le=500.0)


class WhatIfScenarioResult(BaseModel):
    # Actual Historical Measurement
    actual_open_backlog: int
    actual_historical_daily_influx: float
    actual_historical_daily_resolution: float
    # Model Forecast or Fallback
    forecast_source: str  # 'OLS_REGRESSION' | 'HISTORICAL_AVERAGE_FALLBACK' | 'MANUAL_SCENARIO_INPUT'
    uses_manual_influx: bool = False
    baseline_projected_daily_influx: float
    # Scenario Assumptions (Admin Inputs)
    assumed_daily_resolution_capacity: float
    influx_adjustment_pct: float
    backlog_focus_share_pct: float
    # Simulated Advisory Outcomes
    scenario_daily_influx: float
    effective_backlog_clearance_per_day: float
    net_daily_backlog_change: float
    projected_backlog_after_7_days: float
    projected_backlog_after_14_days: float
    estimated_days_to_clear_backlog: Optional[float] = None
    backlog_trajectory_status: Literal["CLEARING", "GROWING", "STALLED", "ALREADY_CLEAR"]
    formula_explanation: str
    advisory_note: str


class PrescriptiveAnalytics(BaseModel):
    methodology: str = "Transparent Rule-Based Priority Scoring & Advisory Queueing Simulation"
    authority_notice: str = (
        "Advisory recommendations only. Vehicle routing, staffing schedules, and field dispatch remain subject to Barangay Administrator authorization. Operational fleet capacities, fuel rates, and budget costs are excluded because resource cost tables are not modeled in the database."
    )
    recommendations: List[PrescriptiveRecommendationItem]
    default_scenario: WhatIfScenarioResult


# -------------------------------------------------------------
# Top-Level Business Analytics Response
# -------------------------------------------------------------
class AnalyticsOverviewResponse(BaseModel):
    filters: AnalyticsFilterState
    dataset_profile: DatasetProfile
    total_reports: int
    open_reports: int
    resolved_reports: int
    resolution_rate_pct: Optional[float] = None
    category_distribution: List[CategoryBreakdownItem]
    status_distribution: List[StatusBreakdownItem]
    area_hotspots: List[AreaHotspotItem]
    resolution_performance: ResolutionMetrics
    community_engagement: EngagementMetrics
    decision_insights: List[DecisionSupportInsight]
    generated_at: datetime
    descriptive: DescriptiveAnalytics
    predictive: PredictiveAnalytics
    model_validation: ModelValidationAnalytics
    prescriptive: PrescriptiveAnalytics


# -------------------------------------------------------------
# AI-Assisted Decision Support Narrative Briefing Schema
# -------------------------------------------------------------
class NarrativeSummaryResponse(BaseModel):
    title: str
    executive_summary: str
    key_findings: List[str]
    recommended_actions: List[str]
    model_used: str
    generated_at: datetime
    governance_disclaimer: str
    metrics_snapshot: Dict[str, Any]
    prescriptive: Optional[PrescriptiveAnalytics] = None
