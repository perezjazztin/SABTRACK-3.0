export type AnalyticsTab = 'all' | 'descriptive' | 'predictive' | 'validation' | 'prescriptive';
export type AnalyticsGranularity = 'daily' | 'weekly';
export type DatasetMode = 'all' | 'production' | 'demo';

export interface AnalyticsQueryFilters {
  days?: number;
  start_date?: string;
  end_date?: string;
  area_id?: number;
  category?: string;
  status?: string;
  granularity?: AnalyticsGranularity;
  horizon_days?: number;
  dataset_mode?: DatasetMode;
}

export interface AnalyticsFilterState {
  days: number | null;
  start_date: string | null;
  end_date: string | null;
  area_id: number | null;
  category: string | null;
  status: string | null;
  granularity: AnalyticsGranularity;
  horizon_days: number;
  dataset_mode: DatasetMode;
}

export interface DatasetProfile {
  dataset_mode: DatasetMode;
  total_reports_in_scope: number;
  source_rows?: number;
  excluded_duplicates?: number;
  excluded_invalid?: number;
  excluded_lifecycle?: number;
  production_reports_count: number;
  demo_reports_count: number;
  contains_demo_data: boolean;
  is_demonstration_only: boolean;
  data_start_date: string | null;
  data_end_date: string | null;
  span_days: number;
  reporting_days?: number;
  unassigned_area_count?: number;
  active_observation_days: number;
  aggregated_periods_count?: number;
  observation_cutoff_date?: string | null;
  incomplete_periods_excluded?: number;
  timezone_label?: string;
  geocoded_reports_count: number;
  scope_notice: string;
}

export interface CategoryBreakdownItem {
  category: string;
  count: number;
  percentage: number;
}

export interface StatusBreakdownItem {
  status: string;
  count: number;
  percentage?: number;
}

export interface AreaHotspotItem {
  area_id: number | null;
  area_name: string;
  report_count: number;
  open_count: number;
  resolved_count: number;
  rejected_count: number;
  percentage: number;
  severity_level: 'CRITICAL' | 'ELEVATED' | 'NORMAL';
}

export interface LocationFrequencyItem {
  location_text: string;
  area_name: string;
  count: number;
  open_count?: number;
  percentage: number;
}

export interface BacklogAgingBucket {
  bucket: string;
  count: number;
  percentage: number;
}

export interface DayOfWeekCount {
  day_index: number;
  day_name: string;
  count: number;
  percentage: number;
}

export interface HeatmapCell {
  area_name: string;
  day_index: number;
  day_name: string;
  count: number;
}

export interface GeographicClusterPoint {
  area_id: number | null;
  area_name: string;
  latitude: number;
  longitude: number;
  report_count: number;
  open_count: number;
}

export interface GeographicSummary {
  geocoded_reports_count: number;
  total_reports: number;
  coverage_pct: number;
  points: GeographicClusterPoint[];
  note: string;
}

export interface ResolutionMetrics {
  total_resolved: number;
  avg_resolution_days: number | null;
  median_resolution_days: number | null;
}

export interface PointsLedgerBreakdownItem {
  transaction_type: string;
  entry_count: number;
  total_points: number;
}

export interface ParticipationTrendPoint {
  date: string;
  claims_submitted: number;
  claims_approved: number;
  claims_rejected: number;
  points_net: number;
}

export interface EngagementMetrics {
  total_claims_submitted: number;
  total_claims_awarded: number;
  total_claims_rejected: number;
  total_claims_pending: number;
  unique_participants_count?: number;
  claim_approval_rate_pct: number | null;
  claim_rejection_rate_pct: number | null;
  total_points_awarded?: number;
  total_points_corrected?: number;
  net_points_awarded?: number;
  total_points_redeemed?: number;
  total_points_distributed: number;
  active_initiatives_count: number;
  ledger_breakdown: PointsLedgerBreakdownItem[];
  participation_trend: ParticipationTrendPoint[];
}

export interface DecisionSupportInsight {
  title: string;
  level: 'CRITICAL' | 'WARNING' | 'POSITIVE' | 'NEUTRAL';
  observation: string;
  recommendation: string;
}

export interface TrendDataPoint {
  date: string;
  submitted_count: number;
  resolved_count: number;
  cumulative_submitted: number;
  cumulative_resolved: number;
}

