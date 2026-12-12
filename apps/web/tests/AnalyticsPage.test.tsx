import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import React from 'react';
import AdminAnalyticsPage from '@/app/admin/analytics/page';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';
import { AnalyticsOverviewResponse } from '@/types/analytics';

const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

const mockAnalyticsData: AnalyticsOverviewResponse = {
  filters: {
    days: null,
    start_date: null,
    end_date: null,
    area_id: null,
    category: null,
    status: null,
    granularity: 'daily',
    horizon_days: 7,
    dataset_mode: 'all',
  },
  dataset_profile: {
    dataset_mode: 'all',
    total_reports_in_scope: 24,
    production_reports_count: 24,
    demo_reports_count: 0,
    contains_demo_data: false,
    is_demonstration_only: false,
    data_start_date: '2026-10-01',
    data_end_date: '2026-10-30',
    span_days: 30,
    active_observation_days: 24,
    geocoded_reports_count: 6,
    scope_notice: 'Operational production records only (24 verified barangay report(s)).',
  },
  total_reports: 24,
  open_reports: 6,
  resolved_reports: 18,
  resolution_rate_pct: 75.0,
  category_distribution: [
    { category: 'UNCOLLECTED_GARBAGE', count: 15, percentage: 62.5 },
    { category: 'ILLEGAL_DUMPING', count: 9, percentage: 37.5 },
  ],
  status_distribution: [
    { status: 'SUBMITTED', count: 3, percentage: 12.5 },
    { status: 'IN_PROGRESS', count: 3, percentage: 12.5 },
    { status: 'RESOLVED', count: 18, percentage: 75.0 },
  ],
  area_hotspots: [
    {
      area_id: 1,
      area_name: 'Purok 1 Centro',
      report_count: 14,
      open_count: 4,
      resolved_count: 10,
      rejected_count: 0,
      percentage: 58.3,
      severity_level: 'CRITICAL',
    },
    {
      area_id: 2,
      area_name: 'Purok 2 Riverside',
      report_count: 10,
      open_count: 2,
      resolved_count: 8,
      rejected_count: 0,
      percentage: 41.7,
      severity_level: 'ELEVATED',
    },
  ],
  resolution_performance: {
    total_resolved: 18,
    avg_resolution_days: 1.45,
    median_resolution_days: 1.2,
  },
  community_engagement: {
    total_claims_submitted: 15,
    total_claims_awarded: 12,
    total_claims_rejected: 2,
    total_claims_pending: 1,
    claim_approval_rate_pct: 85.7,
    claim_rejection_rate_pct: 14.3,
    total_points_distributed: 600,
    active_initiatives_count: 3,
    ledger_breakdown: [
      { transaction_type: 'CLAIM_AWARD', entry_count: 12, total_points: 600 },
    ],
    participation_trend: [
      {
        date: '2026-10-25',
        claims_submitted: 3,
        claims_approved: 2,
        claims_rejected: 0,
        points_net: 100,
      },
    ],
  },
  decision_insights: [
    {
      title: 'Critical Waste Hotspot: Purok 1 Centro',
      level: 'CRITICAL',
      observation: 'Purok 1 Centro accounts for 58.3% of all community complaints.',
      recommendation: 'Coordinate focused barangay inspection in Purok 1 Centro.',
    },
  ],
  generated_at: new Date().toISOString(),
  descriptive: {
    total_reports: 24,
    open_reports: 6,
    resolved_reports: 18,
    rejected_reports: 0,
    resolution_rate_pct: 75.0,
    avg_resolution_days: 1.45,
    median_resolution_days: 1.2,
    total_claims_awarded: 12,
    total_points_distributed: 600,
    active_initiatives_count: 3,
    category_distribution: [
      { category: 'UNCOLLECTED_GARBAGE', count: 15, percentage: 62.5 },
      { category: 'ILLEGAL_DUMPING', count: 9, percentage: 37.5 },
    ],
    status_distribution: [
      { status: 'RESOLVED', count: 18, percentage: 75.0 },
      { status: 'SUBMITTED', count: 3, percentage: 12.5 },
      { status: 'IN_PROGRESS', count: 3, percentage: 12.5 },
    ],
    area_hotspots: [
      {
        area_id: 1,
        area_name: 'Purok 1 Centro',
        report_count: 14,
        open_count: 4,
        resolved_count: 10,
        rejected_count: 0,
        percentage: 58.3,
        severity_level: 'CRITICAL',
      },
    ],
    top_locations: [
      {
        location_text: 'Purok 1 Waiting Shed',
        area_name: 'Purok 1 Centro',
        count: 6,
        percentage: 25.0,
      },
    ],
    backlog_aging: [
      { bucket: '0-2 days', count: 2, percentage: 33.3 },
      { bucket: '3-7 days', count: 3, percentage: 50.0 },
      { bucket: '8-14 days', count: 1, percentage: 16.7 },
      { bucket: '15+ days', count: 0, percentage: 0.0 },
    ],
    day_of_week_distribution: [
      { day_index: 0, day_name: 'Mon', count: 6, percentage: 25.0 },
      { day_index: 1, day_name: 'Tue', count: 3, percentage: 12.5 },
      { day_index: 2, day_name: 'Wed', count: 4, percentage: 16.7 },
      { day_index: 3, day_name: 'Thu', count: 3, percentage: 12.5 },
      { day_index: 4, day_name: 'Fri', count: 4, percentage: 16.7 },
      { day_index: 5, day_name: 'Sat', count: 2, percentage: 8.3 },
      { day_index: 6, day_name: 'Sun', count: 2, percentage: 8.3 },
    ],
    temporal_heatmap: [
      { area_name: 'Purok 1 Centro', day_index: 0, day_name: 'Mon', count: 4 },
      { area_name: 'Purok 1 Centro', day_index: 1, day_name: 'Tue', count: 2 },
    ],
    geographic_summary: {
      geocoded_reports_count: 6,
      total_reports: 24,
      coverage_pct: 25.0,
      points: [
        {
          area_id: 1,
          area_name: 'Purok 1 Centro',
          latitude: 13.9425,
          longitude: 121.1645,
          report_count: 6,
          open_count: 2,
        },
      ],
      note: '6 of 24 reports (25.0%) carry GPS coordinates.',
    },
    daily_operational_trend: [
      {
        date: '2026-10-25',
        submitted_count: 4,
        resolved_count: 3,
        cumulative_submitted: 4,
        cumulative_resolved: 3,
      },
    ],
    historical_trend_series: [
      {
        date: '2026-10-24',
        submitted_count: 3,
        resolved_count: 2,
        cumulative_submitted: 3,
        cumulative_resolved: 2,
      },
      {
        date: '2026-10-25',
        submitted_count: 4,
        resolved_count: 3,
        cumulative_submitted: 7,
        cumulative_resolved: 5,
      },
    ],
  },
  predictive: {
    status: 'SUFFICIENT',
    sufficiency_message: 'OLS regression trained on 30 contiguous daily observations (24 reports).',
    required_min_periods: 14,
    required_min_reports: 10,
    available_periods: 30,
    available_reports: 24,
    available_active_periods: 20,
    algorithm: 'Ordinary Least Squares (OLS) Simple Linear Regression with Non-Negative Clamping',
    prediction_target: 'Future Waste Report Count (not physical waste weight)',
    granularity: 'daily',
    forecast_horizon_days: 7,
    forecast_horizon_periods: 7,
    training_period_start: '2026-10-01',
    training_period_end: '2026-10-30',
    dataset_size_periods: 30,
    generated_at: new Date().toISOString(),
    coefficients: {
      intercept: 0.45,
      slope_per_period: 0.032,
      equation: 'y_hat = max(0, 0.450 + 0.0320 * t)',
      residual_std_error: 0.62,
    },
    trend_direction: 'UPWARD',
    projected_horizon_reports: 10.5,
    projected_weekly_reports: 10.5,
    recent_equivalent_reports: 8.0,
    projected_change_pct: 31.3,
    baseline_moving_avg_horizon: 8.4,
    post_processing_rule: 'Clamp predicted report counts at >= 0.0 during both model evaluation and forecasting.',
    assumptions_and_limitations: [
      'Forecast target is citizen waste report count, not physical waste tonnage.',
    ],
    historical_fitted_series: [
      { date: '2026-10-29', period_index: 28, actual_count: 1, fitted_count: 1.35 },
      { date: '2026-10-30', period_index: 29, actual_count: 2, fitted_count: 1.38 },
    ],
    forecast_series: [
      {
        date: '2026-10-31',
        period_index: 30,
        predicted_count: 1.41,
        lower_bound: 0.2,
        upper_bound: 2.62,
        baseline_moving_avg: 1.2,
      },
      {
        date: '2026-11-01',
        period_index: 31,
        predicted_count: 1.44,
        lower_bound: 0.22,
        upper_bound: 2.66,
        baseline_moving_avg: 1.2,
      },
    ],
    area_forecasts: [
      {
        area_id: 1,
        area_name: 'Purok 1 Centro',
        historical_count: 14,
        open_count: 4,
        historical_share_pct: 58.3,
        status: 'SUFFICIENT',
        sufficiency_note: 'OLS fitted across 30 daily periods.',
        predicted_horizon_reports: 6.2,
        slope_per_period: 0.025,
        trend_direction: 'UPWARD',
        dominant_category: 'UNCOLLECTED_GARBAGE',
        recommended_monitoring_focus: 'Prioritize audit of recurring uncollected garbage complaints.',
      },
      {
        area_id: 2,
        area_name: 'Purok 2 Riverside',
        historical_count: 3,
        open_count: 1,
        historical_share_pct: 12.5,
        status: 'INSUFFICIENT_DATA',
        sufficiency_note: 'Suppressed: needs >= 8 reports.',
        predicted_horizon_reports: null,
        slope_per_period: null,
        trend_direction: 'INSUFFICIENT_DATA',
        dominant_category: 'ILLEGAL_DUMPING',
        recommended_monitoring_focus: 'Continue collecting area reports.',
      },
    ],
  },
  model_validation: {
    status: 'SUFFICIENT',
    sufficiency_message: 'Validated on 30 chronological daily periods (Train=24, Test=6, CV Folds=3).',
    is_synthetic_demo_data: false,
    evaluation_method: 'Chronological Holdout (24/6) & 3-Fold Expanding-Window Time-Series CV',
    train_period: '2026-10-01 to 2026-10-24',
    test_period: '2026-10-25 to 2026-10-30',
    train_size: 24,
    test_size: 6,
    data_validation_checks: ['Zero-fill missing-day handling applied.'],
    leakage_prevention_notes: ['Strict chronological split: training precedes testing.'],
    in_sample_metrics: {
      sample_size: 24,
      mae: 0.55,
      mse: 0.41,
      rmse: 0.64,
      r2: 0.34,
      r2_note: 'Explained variance relative to mean baseline.',
    },
    out_of_sample_metrics: {
      sample_size: 6,
      mae: 0.48,
      mse: 0.36,
      rmse: 0.6,
      r2: 0.28,
      r2_note: 'Explained variance relative to mean baseline (not percentage accuracy).',
    },
    baseline_comparisons: [
      {
        model_name: '7-Period Trailing Moving Average',
        description: 'Trailing MA baseline.',
        mae: 0.62,
        mse: 0.51,
        rmse: 0.71,
        mae_improvement_vs_model: -0.14,
      },
      {
        model_name: 'Seasonal Naive (Prior Weekday, lag=7)',
        description: 'Prior weekday baseline.',
        mae: 0.68,
        mse: 0.60,
        rmse: 0.77,
        mae_improvement_vs_model: -0.20,
      },
    ],
    rolling_origin_horizon_periods: 7,
    rolling_origin_comparisons: [
      {
        model_name: 'OLS Simple Linear Regression',
        origins_evaluated: 1,
        horizon_periods: 6,
        mae: 0.48,
        mse: 0.36,
        rmse: 0.6,
        r2: 0.28,
      },
    ],
    best_holdout_model: 'OLS Simple Linear Regression',
    regression_diagnostics: {
      residual_mean: 0.0,
      residual_std: 0.62,
      residual_min: -1.1,
      residual_max: 1.2,
      lag1_autocorrelation: 0.12,
      variance_ratio_late_vs_early: 1.05,
      outlier_count: 0,
      assumption_notes: ['Weak serial dependence in training residuals.'],
    },
    overfitting_assessment: {
      diagnosis: 'BALANCED_FIT',
      summary: 'Training RMSE and out-of-sample test RMSE remain comparable.',
      train_rmse: 0.64,
      test_rmse: 0.6,
      rmse_ratio: 0.94,
    },
    actual_vs_predicted: [
      {
        date: '2026-10-24',
        period_index: 23,
        split: 'TRAIN',
        actual_count: 1,
        predicted_count: 1.1,
        baseline_predicted: 1.2,
        residual: -0.1,
      },
      {
        date: '2026-10-25',
        period_index: 24,
        split: 'TEST',
        actual_count: 2,
        predicted_count: 1.5,
        baseline_predicted: 1.2,
        residual: 0.5,
      },
    ],
    cv_folds: [
      {
        fold: 1,
        train_start: '2026-10-01',
        train_end: '2026-10-14',
        test_start: '2026-10-15',
        test_end: '2026-10-19',
        train_size: 14,
        test_size: 5,
        ols_mae: 0.52,
        ols_rmse: 0.61,
        baseline_mae: 0.65,
        baseline_rmse: 0.75,
      },
    ],
    cv_mean_mae: 0.52,
    cv_mean_rmse: 0.61,
    cv_baseline_mean_mae: 0.65,
    cv_baseline_mean_rmse: 0.75,
    model_limitations: ['Simple linear trend assumes approximately linear drift.'],
  },
  prescriptive: {
    methodology: 'Transparent Rule-Based Priority Scoring & Advisory Queueing Simulation',
    authority_notice:
      'Advisory recommendations only. Fleet capacities and peso cost savings are excluded.',
    recommendations: [
      {
        action_id: 'REC-01',
        title: 'Triage Open Backlog & Aging Cases',
        category: 'TRIAGE_BACKLOG',
        target_area_id: null,
        target_area_name: 'All Pending Queues',
        priority_level: 'CRITICAL',
        priority_score: 76.0,
        identified_concern: '6 report(s) remain unresolved.',
        supporting_evidence: 'Median turnaround is 1.2 days.',
        recommended_action: 'Prioritize resolving oldest unresolved reports first.',
        rule_or_calculation: 'Score = min(100, 20 + min(40, open_count * 1.5) + min(40, aged_gt_7d * 3.0)).',
        assumptions_and_limitations: 'Assumes staff capacity can be allocated to backlog triage.',
      },
    ],
    default_scenario: {
      actual_open_backlog: 6,
      actual_historical_daily_influx: 0.8,
      actual_historical_daily_resolution: 0.6,
      forecast_source: 'OLS_REGRESSION',
      baseline_projected_daily_influx: 1.5,
      assumed_daily_resolution_capacity: 2.5,
      influx_adjustment_pct: 0,
      backlog_focus_share_pct: 50,
      scenario_daily_influx: 1.5,
      effective_backlog_clearance_per_day: 1.25,
      net_daily_backlog_change: -1.0,
      projected_backlog_after_7_days: 0.0,
      projected_backlog_after_14_days: 0.0,
      estimated_days_to_clear_backlog: 6.0,
      backlog_trajectory_status: 'CLEARING',
      formula_explanation: 'Net daily backlog change = 1.5 - 2.5 = -1.0/day.',
      advisory_note: 'Advisory simulation grounded in OLS forecast average.',
    },
  },
};

