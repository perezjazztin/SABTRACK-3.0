import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import AdminAnalyticsPage from '@/app/admin/analytics/page';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';
import { AnalyticsOverviewResponse } from '@/types/analytics';

const mockAnalyticsData: AnalyticsOverviewResponse = {
  total_reports: 24,
  open_reports: 6,
  resolved_reports: 18,
  resolution_rate_pct: 75.0,
  category_distribution: [
    { category: 'UNCOLLECTED_GARBAGE', count: 15, percentage: 62.5 },
    { category: 'ILLEGAL_DUMPING', count: 9, percentage: 37.5 },
  ],
  status_distribution: [
    { status: 'SUBMITTED', count: 3 },
    { status: 'IN_PROGRESS', count: 3 },
    { status: 'RESOLVED', count: 18 },
  ],
  area_hotspots: [
    {
      area_id: 1,
      area_name: 'Purok 1 Centro',
      report_count: 14,
      percentage: 58.3,
      severity_level: 'CRITICAL',
    },
    {
      area_id: 2,
      area_name: 'Purok 2 Riverside',
      report_count: 10,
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
    total_claims_awarded: 12,
    total_points_distributed: 600,
    active_initiatives_count: 3,
  },
  decision_insights: [
    {
      title: 'Critical Waste Hotspot: Purok 1 Centro',
      level: 'CRITICAL',
      observation: 'Purok 1 Centro accounts for 58.3% of all community complaints.',
      recommendation: 'Deploy an immediate supplementary waste collection truck.',
    },
  ],
  procedure_step: 'Step 6: Visual Indicators & Decision Support',
  generated_at: new Date().toISOString(),
  descriptive: {
    total_reports: 24,
    open_reports: 6,
    resolved_reports: 18,
    resolution_rate_pct: 75.0,
    avg_resolution_days: 1.45,
    median_resolution_days: 1.2,
    total_claims_awarded: 12,
    total_points_distributed: 600,
    active_initiatives_count: 3,
    category_distribution: [
      { category: 'UNCOLLECTED_GARBAGE', count: 15, percentage: 62.5 },
    ],
    status_distribution: [
      { status: 'RESOLVED', count: 18 },
    ],
    area_hotspots: [
      {
        area_id: 1,
        area_name: 'Purok 1 Centro',
        report_count: 14,
        percentage: 58.3,
        severity_level: 'CRITICAL',
      },
    ],
    daily_operational_trend: [
      { date: '2026-10-25', submitted_count: 4, resolved_count: 3 },
    ],
  },
  predictive: {
    forecast_horizon_days: 7,
    trend_direction: 'UPWARD',
    projected_weekly_reports: 28.5,
    projected_change_pct: 18.7,
    backlog_clearance_eta_days: 2.1,
    projected_truck_runs_needed: 6,
    area_risk_forecasts: [
      {
        area_id: 1,
        area_name: 'Purok 1 Centro',
        historical_count: 14,
        predicted_weekly_incidents: 16.2,
        overflow_probability_pct: 78.5,
        risk_level: 'HIGH_RISK',
        predicted_dominant_category: 'UNCOLLECTED_GARBAGE',
        proactive_dispatch_action: 'Pre-deploy secondary waste collection vehicle and schedule daily eco-patrol inspection.',
      },
    ],
    model_methodology: 'Linear Trend Regression with 7-Day Moving Window & Bayesian Prior',
  },
  prescriptive: {
    optimization_strategy: 'Constrained Heuristic Resource Allocation & Risk Minimization',
    prescribed_actions: [
      {
        action_id: 'ACT-01',
        title: 'Dynamic Fleet Route Reallocation: Purok 1 Centro',
        category: 'ROUTING_AND_DISPATCH',
        target_area_id: 1,
        target_area_name: 'Purok 1 Centro',
        urgency: 'IMMEDIATE',
        rationale: 'Purok 1 Centro exhibits 78.5% waste overflow probability with 16.2 predicted incidents.',
        prescribed_action: 'Re-route primary compactor truck to prioritize morning collection in Purok 1 Centro (Mon/Wed/Fri, 06:00-09:00 AM).',
        required_resources: '1 4-Ton Compactor Truck, 2 Sanitation Personnel, 35L Diesel Allocation',
        expected_impact: 'Reduces Purok 1 Centro overflow probability to < 18.0%.',
        impact_score: 47.1,
      },
      {
        action_id: 'ACT-02',
        title: 'Targeted Civic Incentive Boost for Uncollected Garbage',
        category: 'CIVIC_INCENTIVES',
        target_area_id: 1,
        target_area_name: 'Purok 1 Centro',
        urgency: 'HIGH',
        rationale: 'Uncollected Garbage represents the largest volume of community reports.',
        prescribed_action: 'Activate a 1.5x SAB-Points multiplier for verified segregation claims in Purok 1 Centro for 14 days.',
        required_resources: 'Barangay Information Officer, 500 SAB-Points Incentive Ledger Reserve',
        expected_impact: '+35% increase in verified household segregation claims.',
        impact_score: 35.0,
      },
    ],
    resource_allocation: {
      recommended_truck_runs: 6,
      optimal_fleet_distribution: [
        {
          vehicle_id: 'TRUCK-01 (4-Ton Compactor)',
          assigned_purok: 'Purok 1 Centro',
          collection_window: '06:00 AM - 09:30 AM (Mon/Wed/Fri)',
          target_capacity_kg: 4000,
          priority_level: 'CRITICAL',
        },
        {
          vehicle_id: 'TRUCK-02 (2-Ton Mini-Dump)',
          assigned_purok: 'Purok 2 to Purok 7 (Peripheral Secondary Routes)',
          collection_window: '08:30 AM - 12:00 PM (Tue/Thu/Sat)',
          target_capacity_kg: 2000,
          priority_level: 'HIGH',
        },
      ],
      personnel_deployment_count: 14,
      patrol_frequency_recommendation: 'Twice Daily (Dawn/Dusk) in Critical Sectors; Routine Daily for Secondary Routes',
      estimated_operational_cost_php: 11120.0,
    },
    impact_simulation: {
      baseline_projected_reports: 28.5,
      mitigated_projected_reports: 16.8,
      projected_risk_reduction_pct: 41.1,
      baseline_backlog_clearance_days: 2.1,
      mitigated_backlog_clearance_days: 0.8,
      estimated_cost_savings_php: 10530.0,
    },
    enacted_kpi_target: 'Target < 48h Resolution SLA & Zero Purok Overflow',
  },
};

describe('AdminAnalyticsPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 3,
        email: 'admin.demo@sabtrack.local',
        role: 'BARANGAY_ADMIN',
        full_name: 'Barangay Captain Admin',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['analytics:read', 'reports:review'],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      hasPermission: vi.fn().mockReturnValue(true),
      hasRole: (roles: any) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_ADMIN');
      },
      refreshSession: vi.fn(),
    });
  });

  it('renders executive analytics and 6-stage pipeline banner', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    expect(screen.getByText(/Executive Business Analytics/i)).toBeInTheDocument();
    expect(screen.getByText(/Formal 6-Stage Business Analytics Procedure/i)).toBeInTheDocument();
    expect(screen.getByText(/RA 10173 Sanitized/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('24')).toBeInTheDocument();
      expect(screen.getByText('75%')).toBeInTheDocument();
      expect(screen.getByText('600')).toBeInTheDocument();
    });
  });

  it('displays geographic hotspot matrix and decision support insight', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Purok 1 Centro').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Critical Hotspot')).toBeInTheDocument();
      expect(screen.getByText(/Critical Waste Hotspot: Purok 1 Centro/i)).toBeInTheDocument();
      expect(screen.getByText(/Deploy an immediate supplementary waste collection truck/i)).toBeInTheDocument();
    });
  });

  it('renders predictive forecasting results and risk matrix', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Predictive Analytics & Operational Forecasts/i)).toBeInTheDocument();
      expect(screen.getAllByText('28.5').length).toBeGreaterThanOrEqual(1); // Projected weekly
      expect(screen.getAllByText('6').length).toBeGreaterThanOrEqual(2); // Open reports and truck runs
      expect(screen.getAllByText('2.1d').length).toBeGreaterThanOrEqual(1); // Clearance ETA
      expect(screen.getByText(/High Overflow Risk/i)).toBeInTheDocument();
      expect(screen.getByText('78.5%')).toBeInTheDocument();
      expect(screen.getByText(/Pre-deploy secondary waste collection vehicle/i)).toBeInTheDocument();
    });
  });

  it('renders View-Only access mode banner for BARANGAY_STAFF', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        email: 'staff.demo@sabtrack.local',
        role: 'BARANGAY_STAFF',
        full_name: 'Kagawad Staff',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['analytics:read', 'reports:review'],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      hasPermission: vi.fn().mockReturnValue(true),
      hasRole: (roles: any) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_STAFF');
      },
      refreshSession: vi.fn(),
    });

    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    expect(screen.getByText('Staff View-Only Access Mode')).toBeInTheDocument();
    expect(screen.getByText('Read-Only')).toBeInTheDocument();
  });

  it('allows BARANGAY_ADMIN to summarize reports and download/print official PDF memorandum', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin@sabtrack.local',
        role: 'BARANGAY_ADMIN',
        full_name: 'Barangay Captain Admin',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['analytics:read', 'reports:review'],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      hasPermission: vi.fn().mockReturnValue(true),
      hasRole: (roles: any) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_ADMIN');
      },
      refreshSession: vi.fn(),
    });

    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    const mockNarrative = {
      title: 'Official Solid Waste Governance Executive Decision-Support Memorandum',
      executive_summary: 'Barangay Sabang recorded 24 community reports with 75% resolution rate. Purok 1 Centro requires supplementary collection.',
      key_findings: [
        'Resolution efficiency is at 75%.',
        'Purok 1 Centro is the primary hotspot.',
        'Forecast projects stable trend.',
      ],
      recommended_actions: [
        'Dispatch immediate truck to Purok 1 Centro.',
        'Enforce segregation advisory bulletins.',
      ],
      model_used: 'deterministic-municipal-synthesis-engine',
      generated_at: new Date().toISOString(),
      governance_disclaimer: 'Draft Decision-Support Aid (RA 10173 Protected).',
      metrics_snapshot: {
        total_reports: 24,
        open_reports: 6,
        resolved_reports: 18,
        resolution_rate_pct: 75.0,
        avg_resolution_days: 1.45,
        primary_hotspot: 'Purok 1 Centro',
        dominant_category: 'Uncollected Garbage',
        trend_direction: 'STABLE',
        projected_weekly_reports: 12.0,
        backlog_clearance_eta_days: 2.3,
        total_claims_awarded: 12,
        total_points_distributed: 600,
      },
    };

    const spyNarrative = vi.spyOn(apiClient, 'getReportNarrativeSummary').mockResolvedValue(mockNarrative);
    const spyPrint = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<AdminAnalyticsPage />);

    // Admin should see Summarize Reports buttons
    const summarizeBtns = screen.getAllByRole('button', { name: /Summarize Reports/i });
    expect(summarizeBtns.length).toBeGreaterThanOrEqual(1);

    // Click Summarize Reports
    fireEvent.click(summarizeBtns[0]);

    await waitFor(() => {
      expect(spyNarrative).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Executive Narrative Overview/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Barangay Sabang recorded 24 community reports/i).length).toBeGreaterThanOrEqual(1);
    });

    // Check Download / Print PDF button
    const printBtn = screen.getByRole('button', { name: /Download \/ Print PDF/i });
    expect(printBtn).toBeInTheDocument();

    fireEvent.click(printBtn);
    expect(spyPrint).toHaveBeenCalledTimes(1);
  });

  it('renders prescriptive analytics results, actions, and simulation metrics', async () => {
    vi.spyOn(apiClient, 'getAnalyticsOverview').mockResolvedValue(mockAnalyticsData);

    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Prescriptive Analytics & Resource Optimization Plan/i)).toBeInTheDocument();
      expect(screen.getByText('-41.1%')).toBeInTheDocument(); // Simulated Risk Mitigation
      expect(screen.getByText('16.8')).toBeInTheDocument(); // Mitigated Weekly Influx
      expect(screen.getByText('0.8d')).toBeInTheDocument(); // Compressed Clearance
      expect(screen.getByText(/₱10,530/i)).toBeInTheDocument(); // Budget Savings
      expect(screen.getByText(/Dynamic Fleet Route Reallocation: Purok 1 Centro/i)).toBeInTheDocument();
      expect(screen.getByText(/Immediate Directive/i)).toBeInTheDocument();
      expect(screen.getByText('TRUCK-01 (4-Ton Compactor)')).toBeInTheDocument();
    });

    // Test switching to Prescriptive tab
    const prescriptiveTabBtn = screen.getByRole('button', { name: /Prescriptive \(Action Plan\)/i });
    expect(prescriptiveTabBtn).toBeInTheDocument();
    fireEvent.click(prescriptiveTabBtn);

    expect(screen.getByText(/Prescriptive Analytics & Resource Optimization Plan/i)).toBeInTheDocument();
  });
});