export interface DescriptiveAnalytics {
  total_reports: number;
  open_reports: number;
  resolved_reports: number;
  rejected_reports: number;
  resolution_rate_pct: number | null;
  avg_resolution_days: number | null;
  median_resolution_days: number | null;
  total_claims_awarded: number;
  total_points_distributed: number;
  active_initiatives_count: number;
  category_distribution: CategoryBreakdownItem[];
  status_distribution: StatusBreakdownItem[];
  area_hotspots: AreaHotspotItem[];
  top_locations: LocationFrequencyItem[];
  backlog_aging: BacklogAgingBucket[];
  day_of_week_distribution: DayOfWeekCount[];
  temporal_heatmap: HeatmapCell[];
  geographic_summary?: GeographicSummary | null;
  daily_operational_trend: TrendDataPoint[];
  historical_trend_series: TrendDataPoint[];
}

export interface ForecastPoint {
  date: string;
  period_index: number;
  predicted_count: number;
  lower_bound: number;
  upper_bound: number;
  baseline_moving_avg: number;
}

export interface HistoricalFittedPoint {
  date: string;
  period_index: number;
  actual_count: number;
  fitted_count: number;
}

export interface ModelCoefficients {
  intercept: number;
  slope_per_period: number;
  equation: string;
  residual_std_error: number | null;
}

export interface AreaForecastItem {
  area_id: number | null;
  area_name: string;
  historical_count: number;
  open_count: number;
  historical_share_pct: number;
  status: 'SUFFICIENT' | 'INSUFFICIENT_DATA';
  sufficiency_note: string;
  predicted_horizon_reports: number | null;
  slope_per_period: number | null;
  trend_direction: 'UPWARD' | 'DOWNWARD' | 'STABLE' | 'INSUFFICIENT_DATA';
  dominant_category: string;
  recommended_monitoring_focus: string;
}

export interface PredictiveAnalytics {
  status: 'SUFFICIENT' | 'INSUFFICIENT_DATA';
  sufficiency_message: string;
  required_min_periods: number;
  required_min_reports: number;
  available_periods: number;
  available_reports: number;
  available_active_periods: number;
  algorithm: string;
  prediction_target: string;
  granularity: AnalyticsGranularity;
  forecast_horizon_days: number;
  forecast_horizon_periods: number;
  training_period_start: string | null;
  training_period_end: string | null;
  dataset_size_periods: number;
  generated_at: string | null;
  coefficients: ModelCoefficients | null;
  trend_direction: 'UPWARD' | 'DOWNWARD' | 'STABLE' | 'INSUFFICIENT_DATA';
  projected_horizon_reports: number | null;
  projected_weekly_reports: number | null;
  recent_equivalent_reports: number | null;
  projected_change_pct: number | null;
  baseline_moving_avg_horizon: number | null;
  post_processing_rule: string;
  assumptions_and_limitations: string[];
  historical_fitted_series: HistoricalFittedPoint[];
  forecast_series: ForecastPoint[];
  area_forecasts: AreaForecastItem[];
}

export interface RegressionMetricsBundle {
  sample_size: number;
  mae: number;
  mse: number;
  rmse: number;
  r2: number | null;
  r2_note: string | null;
}

export interface BaselineModelComparison {
  model_name: string;
  description: string;
  mae: number;
  mse: number;
  rmse: number;
  mae_improvement_vs_model: number;
}

export interface ValidationPoint {
  date: string;
  period_index: number;
  split: 'TRAIN' | 'TEST';
  actual_count: number;
  predicted_count: number;
  baseline_predicted: number;
  residual: number;
}

export interface CrossValidationFoldResult {
  fold: number;
  train_start: string;
  train_end: string;
  test_start: string;
  test_end: string;
  train_size: number;
  test_size: number;
  ols_mae: number;
  ols_rmse: number;
  baseline_mae: number;
  baseline_rmse: number;
}

export interface RollingOriginModelResult {
  model_name: string;
  origins_evaluated: number;
  horizon_periods: number;
  mae: number;
  mse: number;
  rmse: number;
  r2: number | null;
}

export interface RegressionDiagnostics {
  residual_mean: number;
  residual_std: number;
  residual_min: number;
  residual_max: number;
  lag1_autocorrelation: number | null;
  variance_ratio_late_vs_early: number | null;
  outlier_count: number;
  assumption_notes: string[];
}

export interface OverfittingAssessment {
  diagnosis:
    | 'BALANCED_FIT'
    | 'LIMITED_GENERALIZATION'
    | 'POTENTIAL_OVERFITTING'
    | 'HIGH_ERROR_UNDERFITTING'
    | 'INSUFFICIENT_FOR_DIAGNOSIS';
  summary: string;
  train_rmse: number | null;
  test_rmse: number | null;
  rmse_ratio: number | null;
}