function setupAuth(role: 'BARANGAY_ADMIN' | 'BARANGAY_STAFF') {
  vi.spyOn(authContext, 'useAuth').mockReturnValue({
    user: {
      id: role === 'BARANGAY_ADMIN' ? 1 : 2,
      email: role === 'BARANGAY_ADMIN' ? 'admin@sabtrack.local' : 'staff@sabtrack.local',
      role,
      full_name: role === 'BARANGAY_ADMIN' ? 'Barangay Captain Admin' : 'Kagawad Staff',
      is_active: true,
      created_at: new Date().toISOString(),
    },
    permissions: ['analytics:read', 'reports:review'],
    loading: false,
    error: null,
    isAuthenticated: true,
    login: vi.fn(),
    loginWithFace: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    hasRole: (roles: string | string[]) => {
      const list = Array.isArray(roles) ? roles : [roles];
      return list.includes(role);
    },
    refreshSession: vi.fn(),
  });
}

describe('AdminAnalyticsPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(apiClient, 'getScheduleAreas').mockResolvedValue([]);
    setupAuth('BARANGAY_ADMIN');
  });

  it('renders unified overview KPIs, 3-pillar summary, and decision insights', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    expect(screen.getByText(/Business Analytics & Decision Intelligence/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText('24').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('75%').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('600').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Net SAB-Points/i)).toBeInTheDocument();
      expect(screen.getByText(/Critical Waste Hotspot: Purok 1 Centro/i)).toBeInTheDocument();
    });
  });

  it('shows the current selection’s preparation counts without sample values', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue({
      ...mockAnalyticsData,
      dataset_profile: {
        ...mockAnalyticsData.dataset_profile, source_rows: 30,
        excluded_duplicates: 3, excluded_invalid: 2, excluded_lifecycle: 1,
      },
    });
    render(<AdminAnalyticsPage />);
    const summary = await screen.findByText(/How report KPIs are counted/);
    expect(summary).toHaveTextContent('24 of 30 records included');
    fireEvent.click(summary);
    expect(screen.getByText(/Excluded from this selection/)).toHaveTextContent(
      /3 duplicates .* 2 incomplete or invalid .* 1 other archived or withdrawn/
    );
  });

  it('keeps the chart for the newest filter when an earlier request finishes later', async () => {
    let finishEarlierRequest!: (data: AnalyticsOverviewResponse) => void;
    const earlier = new Promise<AnalyticsOverviewResponse>((resolve) => { finishEarlierRequest = resolve; });
    const currentPoint = {
      ...mockAnalyticsData.descriptive.historical_trend_series[0],
      submitted_count: 42,
      resolved_count: 17,
    };
    const getOverview = vi.spyOn(apiClient, 'getAnalyticsOverview')
      .mockResolvedValueOnce(mockAnalyticsData)
      .mockReturnValueOnce(earlier)
      .mockResolvedValueOnce({
        ...mockAnalyticsData,
        descriptive: { ...mockAnalyticsData.descriptive, historical_trend_series: [currentPoint] },
      });
    render(<AdminAnalyticsPage />);
    await screen.findByRole('img', { name: /grouped bar chart/i });
    fireEvent.change(screen.getByLabelText('Category Filter'), { target: { value: 'ILLEGAL_DUMPING' } });
    await waitFor(() => expect(getOverview).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'ILLEGAL_DUMPING' })));
    fireEvent.change(screen.getByLabelText('Category Filter'), { target: { value: 'UNCOLLECTED_GARBAGE' } });
    const label = /42 submitted, 17 resolved/i;
    expect(await screen.findByLabelText(label)).toBeInTheDocument();
    await act(async () => finishEarlierRequest(mockAnalyticsData));
    expect(screen.getByLabelText(label)).toBeInTheDocument();

    fireEvent.click(screen.getByText('View exact report counts'));
    const values = await screen.findByRole('table', { name: 'Exact report counts by period' });
    const row = within(values).getByRole('row', { name: new RegExp(currentPoint.date) });
    expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['42', '17']);

    fireEvent.click(screen.getByRole('button', { name: 'Cumulative', exact: true }));
    expect(within(values).getByRole('columnheader', { name: 'Cumulative Submitted' })).toBeInTheDocument();
    expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      String(currentPoint.cumulative_submitted),
      String(currentPoint.cumulative_resolved),
    ]);
  });

  it('keeps chart and scope aligned across combined filters and reset', async () => {
    const overview = vi.spyOn(apiClient, 'getAnalyticsOverview').mockImplementation(async (filters = {}) => {
      const count = filters.status ? 3 : filters.days ? 8 : 24;
      return {
        ...mockAnalyticsData,
        filters: { ...mockAnalyticsData.filters, ...filters },
        total_reports: count,
        descriptive: {
          ...mockAnalyticsData.descriptive,
          historical_trend_series: [{
            ...mockAnalyticsData.descriptive.historical_trend_series[0],
            submitted_count: count, resolved_count: 0,
          }],
        },
      };
    });
    render(<AdminAnalyticsPage />);
    await screen.findByLabelText(/24 submitted, 0 resolved/i);
    const change = (name: string, value: string) =>
      fireEvent.change(screen.getByLabelText(name), { target: { value } });
    change('Date Range Filter', '30');
    await screen.findByLabelText(/8 submitted, 0 resolved/i);
    change('Dataset Provenance Scope', 'production');
    await screen.findByText(/Last 30 days .*production only/);
    change('Status Filter', 'SUBMITTED');
    await screen.findByLabelText(/3 submitted, 0 resolved/i);
    change('Aggregation Granularity', 'weekly');
    await waitFor(() => expect(overview).toHaveBeenLastCalledWith(expect.objectContaining({
      days: 30, granularity: 'weekly', status: 'SUBMITTED', dataset_mode: 'production',
    })));
    change('Status Filter', 'ALL');
    change('Date Range Filter', 'all');
    await screen.findByLabelText(/24 submitted, 0 resolved/i);
    expect(screen.queryByLabelText(/3 submitted, 0 resolved/i)).toBeNull();
  });

  it('switches across Descriptive, Predictive, Model Validation, and Prescriptive tabs', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);
    const simSpy = vi.spyOn(apiClient, 'simulatePrescriptiveScenario').mockResolvedValue({
      ...mockAnalyticsData.prescriptive.default_scenario,
      assumed_daily_resolution_capacity: 4.0,
      net_daily_backlog_change: -2.5,
      estimated_days_to_clear_backlog: 2.4,
    });

    render(<AdminAnalyticsPage />);
    await waitFor(() => expect(screen.getAllByText('75%').length).toBeGreaterThanOrEqual(1));

    // 1. Descriptive Tab
    fireEvent.click(screen.getByRole('button', { name: /Descriptive Analytics/i }));
    expect(screen.getAllByText(/Cumulative Reports and Resolutions/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Unresolved Backlog Aging/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Frequently Reported Streets and Subdivisions/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /grouped bar chart/i })).toBeInTheDocument();
    expect(screen.getAllByText('Purok 1 Waiting Shed').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Approval Rate Among Reviewed Claims/i).length).toBeGreaterThanOrEqual(1);

    // 2. Predictive Tab
    fireEvent.click(screen.getByRole('button', { name: /Predictive Analytics/i }));
    expect(screen.getByRole('img', { name: /OLS regression fit, and forecasted report counts/i })).toBeInTheDocument();
    expect(screen.getAllByText('y_hat = max(0, 0.450 + 0.0320 * t)').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Insufficient Area Data/i)).toBeInTheDocument();

    // 3. Model Validation Tab
    fireEvent.click(screen.getByRole('button', { name: /Model Validation/i }));
    expect(screen.getByText(/Out-of-Sample MAE/i)).toBeInTheDocument();
    expect(screen.getAllByText('0.480').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('0.600').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('BALANCED FIT').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/7-Period Trailing Moving Average/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Seasonal Naive/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Regression Diagnostics/i }));
    expect(screen.getByText(/Lag-1 Autocorrelation/i)).toBeInTheDocument();

    // 4. Prescriptive Tab + Interactive What-If Scenario Simulator
    fireEvent.click(screen.getByRole('button', { name: /Prescriptive Analytics/i }));
    expect(screen.getAllByText(/Triage Open Backlog & Aging Cases/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Run Scenario/i }));

    await waitFor(() => {
      expect(simSpy).toHaveBeenCalledTimes(1);
      expect(screen.getAllByText('2.4d').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('suppresses forecasts and validation metrics when historical data is insufficient', async () => {
    const insufficientData: AnalyticsOverviewResponse = {
      ...mockAnalyticsData,
      total_reports: 3,
      open_reports: 2,
      resolved_reports: 1,
      resolution_rate_pct: 33.3,
      predictive: {
        ...mockAnalyticsData.predictive,
        status: 'INSUFFICIENT_DATA',
        sufficiency_message:
          'Insufficient historical observations for reliable OLS forecasting. Requires at least 14 contiguous daily periods.',
        projected_horizon_reports: null,
        projected_weekly_reports: null,
        coefficients: null,
        forecast_series: [],
        historical_fitted_series: [],
      },
      model_validation: {
        ...mockAnalyticsData.model_validation,
        status: 'INSUFFICIENT_DATA',
        sufficiency_message:
          'Chronological holdout and expanding-window validation suppressed: requires at least 21 contiguous daily observations.',
        out_of_sample_metrics: null,
        in_sample_metrics: null,
        baseline_comparisons: [],
        cv_folds: [],
        actual_vs_predicted: [],
        overfitting_assessment: null,
      },
    };

    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(insufficientData);
    render(<AdminAnalyticsPage />);

    await waitFor(() => expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(1));

    fireEvent.click(screen.getByRole('button', { name: /Predictive Analytics/i }));
    expect(screen.getAllByText(/Forecasting Suppressed/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Model Validation/i }));
    expect(screen.getAllByText(/Model Evaluation Suppressed/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders View-Only access mode banner for BARANGAY_STAFF and hides AI narrative generation', async () => {
    setupAuth('BARANGAY_STAFF');
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    expect(screen.getByText('Staff View-Only Access Mode')).toBeInTheDocument();
    expect(screen.getByText('Read-Only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Summarize Reports/i })).not.toBeInTheDocument();
  });

  it('allows BARANGAY_ADMIN to synthesize and print official grounded memorandum', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);
    const spyNarrative = vi.spyOn(apiClient, 'getReportNarrativeSummary').mockResolvedValue({
      title: 'Official Solid Waste Governance Executive Decision-Support Memorandum',
      executive_summary:
        'Barangay Sabang logged 24 community reports with 75% resolution rate.',
      key_findings: ['Resolution rate is 75%.', 'Purok 1 Centro is primary hotspot.'],
      recommended_actions: ['[CRITICAL] REC-01: Prioritize oldest reports.'],
      model_used: 'deterministic-grounded-analytics-engine',
      generated_at: new Date().toISOString(),
      governance_disclaimer: 'Zero resident PII (RA 10173).',
      metrics_snapshot: {
        total_reports: 24,
        open_reports: 6,
        resolved_reports: 18,
        resolution_rate_pct: 75.0,
        avg_resolution_days: 1.45,
        primary_hotspot: 'Purok 1 Centro',
        dominant_category: 'Uncollected Garbage',
        trend_direction: 'UPWARD',
        projected_weekly_reports: 10.5,
        total_claims_awarded: 12,
        total_points_distributed: 600,
      },
    });
    const spyPrint = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<AdminAnalyticsPage />);

    const btns = screen.getAllByRole('button', { name: /Summarize Reports/i });
    fireEvent.click(btns[0]);

    await waitFor(() => {
      expect(spyNarrative).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Executive Narrative Overview/i)).toBeInTheDocument();
    });

    const printBtn = screen.getByRole('button', { name: /Download \/ Print PDF/i });
    fireEvent.click(printBtn);
    expect(spyPrint).toHaveBeenCalledTimes(1);

    // Verify comprehensive printable PDF report sections are rendered in plain, non-technical language
    const printable = document.getElementById('printable-memo');
    expect(printable).not.toBeNull();
    expect(printable?.textContent).toContain('What This Report Tells You (Plain Summary)');
    expect(printable?.textContent).toContain('I. Quick Overview (At-a-Glance Numbers)');
    expect(printable?.textContent).toContain('II. Written Executive Summary');
    expect(printable?.textContent).toContain('III. Breakdown of Waste Reports & Community Activity');
    expect(printable?.textContent).toContain('IV. Upcoming Report Outlook (Next 7 Days)');
    expect(printable?.textContent).toContain('V. How Reliable Is This Forecast? (Accuracy Check)');
    expect(printable?.textContent).toContain('VI. Recommended Action Plan & Workload Planning');
    expect(printable?.textContent).toContain('Reliable Trend Match');
    expect(printable?.textContent).toContain('y_hat = max(0, 0.450 + 0.0320 * t)');
    expect(printable?.textContent).toContain('7-Period Trailing Moving Average');
    expect(printable?.textContent).toContain('REC-01');

    // Hero Export PDF Report button also triggers window.print()
    fireEvent.click(screen.getByRole('button', { name: /Export PDF Report/i }));
    expect(spyPrint).toHaveBeenCalledTimes(2);
  });
});