export interface ModelValidationAnalytics {
  status: 'SUFFICIENT' | 'INSUFFICIENT_DATA';
  sufficiency_message: string;
  is_synthetic_demo_data: boolean;
  evaluation_method: string;
  train_period: string | null;
  test_period: string | null;
  train_size: number;
  test_size: number;
  data_validation_checks: string[];
  leakage_prevention_notes: string[];
  in_sample_metrics: RegressionMetricsBundle | null;
  out_of_sample_metrics: RegressionMetricsBundle | null;
  baseline_comparisons: BaselineModelComparison[];
  rolling_origin_horizon_periods?: number;
  rolling_origin_comparisons?: RollingOriginModelResult[];
  best_validation_model?: string | null;
  best_holdout_model?: string | null;
  regression_diagnostics?: RegressionDiagnostics | null;
  overfitting_assessment: OverfittingAssessment | null;
  actual_vs_predicted: ValidationPoint[];
  cv_folds: CrossValidationFoldResult[];
  cv_mean_mae: number | null;
  cv_mean_rmse: number | null;
  cv_baseline_mean_mae: number | null;
  cv_baseline_mean_rmse: number | null;
  model_limitations: string[];
}

export interface PrescriptiveRecommendationItem {
  action_id: string;
  title: string;
  category:
    | 'TRIAGE_BACKLOG'
    | 'HOTSPOT_MONITORING'
    | 'CATEGORY_INTERVENTION'
    | 'SCHEDULE_ALIGNMENT'
    | 'CIVIC_ENGAGEMENT'
    | 'DATA_COLLECTION';
  target_area_id: number | null;
  target_area_name: string;
  priority_level: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  priority_score: number;
  identified_concern: string;
  supporting_evidence: string;
  recommended_action: string;
  rule_or_calculation: string;
  assumptions_and_limitations: string;
}

export interface WhatIfScenarioRequest {
  assumed_daily_resolution_capacity: number;
  influx_adjustment_pct: number;
  backlog_focus_share_pct: number;
  manual_daily_influx?: number | null;
}

export interface WhatIfScenarioResult {
  actual_open_backlog: number;
  actual_historical_daily_influx: number;
  actual_historical_daily_resolution: number;
  forecast_source:
    | 'OLS_REGRESSION'
    | 'HISTORICAL_AVERAGE_FALLBACK'
    | 'MANUAL_SCENARIO_INPUT'
    | string;
  uses_manual_influx?: boolean;
  baseline_projected_daily_influx: number;
  assumed_daily_resolution_capacity: number;
  influx_adjustment_pct: number;
  backlog_focus_share_pct: number;
  scenario_daily_influx: number;
  effective_backlog_clearance_per_day: number;
  net_daily_backlog_change: number;
  projected_backlog_after_7_days: number;
  projected_backlog_after_14_days: number;
  estimated_days_to_clear_backlog: number | null;
  backlog_trajectory_status: 'CLEARING' | 'GROWING' | 'STALLED' | 'ALREADY_CLEAR';
  formula_explanation: string;
  advisory_note: string;
}

export interface PrescriptiveAnalytics {
  methodology: string;
  authority_notice: string;
  recommendations: PrescriptiveRecommendationItem[];
  default_scenario: WhatIfScenarioResult;
}

export interface AnalyticsOverviewResponse {
  filters: AnalyticsFilterState;
  dataset_profile: DatasetProfile;
  total_reports: number;
  open_reports: number;
  resolved_reports: number;
  resolution_rate_pct: number | null;
  category_distribution: CategoryBreakdownItem[];
  status_distribution: StatusBreakdownItem[];
  area_hotspots: AreaHotspotItem[];
  resolution_performance: ResolutionMetrics;
  community_engagement: EngagementMetrics;
  decision_insights: DecisionSupportInsight[];
  generated_at: string;
  descriptive: DescriptiveAnalytics;
  predictive: PredictiveAnalytics;
  model_validation: ModelValidationAnalytics;
  prescriptive: PrescriptiveAnalytics;
}

export interface NarrativeSummaryResponse {
  title: string;
  executive_summary: string;
  key_findings: string[];
  recommended_actions: string[];
  model_used: string;
  generated_at: string;
  governance_disclaimer: string;
  metrics_snapshot: {
    dataset_mode?: string;
    contains_demo_data?: boolean;
    total_reports: number;
    open_reports: number;
    resolved_reports: number;
    resolution_rate_pct: number | null;
    avg_resolution_days: number | null;
    primary_hotspot: string;
    dominant_category: string;
    dominant_category_pct?: number;
    predictive_status?: string;
    trend_direction: string;
    projected_weekly_reports: number | null;
    total_claims_awarded: number;
    total_points_distributed: number;
  };
  prescriptive?: PrescriptiveAnalytics;
}
