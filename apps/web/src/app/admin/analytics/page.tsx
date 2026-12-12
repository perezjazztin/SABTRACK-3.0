'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getPersonnelBasePath } from '@/lib/portal-routes';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { InlineSystemNotice, PortalNavigationSkeleton, SkeletonAnalyticsWorkspace } from '@/components/ui/SystemStates';
import {
  ApiClientError,
  getAnalyticsOverview,
  getReportNarrativeSummary,
  getScheduleAreas,
  simulatePrescriptiveScenario,
  AreaItem,
} from '@/lib/api-client';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import { useAuth } from '@/lib/auth-context';
import {
  AnalyticsGranularity,
  AnalyticsOverviewResponse,
  AnalyticsQueryFilters,
  AnalyticsTab,
  DatasetMode,
  NarrativeSummaryResponse,
  WhatIfScenarioRequest,
  WhatIfScenarioResult,
} from '@/types/analytics';
import {
  ActualVsPredictedValidationChart,
  BacklogSimulationChart,
  CvFoldComparisonChart,
  DoughnutChart,
  DoughnutSlice,
  DualTrendChart,
  ForecastTrajectoryChart,
  HorizontalCategoryBarChart,
  ResidualsBarChart,
  ResidualsVsFittedChart,
  StackedAreaBarChart,
  TemporalHeatmap,
} from '@/components/analytics/AnalyticsCharts';
import { NarrativeBriefingPanel } from '@/components/analytics/NarrativeBriefingPanel';
import { PrintableAnalyticsReport } from '@/components/analytics/PrintableAnalyticsReport';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Database,
  Eye,
  Filter,
  FlaskConical,
  Info,
  Layers,
  MapPin,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Minus,
} from 'lucide-react';

const STATUS_COLORS: Record<string, string> = {
  RESOLVED: '#059669',
  IN_PROGRESS: '#0284c7',
  UNDER_REVIEW: '#f59e0b',
  SUBMITTED: '#f43f5e',
  REJECTED: '#64748b',
};

const SEVERITY_BADGES = {
  CRITICAL: { label: 'Critical', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  ELEVATED: { label: 'Elevated', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  NORMAL: { label: 'Normal', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const INSIGHT_BADGES = {
  CRITICAL: 'bg-rose-50 border-rose-200 text-rose-900',
  WARNING: 'bg-amber-50 border-amber-200 text-amber-900',
  POSITIVE: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  NEUTRAL: 'bg-slate-50 border-slate-200 text-slate-800',
};

const PRIORITY_BADGES: Record<string, string> = {
  CRITICAL: 'bg-rose-50 text-rose-700 border-rose-200',
  HIGH: 'bg-amber-50 text-amber-700 border-amber-200',
  MODERATE: 'bg-sky-50 text-sky-700 border-sky-200',
  LOW: 'bg-slate-100 text-slate-700 border-slate-200',
};

function InsufficientDataCard({
  title,
  message,
  details,
}: {
  title: string;
  message: string;
  details?: string[];
}) {
  return (
    <InlineSystemNotice tone="warning">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1">{message}</p>
      {details && details.length > 0 && (
        <ul className="ml-4 mt-2 list-disc space-y-1 text-xs">
          {details.map((d, idx) => (
            <li key={idx}>{d}</li>
          ))}
        </ul>
      )}
    </InlineSystemNotice>
  );
}

function AdminAnalyticsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const isAdmin = user?.role === 'BARANGAY_ADMIN';

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('all');
  const [daysFilter, setDaysFilter] = useState<string>('all');
  const [areaFilter, setAreaFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('daily');
  const [horizonDays, setHorizonDays] = useState<number>(7);
  const [datasetMode, setDatasetMode] = useState<DatasetMode>('all');
  const [trendMode, setTrendMode] = useState<'bar' | 'line' | 'area'>('bar');
  const [showTechNotes, setShowTechNotes] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const [areas, setAreas] = useState<AreaItem[]>([]);
  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const overviewRequest = useRef(0);
  const scopeRequest = useRef(0);
  const refreshingOverview = useRef(false);

  // What-If Scenario Simulator State
  const scenarioEdited = useRef(false);
  const [scenarioInput, setScenarioInput] = useState<WhatIfScenarioRequest>({
    assumed_daily_resolution_capacity: 5.0,
    influx_adjustment_pct: 0,
    backlog_focus_share_pct: 50,
    manual_daily_influx: null,
  });
  const editScenario = (update: (previous: WhatIfScenarioRequest) => WhatIfScenarioRequest) => {
    scenarioEdited.current = true;
    setScenarioInput(update);
  };
  const [scenarioResult, setScenarioResult] = useState<WhatIfScenarioResult | null>(null);
  const [scenarioBusy, setScenarioBusy] = useState(false);
  const [scenarioError, setScenarioError] = useState<string | null>(null);

  // Narrative Brief State
  const [narrative, setNarrative] = useState<NarrativeSummaryResponse | null>(null);
  const [narrativeLoading, setNarrativeLoading] = useState(false);
  const [narrativeError, setNarrativeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const queryTab = searchParams?.get('tab');
  useEffect(() => {
    if (queryTab) {
      const lower = queryTab.toLowerCase();
      if (['all', 'descriptive', 'predictive', 'validation', 'prescriptive'].includes(lower)) {
        setActiveTab(lower as AnalyticsTab);
      }
    }
  }, [queryTab]);

  const handleTabChange = (tab: AnalyticsTab) => {
    setActiveTab(tab);
    const basePath = getPersonnelBasePath(typeof window !== 'undefined' ? window.location.pathname : undefined, user?.role);
    router.replace(`${basePath}/analytics?tab=${tab}`, { scroll: false });
  };

  useEffect(() => {
    getScheduleAreas()
      .then((list) => setAreas(list))
      .catch(() => {
        // Non-blocking in isolated tests
      });
  }, []);

  const currentFilters = useCallback((): AnalyticsQueryFilters => {
    return {
      ...(daysFilter !== 'all' ? { days: Number(daysFilter) } : {}),
      ...(areaFilter !== 'ALL' ? { area_id: Number(areaFilter) } : {}),
      ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
      ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      granularity,
      horizon_days: horizonDays,
      dataset_mode: datasetMode,
    };
  }, [daysFilter, areaFilter, categoryFilter, statusFilter, granularity, horizonDays, datasetMode]);

  useEffect(() => {
    if (isAdmin) window.dispatchEvent(new CustomEvent('ecobot:filters', { detail: currentFilters() }));
  }, [isAdmin, currentFilters]);

  const fetchAnalytics = useCallback(
    async (silent = false) => {
      if (silent && refreshingOverview.current) return;
      const request = ++overviewRequest.current;
      if (!silent) {
        scopeRequest.current += 1;
        refreshingOverview.current = true;
        setLoading(true);
        setData(null);
        setError(null);
        setNarrative(null);
        setNarrativeLoading(false);
        setNarrativeError(null);
        setScenarioBusy(false);
        scenarioEdited.current = false;
      }
      try {
        const res = await getAnalyticsOverview(currentFilters());
        if (request !== overviewRequest.current) return;
        setData(res);
        if (!silent || !scenarioEdited.current) {
          setScenarioResult(res.prescriptive.default_scenario);
          setScenarioError(null);
          setScenarioInput({
            assumed_daily_resolution_capacity:
              res.prescriptive.default_scenario.assumed_daily_resolution_capacity,
            influx_adjustment_pct: res.prescriptive.default_scenario.influx_adjustment_pct,
            backlog_focus_share_pct: res.prescriptive.default_scenario.backlog_focus_share_pct,
            manual_daily_influx: null,
          });
        }
      } catch (err: unknown) {
        if (!silent && request === overviewRequest.current) {
          setError(err instanceof ApiClientError ? err.message : 'The analytics service did not respond. Try again.');
        }
      } finally {
        if (!silent && request === overviewRequest.current) {
          refreshingOverview.current = false;
          setLoading(false);
        }
      }
    },
    [currentFilters]
  );

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  useRealtimeSync(() => fetchAnalytics(true), { entity: '*', intervalMs: 60000 });

  const handleRunScenario = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const scope = scopeRequest.current;
    setScenarioBusy(true);
    setScenarioError(null);
    try {
      const res = await simulatePrescriptiveScenario(scenarioInput, currentFilters());
      if (scope === scopeRequest.current) setScenarioResult(res);
    } catch (err: unknown) {
      if (scope === scopeRequest.current) {
        setScenarioError(err instanceof Error ? err.message : 'Failed to run capacity scenario');
      }
    } finally {
      if (scope === scopeRequest.current) setScenarioBusy(false);
    }
  };

  const handleGenerateNarrative = async () => {
    const scope = scopeRequest.current;
    setNarrativeLoading(true);
    setNarrativeError(null);
    try {
      const res = await getReportNarrativeSummary(currentFilters());
      if (scope === scopeRequest.current) setNarrative(res);
    } catch (err: unknown) {
      if (scope === scopeRequest.current) {
        setNarrativeError(err instanceof Error ? err.message : 'Failed to synthesize narrative summary');
      }
    } finally {
      if (scope === scopeRequest.current) setNarrativeLoading(false);
    }
  };

  const handleCopyText = () => {
    if (!narrative) return;
    const text = `${narrative.title}\nGenerated: ${new Date(
      narrative.generated_at
    ).toLocaleString()}\nEngine: ${narrative.model_used}\n\nEXECUTIVE SUMMARY:\n${
      narrative.executive_summary
    }\n\nKEY FINDINGS:\n${narrative.key_findings
      .map((f, i) => `${i + 1}. ${f}`)
      .join('\n')}\n\nRECOMMENDED ACTIONS:\n${narrative.recommended_actions
      .map((a, i) => `${i + 1}. ${a}`)
      .join('\n')}\n\n${narrative.governance_disclaimer}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const descriptive = data?.descriptive;
  const predictive = data?.predictive;
  const validation = data?.model_validation;
  const prescriptive = data?.prescriptive;
  const profile = data?.dataset_profile;
  const scope = data?.filters;
  const scopeLabel = scope && [
    scope.days ? `Last ${scope.days} days` : 'All history',
    scope.area_id ? areas.find(area => area.id === scope.area_id)?.name ?? `Area #${scope.area_id}` : 'All areas',
    scope.category?.replaceAll('_', ' ') ?? 'All categories',
    scope.status?.replaceAll('_', ' ') ?? 'All statuses',
    scope.dataset_mode === 'all' ? 'All records' : `${scope.dataset_mode} only`,
  ].join(' · ');

  const statusSlices: DoughnutSlice[] = (descriptive?.status_distribution || []).map((s) => ({
    label: s.status.replace(/_/g, ' '),
    value: s.count,
    color: STATUS_COLORS[s.status] || '#64748b',
  }));

  const hasLimitedReliability =
    validation?.status === 'SUFFICIENT' &&
    (validation.overfitting_assessment?.diagnosis === 'LIMITED_GENERALIZATION' ||
      validation.overfitting_assessment?.diagnosis === 'POTENTIAL_OVERFITTING' ||
      validation.overfitting_assessment?.diagnosis === 'HIGH_ERROR_UNDERFITTING' ||
      (validation.out_of_sample_metrics?.r2 != null && validation.out_of_sample_metrics.r2 < 0));

  const diagnosisLabel = (diag?: string | null) => {
    if (!diag) return 'N/A';
    if (diag === 'LIMITED_GENERALIZATION' || diag === 'POTENTIAL_OVERFITTING') {
      return 'LIMITED GENERALIZATION';
    }
    return diag.replace(/_/g, ' ');
  };

  const overdueBacklogCount = (descriptive?.backlog_aging || [])
    .filter((b) => b.bucket === '8-14 days' || b.bucket === '15+ days')
    .reduce((acc, b) => acc + b.count, 0);

  const tabs: { key: AnalyticsTab; label: string; icon: React.ElementType }[] = [
    { key: 'all', label: 'Unified Overview', icon: Layers },
    { key: 'descriptive', label: 'Descriptive Analytics', icon: Activity },
    { key: 'predictive', label: 'Predictive Analytics', icon: Compass },
    { key: 'validation', label: 'Model Validation', icon: FlaskConical },
    { key: 'prescriptive', label: 'Prescriptive Analytics', icon: Sliders },
  ];

  const selectedAreaLabel =
    areaFilter === 'ALL'
      ? 'All Service Areas'
      : areas.find((a) => String(a.id) === areaFilter)?.name || `Area #${areaFilter}`;

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      requiredPermission="analytics:read"
      moduleName="Business Analytics & Predictive Insights"
    >
      <div className="space-y-6 print:hidden">
        {/* Staff Read-Only Banner */}
        {!isAdmin && (
          <div className="flex items-center gap-3 p-4 bg-blue-50/80 border border-blue-200/80 rounded-2xl text-blue-900 text-xs">
            <div className="p-2 bg-blue-100 text-blue-700 rounded-xl flex-shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="flex-1">
              <p className="font-bold">Staff View-Only Access Mode</p>
              <p className="text-blue-700/90 text-[11px] mt-0.5">
                Viewing Barangay Sabang analytics, OLS forecasts, model validation diagnostics, and advisory scenarios in read-only mode.
              </p>
            </div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-mono font-semibold border border-blue-200">
              Read-Only
            </span>
          </div>
        )}

        {/* Hero Header */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-lg sm:p-7">
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -right-6 -top-6 h-36 w-36 rounded-full border border-white/10" />
          <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-950">
                <ShieldCheck className="h-3 w-3" />
                Aggregated Telemetry &bull; No Resident PII Displayed (RA 10173 Aligned)
              </span>
              <h1 className="font-[family-name:var(--font-display)] text-2xl font-black tracking-tight sm:text-3xl">
                Business Analytics &amp; Decision Intelligence
              </h1>
              <p className="text-xs text-emerald-100/80 sm:text-sm max-w-2xl">
                Descriptive reporting, OLS time-series count forecasting, chronological model validation, and explainable administrative advisories for Barangay Sabang.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleGenerateNarrative}
                  disabled={narrativeLoading}
                  className="inline-flex items-center rounded-xl bg-[#b6f23a] px-4 py-2 text-xs font-extrabold text-emerald-950 transition hover:brightness-95 disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 mr-1.5 ${narrativeLoading ? 'animate-spin' : ''}`} />
                  {narrativeLoading ? 'Summarizing...' : 'Summarize Reports'}
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="inline-flex items-center rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
                  onClick={() => window.dispatchEvent(new CustomEvent('ecobot:ask', { detail: currentFilters() }))}
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  Ask EcoBot
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!data}
                className="inline-flex items-center rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
                title="Generate structured PDF report of current analytics and active findings"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Export PDF Report
              </button>
              <button
                type="button"
                onClick={() => fetchAnalytics()}
                disabled={loading}
                className="inline-flex items-center rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* 5-Tab Bar */}
          <div className="relative z-10 mt-5 flex flex-wrap items-center gap-1.5 rounded-2xl bg-black/20 p-1.5 ring-1 ring-white/10">
            {tabs.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleTabChange(key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    active
                      ? 'bg-white text-emerald-950 shadow-sm'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Consistent Analytical Filter Bar */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 flex-shrink-0">
              <Filter className="h-4 w-4 text-emerald-700" />
              <span>Dataset &amp; Model Filters</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-1 text-xs">
              <select
                aria-label="Date Range Filter"
                value={daysFilter}
                onChange={(e) => setDaysFilter(e.target.value)}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="all">All Available History</option>
                <option value="7">Last 7 Days</option>
                <option value="30">Last 30 Days</option>
                <option value="90">Last 90 Days</option>
              </select>

              <select
                aria-label="Service Area Filter"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="ALL">All Service Areas</option>
                {areas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Category Filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="ALL">All Categories</option>
                <option value="UNCOLLECTED_GARBAGE">Uncollected Garbage</option>
                <option value="OVERFLOWING_BIN">Overflowing Bin</option>
                <option value="ILLEGAL_DUMPING">Illegal Dumping</option>
                <option value="IMPROPER_SEGREGATION">Improper Segregation</option>
                <option value="HAZARDOUS_WASTE">Hazardous Waste</option>
                <option value="OTHER">Other</option>
              </select>

              <select
                aria-label="Status Filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="ALL">All Statuses</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="RESOLVED">Resolved</option>
                <option value="REJECTED">Rejected</option>
              </select>

              <select
                aria-label="Aggregation Granularity"
                value={granularity}
                onChange={(e) => setGranularity(e.target.value as AnalyticsGranularity)}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="daily">Daily Series</option>
                <option value="weekly">Weekly Series</option>
              </select>

              <select
                aria-label="Forecast Horizon"
                value={horizonDays}
                onChange={(e) => setHorizonDays(Number(e.target.value))}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value={7}>Horizon: 7 Days</option>
                <option value={14}>Horizon: 14 Days</option>
                <option value={21}>Horizon: 21 Days</option>
              </select>

              <select
                aria-label="Dataset Provenance Scope"
                value={datasetMode}
                onChange={(e) => setDatasetMode(e.target.value as DatasetMode)}
                className="max-w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                <option value="all">All Records</option>
                <option value="production">Production Only</option>
                <option value="demo">Demo Synthetic Only</option>
              </select>
            </div>
          </div>

          {profile && (
            <div
              className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-[11px] ${
                profile.contains_demo_data
                  ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                  : 'border-emerald-200/70 bg-emerald-50/60 text-emerald-900'
              }`}
            >
              <p className="w-full text-sm font-semibold" aria-live="polite">{scopeLabel}</p>
              <span className="flex items-center gap-2 font-medium">
                <Database className="h-3.5 w-3.5 flex-shrink-0" />
                {profile.scope_notice}
              </span>
              <span className="font-mono text-[10px]">
                Report dates: {profile.data_start_date ?? 'N/A'} → {profile.data_end_date ?? 'N/A'} ({profile.active_observation_days} active days
                {profile.aggregated_periods_count ? ` · ${profile.aggregated_periods_count} ${granularity} periods` : ''})
              </span>
            </div>
          )}
          {profile && (
            <details className="mt-3 text-xs text-slate-600">
              <summary className="cursor-pointer font-semibold text-slate-800">
                How report KPIs are counted
                {profile.source_rows != null && (
                  <span className="ml-2 font-medium text-emerald-800">
                    {profile.total_reports_in_scope.toLocaleString('en-US')} of {profile.source_rows.toLocaleString('en-US')} records included
                  </span>
                )}
              </summary>
              {profile.source_rows != null && (
                <div className="mt-3 space-y-2 leading-relaxed">
                  <p className="font-semibold text-slate-800">
                    Excluded from this selection · {profile.excluded_duplicates} duplicates · {profile.excluded_invalid} incomplete or invalid · {profile.excluded_lifecycle} other archived or withdrawn
                  </p>
                  <p>
                    We count only one copy when the resident, filing timestamp, report details, location,
                    evidence, workflow state and dataset match exactly. Reports marked as duplicates are
                    also excluded. Similar complaints filed separately stay in the count.
                  </p>
                  <p>
                    Reports need a title, description, location, valid category and status, and a filing
                    time that is not in the future. Missing or out-of-range coordinates affect map coverage
                    only. Resolution times exclude completion dates before filing or in the future.
                  </p>
                </div>
              )}
              <p className="mt-2">
                Total Reports counts eligible database records that match the selected dates (Philippine time),
                area, category, status, and dataset. Administrative corrections remain in historical totals.
              </p>
              <p className="mt-2">
                Resolution Rate divides resolved reports by those same eligible records. Open Backlog counts
                active submitted, under-review, and in-progress reports within the selected scope.
              </p>
              <p className="mt-2">
                The trend groups submissions by filing date and resolutions by completion date for the same
                reports. The KPI uses current status. An incident completed outside the displayed dates
                can count toward the KPI without appearing as a resolution in the chart.
              </p>
              <p className="mt-2">
                Participation and points use date and dataset filters only. Forecasts exclude incomplete days
                and boundary weeks. The latest report can predate today.
              </p>
              {Boolean(profile.unassigned_area_count) && (
                <p className="mt-2 font-medium">
                  Reports without an assigned area remain in overall totals ({profile.unassigned_area_count}).
                  They are excluded when a specific service area is selected.
                </p>
              )}
            </details>
          )}
        </div>

        {error && (
          <InlineSystemNotice action={
            <button type="button" onClick={() => fetchAnalytics()} className="min-h-11 rounded-lg px-3 font-semibold underline focus-visible:outline focus-visible:outline-2">
              Retry
            </button>
          }>
            <p className="font-semibold">Analytics could not load</p>
            <p>{error}</p>
          </InlineSystemNotice>
        )}

        {/* ==================== INITIAL ANALYTICS SKELETON ==================== */}
        {loading && !data ? (
          <SkeletonAnalyticsWorkspace />
        ) : null}

        {/* ==================== UNIFIED OVERVIEW ==================== */}
        {data && activeTab === 'all' && (
          <div className="space-y-6">
            {/* Concise 4-Card KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Total Waste Reports</span>
                  <Layers className="h-4 w-4 text-emerald-700" />
                </div>
                <div className="text-3xl font-black text-slate-900">
                  {loading ? '--' : data?.total_reports ?? 0}
                </div>
                <p className="text-[11px] text-slate-500">
                  {profile?.production_reports_count ?? 0} production &bull; {profile?.demo_reports_count ?? 0} synthetic demo
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Unresolved Backlog</span>
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                </div>
                <div className="text-3xl font-black text-amber-600">
                  {loading ? '--' : data?.open_reports ?? 0}
                </div>
                <p className="text-[11px] text-slate-500">Submitted, Under Review, or In Progress</p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Resolution Rate</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="text-3xl font-black text-emerald-700">
                  {loading
                    ? '--'
                    : data?.resolution_rate_pct !== null && data?.resolution_rate_pct !== undefined
                    ? `${data.resolution_rate_pct}%`
                    : 'N/A'}
                </div>
                <p className="text-[11px] text-slate-500">
                  Avg turnaround:{' '}
                  {data?.resolution_performance.avg_resolution_days != null
                    ? `${data.resolution_performance.avg_resolution_days}d`
                    : 'N/A'}{' '}
                  (median{' '}
                  {data?.resolution_performance.median_resolution_days != null
                    ? `${data.resolution_performance.median_resolution_days}d`
                    : 'N/A'}
                  )
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-bold uppercase tracking-wider">Net SAB-Points</span>
                  <Award className="h-4 w-4 text-emerald-700" />
                </div>
                <div className="text-3xl font-black text-emerald-800">
                  {loading ? '--' : (data?.community_engagement.total_points_distributed ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-slate-500">
                  {data?.community_engagement.total_claims_awarded ?? 0} approved claims (
                  {data?.community_engagement.claim_approval_rate_pct != null
                    ? `${data.community_engagement.claim_approval_rate_pct}% among reviewed`
                    : 'No reviewed claims'}
                  )
                </p>
              </div>
            </div>

            {/* 3-Pillar Executive Snapshot */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Predictive Snapshot */}
              <div className="rounded-2xl border border-sky-200/80 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-sky-900">
                    Predictive Outlook (OLS)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTabChange('predictive')}
                    className="text-[11px] font-bold text-sky-700 hover:underline"
                  >
                    Open Forecasts →
                  </button>
                </div>
                {predictive?.status === 'SUFFICIENT' ? (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-black text-slate-900">
                        {predictive.projected_horizon_reports}
                      </span>
                      <span className="text-xs text-slate-500">
                        projected reports ({predictive.forecast_horizon_days}d)
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">
                      Based on complete periods through {profile?.observation_cutoff_date ?? predictive.training_period_end}.
                      {profile?.contains_demo_data && ' Includes synthetic records. Use for demonstration only.'}
                    </p>
                    <p className="text-xs font-mono text-slate-600">{predictive.coefficients?.equation}</p>
                    {hasLimitedReliability && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Reliability Warning: Limited out-of-sample generalization — treat forecast as a rough directional guide.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-amber-800 bg-amber-50 rounded-xl p-3 border border-amber-200">
                    {predictive?.sufficiency_message || 'Awaiting sufficient time-series history.'}
                  </p>
                )}
              </div>

              {/* Validation Snapshot */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    Model Validation (Out-of-Sample)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTabChange('validation')}
                    className="text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    Open Validation →
                  </button>
                </div>
                {validation?.status === 'SUFFICIENT' && validation.out_of_sample_metrics ? (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block">Test MAE</span>
                      <span className="text-lg font-black text-slate-900">
                        {validation.out_of_sample_metrics.mae.toFixed(2)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block">Test RMSE</span>
                      <span className="text-lg font-black text-slate-900">
                        {validation.out_of_sample_metrics.rmse.toFixed(2)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block">Test R²</span>
                      <span className="text-lg font-black text-slate-900">
                        {validation.out_of_sample_metrics.r2 != null
                          ? validation.out_of_sample_metrics.r2.toFixed(2)
                          : 'N/A'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-amber-800 bg-amber-50 rounded-xl p-3 border border-amber-200">
                    {validation?.sufficiency_message || 'Validation suppressed until sufficient chronological history exists.'}
                  </p>
                )}
              </div>

              {/* Prescriptive Snapshot */}
              <div className="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                    Top Prescriptive Advisory
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTabChange('prescriptive')}
                    className="text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    Open Action Plan →
                  </button>
                </div>
                {prescriptive?.recommendations[0] ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {prescriptive.recommendations[0].action_id}: {prescriptive.recommendations[0].title}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          PRIORITY_BADGES[prescriptive.recommendations[0].priority_level] || ''
                        }`}
                      >
                        Score {prescriptive.recommendations[0].priority_score}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800">
                      {prescriptive.recommendations[0].recommended_action}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {prescriptive.recommendations[0].supporting_evidence}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No urgent prescriptive alerts.</p>
                )}
              </div>
            </div>

            {/* Historical Trend & Status Snapshot */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Historical Submitted vs Resolved Reports
                  </h2>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setTrendMode('bar')}
                      aria-pressed={trendMode === 'bar'}
                      className={`rounded-md px-2 py-1 ${trendMode === 'bar' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'}`}
                    >
                      Period Counts
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendMode('line')}
                      aria-pressed={trendMode === 'line'}
                      className={`rounded-md px-2 py-1 ${trendMode === 'line' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'}`}
                    >
                      Period Trend
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendMode('area')}
                      aria-pressed={trendMode === 'area'}
                      className={`rounded-md px-2 py-1 ${trendMode === 'area' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'}`}
                    >
                      Cumulative
                    </button>
                  </div>
                </div>
                <DualTrendChart
                  data={descriptive?.historical_trend_series || []}
                  mode={trendMode}
                  granularity={granularity}
                />
                <p className="text-[11px] text-slate-500">
                  {trendMode === 'area'
                    ? 'Shows accumulated submissions and resolutions across the selected periods.'
                    : `Compares newly submitted reports against resolved cases per ${granularity === 'weekly' ? 'week' : 'day'}.`}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Status Distribution
                </h2>
                <DoughnutChart
                  slices={statusSlices}
                  centerLabel="Reports"
                  centerValue={data?.total_reports ?? 0}
                />
              </div>
            </div>

            {/* Decision Support Insights */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Key Analytical Insights
                </h2>
                <span className="text-[11px] text-slate-400">Generated from live scope</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(data?.decision_insights || []).map((ins, i) => (
                  <div
                    key={i}
                    className={`rounded-xl border p-4 space-y-1.5 ${INSIGHT_BADGES[ins.level] || INSIGHT_BADGES.NEUTRAL}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">{ins.title}</h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/70">
                        {ins.level}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed">{ins.observation}</p>
                    <p className="text-sm font-semibold leading-relaxed">{ins.recommendation}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== DESCRIPTIVE ANALYTICS ==================== */}
        {data && activeTab === 'descriptive' && (
          <div className="space-y-6">
            {/* Trend Line & Cumulative Area Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Submitted vs Resolved by Period ({granularity})
                </h2>
                <DualTrendChart
                  data={descriptive?.historical_trend_series || []}
                  mode="bar"
                  granularity={granularity}
                />
                <p className="text-[11px] text-slate-500">
                  Tracks incoming submissions vs. completed resolutions per {granularity === 'weekly' ? 'ISO week' : 'day'}. Each resolved report is counted once using its earliest RESOLVED audit timestamp.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Cumulative Reports and Resolutions
                </h2>
                <DualTrendChart
                  data={descriptive?.historical_trend_series || []}
                  mode="area"
                  granularity={granularity}
                />
                <p className="text-[11px] text-slate-500">
                  Shows accumulated reporting and resolution activity over time. Note: Cumulative submitted minus cumulative resolved does not automatically equal open backlog because rejected or reopened tickets also affect queue counts.
                </p>
              </div>
            </div>

            {/* Status Doughnut & Sorted Waste Category Horizontal Bars */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Report Status Distribution
                </h2>
                <DoughnutChart
                  slices={statusSlices}
                  centerLabel="Total"
                  centerValue={descriptive?.total_reports ?? 0}
                />
                <p className="text-[11px] text-slate-500">
                  Resolution Rate = Resolved ({descriptive?.resolved_reports ?? 0}) &divide; Total Eligible Reports ({descriptive?.total_reports ?? 0}). Measures ticket closure progress, not model accuracy or physical waste tonnage reduction.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Waste Category Distribution (Sorted)
                </h2>
                <HorizontalCategoryBarChart categories={descriptive?.category_distribution || []} />
                <p className="text-[11px] text-slate-500">
                  Ranks reported waste complaint types by count and share of total eligible reports in scope.
                </p>
              </div>
            </div>

            {/* Stacked Service Area Bar + Backlog Aging */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Reports by Service Area (Reporting Hotspots)
                  </h2>
                  {!scope?.area_id && descriptive?.area_hotspots[0]?.area_id != null && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        SEVERITY_BADGES[descriptive.area_hotspots[0].severity_level]?.cls
                      }`}
                    >
                      Top Hotspot: {descriptive.area_hotspots[0].area_name}
                    </span>
                  )}
                </div>
                <StackedAreaBarChart areas={descriptive?.area_hotspots || []} />
                <p className="text-[11px] text-slate-500">
                  Limitation: High report counts indicate reporting hotspots, which may reflect population density or resident platform adoption rather than physical waste tonnage alone.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Unresolved Backlog Aging
                  </h2>
                  <div className="flex items-center gap-2">
                    {overdueBacklogCount > 0 && (
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                        {overdueBacklogCount} aged &gt; 7 days
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-slate-500">
                      {descriptive?.open_reports ?? 0} open
                    </span>
                  </div>
                </div>
                <div className="space-y-3">
                  {(descriptive?.backlog_aging || []).map((b) => (
                    <div key={b.bucket} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-bold text-slate-700">{b.bucket}</span>
                        <span className="font-mono text-slate-600">
                          {b.count} ({b.percentage}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            b.bucket === '15+ days'
                              ? 'bg-rose-500'
                              : b.bucket === '8-14 days'
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                          }`}
                          style={{ width: `${b.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Measured from each unresolved ticket&rsquo;s submission timestamp to the current evaluation clock (independent of the historical series cutoff date).
                </p>
              </div>
            </div>

            {/* Day of Week Heatmap + Geographic Coverage */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Day-of-Week &amp; Area Reporting Heatmap
                </h2>
                <TemporalHeatmap cells={descriptive?.temporal_heatmap || []} />
                <div className="grid grid-cols-7 gap-1 pt-2 border-t border-slate-100 text-center text-[10px]">
                  {(descriptive?.day_of_week_distribution || []).map((d) => (
                    <div key={d.day_index} className="rounded-lg bg-slate-50 py-1.5 px-1">
                      <span className="block font-bold text-slate-700">{d.day_name}</span>
                      <span className="font-mono text-emerald-800">{d.count}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Shows citizen report submission timing by weekday and service area; it does not directly measure physical garbage generated on that day.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Incident Coordinate Coverage
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-slate-500">
                      Coverage: {descriptive?.geographic_summary?.coverage_pct ?? 0}%
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  {descriptive?.geographic_summary?.note}
                </p>
              </div>
            </div>

            {/* Top Reported Locations & Community Engagement */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-emerald-700" />
                  Frequently Reported Streets and Subdivisions (Top 10)
                </h2>
                {!descriptive?.top_locations.length ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No standardized locations in this scope.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-600">
                        <tr>
                          <th className="px-2.5 py-2 text-center">#</th>
                          <th className="px-3 py-2">Street or Subdivision</th>
                          <th className="px-3 py-2">Service Area</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-right">Open</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {descriptive.top_locations.map((loc, idx) => (
                          <tr key={idx}>
                            <td className="px-2.5 py-2 text-center font-mono text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-2 font-medium text-slate-800">{loc.location_text}</td>
                            <td className="px-3 py-2 text-slate-500">{loc.area_name}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                              {loc.count} ({loc.percentage}%)
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-amber-700">
                              {loc.open_count ?? 0}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-emerald-700" />
                  Community Participation &amp; SAB-Points Ledger Summary
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-emerald-50 p-2.5 border border-emerald-200/70">
                    <span className="text-[10px] text-emerald-800 block font-semibold">Approval Rate Among Reviewed Claims</span>
                    <span className="text-lg font-black text-emerald-900">
                      {data?.community_engagement.claim_approval_rate_pct != null
                        ? `${data.community_engagement.claim_approval_rate_pct}%`
                        : 'N/A'}
                    </span>
                    <span className="block text-[10px] text-emerald-800/80">
                      {data?.community_engagement.total_claims_awarded ?? 0} approved / {(data?.community_engagement.total_claims_awarded ?? 0) + (data?.community_engagement.total_claims_rejected ?? 0)} reviewed
                    </span>
                  </div>
                  <div className="rounded-xl bg-rose-50 p-2.5 border border-rose-200/70">
                    <span className="text-[10px] text-rose-800 block font-semibold">Rejected / Pending Claims</span>
                    <span className="text-lg font-black text-rose-900">
                      {data?.community_engagement.total_claims_rejected ?? 0} / {data?.community_engagement.total_claims_pending ?? 0}
                    </span>
                    <span className="block text-[10px] text-rose-800/80">
                      of {data?.community_engagement.total_claims_submitted ?? 0} total submitted
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70">
                    <span className="text-[10px] text-slate-600 block font-semibold">Participants / Awarded</span>
                    <span className="text-lg font-black text-slate-900">
                      {data?.community_engagement.unique_participants_count ?? '--'}
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      {(data?.community_engagement.total_points_awarded ?? 0).toLocaleString()} gross pts awarded
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      {data?.community_engagement.total_points_corrected?.toLocaleString(undefined, { signDisplay: 'exceptZero' }) ?? 0} pts corrected · {(data?.community_engagement.net_points_awarded ?? 0).toLocaleString()} net awarded
                    </span>
                  </div>
                  <div className="rounded-xl bg-emerald-50/60 p-2.5 border border-emerald-200/70">
                    <span className="text-[10px] text-emerald-900 block font-semibold">Net Ledger Movement</span>
                    <span className="text-lg font-black text-emerald-900">
                      {(data?.community_engagement.total_points_distributed ?? 0).toLocaleString()}
                    </span>
                    <span className="block text-[10px] text-emerald-800/80">
                      -{(data?.community_engagement.total_points_redeemed ?? 0).toLocaleString()} redeemed
                    </span>
                  </div>
                </div>

                {!data?.community_engagement.ledger_breakdown.length ? (
                  <p className="text-xs text-slate-500 py-3 text-center">No SAB-Points ledger transactions in date range.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Transaction Type</th>
                          <th className="px-3 py-2 text-center">Entries</th>
                          <th className="px-3 py-2 text-right">Net Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.community_engagement.ledger_breakdown.map((row) => (
                          <tr key={row.transaction_type}>
                            <td className="px-3 py-2 font-semibold text-slate-800">
                              {row.transaction_type.replace(/_/g, ' ')}
                            </td>
                            <td className="px-3 py-2 text-center font-mono text-slate-600">
                              {row.entry_count}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-emerald-800">
                              {row.total_points >= 0 ? `+${row.total_points}` : row.total_points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== PREDICTIVE ANALYTICS ==================== */}
        {data && activeTab === 'predictive' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Predictive Analytics &bull; Report Count Forecasting
                  </h2>
                  <p className="text-xs text-slate-500">
                    Algorithm: {predictive?.algorithm || 'OLS Simple Linear Regression'} &bull; Target:{' '}
                    {predictive?.prediction_target || 'Waste report counts'}
                  </p>
                </div>
                <span className="font-mono text-[11px] rounded-full bg-sky-50 border border-sky-200 text-sky-900 px-3 py-1">
                  Horizon: Next {predictive?.forecast_horizon_days ?? horizonDays} days ({predictive?.granularity ?? granularity})
                </span>
              </div>

              {predictive?.status !== 'SUFFICIENT' ? (
                <InsufficientDataCard
                  title="Forecasting Suppressed — Insufficient Historical Observations"
                  message={
                    predictive?.sufficiency_message ||
                    'Not enough contiguous reporting history to fit a reliable regression trend.'
                  }
                  details={[
                    `Available periods: ${predictive?.available_periods ?? 0} (Minimum required: ${predictive?.required_min_periods ?? 14})`,
                    `Available reports: ${predictive?.available_reports ?? 0} (Minimum required: ${predictive?.required_min_reports ?? 10})`,
                    `Active reporting periods: ${predictive?.available_active_periods ?? 0}`,
                    'No unsupported probabilities or regression forecasts are displayed while sample coverage is insufficient.',
                  ]}
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sky-900">
                        Forecast ({predictive.forecast_horizon_days}d Total)
                      </span>
                      <div className="flex items-center justify-between">
                        <span className="text-3xl font-black text-slate-900">
                          {predictive.projected_horizon_reports}
                        </span>
                        {predictive.trend_direction === 'UPWARD' ? (
                          <TrendingUp className="h-5 w-5 text-rose-500" />
                        ) : predictive.trend_direction === 'DOWNWARD' ? (
                          <TrendingDown className="h-5 w-5 text-emerald-600" />
                        ) : (
                          <Minus className="h-5 w-5 text-slate-400" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Trend: <strong>{predictive.trend_direction}</strong> (vs{' '}
                        {predictive.baseline_moving_avg_horizon} MA baseline)
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Fitted Regression Equation
                      </span>
                      <p className="text-xs font-mono font-bold text-slate-900 break-all pt-1">
                        {predictive.coefficients?.equation}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Residual SE: {predictive.coefficients?.residual_std_error ?? 'N/A'}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Training Period &amp; Sample
                      </span>
                      <p className="text-sm font-bold text-slate-900 pt-1">
                        {predictive.dataset_size_periods} {predictive.granularity} periods
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {predictive.training_period_start} → {predictive.training_period_end}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Post-Processing &amp; Timestamp
                      </span>
                      <p className="text-[11px] text-slate-700 leading-snug pt-0.5">
                        {predictive.post_processing_rule}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {predictive.generated_at
                          ? new Date(predictive.generated_at).toLocaleString()
                          : '--'}
                      </p>
                    </div>
                  </div>

                  {hasLimitedReliability && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
                      <strong>Forecast Reliability Warning:</strong> Out-of-sample model validation indicates{' '}
                      <strong>{diagnosisLabel(validation?.overfitting_assessment?.diagnosis)}</strong> (Test R&sup2;{' '}
                      {validation?.out_of_sample_metrics?.r2 != null ? validation.out_of_sample_metrics.r2.toFixed(3) : 'N/A'}).
                      The ~95% interval band represents model-based statistical uncertainty (not 95% forecast accuracy). Use alongside barangay field schedules.
                    </div>
                  )}

                  <ForecastTrajectoryChart
                    fitted={predictive.historical_fitted_series}
                    forecast={predictive.forecast_series}
                  />
                  <p className="text-[11px] text-slate-500">
                    Final forecasting model is fitted on all {predictive.dataset_size_periods} confirmed {predictive.granularity} periods ({predictive.training_period_start} to {predictive.training_period_end}), so its coefficients may differ from the Model Validation model fitted only on the earlier training split.
                  </p>
                </>
              )}

              {/* Expandable Assumptions & Limitations */}
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowTechNotes((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:underline"
                >
                  <Info className="h-3.5 w-3.5" />
                  Model Assumptions &amp; Limitations
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showTechNotes ? 'rotate-180' : ''}`}
                  />
                </button>
                {showTechNotes && (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
                    {(predictive?.assumptions_and_limitations || []).map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Area-Level Forecast Matrix */}
            <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Service Area Forecast Matrix
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Area forecasts are suppressed unless that individual area meets minimum observation criteria.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Service Area</th>
                      <th className="px-4 py-3 text-center">Historical</th>
                      <th className="px-4 py-3 text-center">Open</th>
                      <th className="px-4 py-3 text-center">Predicted ({horizonDays}d)</th>
                      <th className="px-4 py-3">Trend / Status</th>
                      <th className="px-4 py-3">Monitoring Focus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(predictive?.area_forecasts || []).map((af, idx) => (
                      <tr key={`${af.area_id ?? 'na'}-${idx}`}>
                        <td className="px-4 py-3 font-bold text-slate-900">{af.area_name}</td>
                        <td className="px-4 py-3 text-center font-mono">
                          {af.historical_count} ({af.historical_share_pct}%)
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-amber-700 font-bold">
                          {af.open_count}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-slate-900">
                          {af.status === 'SUFFICIENT' && af.predicted_horizon_reports != null
                            ? af.predicted_horizon_reports
                            : 'Suppressed'}
                        </td>
                        <td className="px-4 py-3">
                          {af.status === 'SUFFICIENT' ? (
                            <span className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              {af.trend_direction} (slope {af.slope_per_period})
                            </span>
                          ) : (
                            <span
                              title={af.sufficiency_note}
                              className="inline-block rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                            >
                              Insufficient Area Data
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-600 max-w-sm">
                          {af.recommended_monitoring_focus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MODEL VALIDATION ==================== */}
        {data && activeTab === 'validation' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Out-of-Sample Model Validation &amp; Time-Series Cross-Validation
                  </h2>
                  <p className="text-xs text-slate-500">{validation?.evaluation_method}</p>
                </div>
                {validation?.is_synthetic_demo_data && (
                  <span className="rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-[10px] font-extrabold text-amber-900">
                    Demonstration Evaluation Only (Synthetic Records)
                  </span>
                )}
              </div>

              {validation?.status !== 'SUFFICIENT' ? (
                <InsufficientDataCard
                  title="Model Evaluation Suppressed — Insufficient Time-Series Coverage"
                  message={
                    validation?.sufficiency_message ||
                    'Not enough historical observations for chronological holdout & walk-forward cross-validation.'
                  }
                  details={[
                    'Chronological holdout and expanding-window CV require separate past training and future out-of-sample test windows.',
                    'MAE, MSE, RMSE, and R-squared are withheld to avoid reporting fabricated or misleading in-sample fit.',
                  ]}
                />
              ) : (
                <>
                  {/* Split Metadata + Overfitting Assessment */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Out-of-Sample MAE</span>
                      <p className="text-2xl font-black text-slate-900 mt-0.5">
                        {validation.out_of_sample_metrics?.mae.toFixed(3)}
                      </p>
                      <p className="text-[10px] text-slate-500">reports/period error</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Out-of-Sample MSE</span>
                      <p className="text-2xl font-black text-slate-900 mt-0.5">
                        {validation.out_of_sample_metrics?.mse.toFixed(3)}
                      </p>
                      <p className="text-[10px] text-slate-500">squared count error</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Out-of-Sample RMSE</span>
                      <p className="text-2xl font-black text-sky-800 mt-0.5">
                        {validation.out_of_sample_metrics?.rmse.toFixed(3)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Train RMSE: {validation.in_sample_metrics?.rmse.toFixed(3)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Out-of-Sample R²</span>
                      <p className="text-2xl font-black text-slate-900 mt-0.5">
                        {validation.out_of_sample_metrics?.r2 != null
                          ? validation.out_of_sample_metrics.r2.toFixed(3)
                          : 'N/A'}
                      </p>
                      <p className="text-[10px] text-slate-500">Explained variance (not % accuracy)</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-emerald-800">Generalization Status</span>
                      <p className="text-xs font-extrabold text-emerald-950 mt-1">
                        {diagnosisLabel(validation.overfitting_assessment?.diagnosis)}
                      </p>
                      <p className="text-[10px] text-emerald-900/80 mt-0.5">
                        Train {validation.train_size} / Test {validation.test_size}
                      </p>
                    </div>
                  </div>

                  {validation.overfitting_assessment && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-700">
                      <strong>Model Generalization &amp; Fit Review:</strong>{' '}
                      {validation.overfitting_assessment.summary}
                      <span className="block text-[11px] text-slate-500 mt-1">
                        Training Period: {validation.train_period} &bull; Testing Period: {validation.test_period} &bull; Pre-Holdout CV Mean RMSE:{' '}
                        {validation.cv_mean_rmse ?? 'N/A'} (MA Baseline CV RMSE: {validation.cv_baseline_mean_rmse ?? 'N/A'})
                        {validation.best_holdout_model ? ` • Lowest Holdout RMSE: ${validation.best_holdout_model}` : ''}
                      </span>
                    </div>
                  )}

                  <ActualVsPredictedValidationChart points={validation.actual_vs_predicted} />
                  <ResidualsBarChart points={validation.actual_vs_predicted} />
                  <CvFoldComparisonChart
                    folds={validation.cv_folds}
                    baselines={validation.baseline_comparisons}
                    rollingOrigins={validation.rolling_origin_comparisons}
                    olsTestRmse={validation.out_of_sample_metrics?.rmse}
                    bestHoldoutModel={validation.best_holdout_model}
                  />

                  {/* Expandable Regression Diagnostics & Residuals vs Fitted */}
                  <div className="border-t border-slate-100 pt-3 space-y-3">
                    <button
                      type="button"
                      onClick={() => setShowDiagnostics((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:underline"
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      Regression Diagnostics &amp; Residuals vs. Fitted Values
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${showDiagnostics ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {showDiagnostics && (
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                        <ResidualsVsFittedChart points={validation.actual_vs_predicted} />
                        {validation.regression_diagnostics && (
                          <div className="space-y-2 text-xs">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                              <div className="rounded-lg bg-white p-2 border border-slate-200">
                                <span className="text-[10px] text-slate-500 block">Residual Mean / SD</span>
                                <span className="font-mono font-bold text-slate-800">
                                  {validation.regression_diagnostics.residual_mean.toFixed(3)} / {validation.regression_diagnostics.residual_std.toFixed(2)}
                                </span>
                              </div>
                              <div className="rounded-lg bg-white p-2 border border-slate-200">
                                <span className="text-[10px] text-slate-500 block">Lag-1 Autocorrelation</span>
                                <span className="font-mono font-bold text-slate-800">
                                  {validation.regression_diagnostics.lag1_autocorrelation ?? 'N/A'}
                                </span>
                              </div>
                              <div className="rounded-lg bg-white p-2 border border-slate-200">
                                <span className="text-[10px] text-slate-500 block">Late/Early Var Ratio</span>
                                <span className="font-mono font-bold text-slate-800">
                                  {validation.regression_diagnostics.variance_ratio_late_vs_early != null
                                    ? `${validation.regression_diagnostics.variance_ratio_late_vs_early}x`
                                    : 'N/A'}
                                </span>
                              </div>
                              <div className="rounded-lg bg-white p-2 border border-slate-200">
                                <span className="text-[10px] text-slate-500 block">Outliers (&gt;2 SE)</span>
                                <span className="font-mono font-bold text-slate-800">
                                  {validation.regression_diagnostics.outlier_count}
                                </span>
                              </div>
                            </div>
                            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
                              {validation.regression_diagnostics.assumption_notes.map((note, idx) => (
                                <li key={idx}>{note}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Data Leakage & Conceptual Checks */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                <div className="rounded-xl bg-emerald-50/50 border border-emerald-200/70 p-4 space-y-1.5">
                  <h3 className="font-bold text-emerald-950 uppercase tracking-wider text-[11px]">
                    Data Validation &amp; Leakage Prevention
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-700">
                    {(validation?.leakage_prevention_notes || []).map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                  <h3 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Conceptual Review &amp; Model Limitations
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
                    {(validation?.model_limitations || []).map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== PRESCRIPTIVE ANALYTICS ==================== */}
        {data && activeTab === 'prescriptive' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-950">
              <strong>Advisory Authority Notice:</strong> {prescriptive?.authority_notice}
            </div>

            {/* Transparent Rule-Based Recommendation Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(prescriptive?.recommendations || []).map((rec) => (
                <div
                  key={rec.action_id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        {rec.action_id} &bull; {rec.target_area_name}
                      </span>
                      <h3 className="text-sm font-extrabold text-slate-900 mt-1.5">{rec.title}</h3>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border flex-shrink-0 ${
                        PRIORITY_BADGES[rec.priority_level] || ''
                      }`}
                    >
                      {rec.priority_level} ({rec.priority_score})
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">
                    <strong>Concern:</strong> {rec.identified_concern}
                  </p>
                  <p className="text-xs text-slate-600">
                    <strong>Evidence:</strong> {rec.supporting_evidence}
                  </p>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3 text-xs text-emerald-950">
                    <strong className="block text-[10px] uppercase tracking-wider text-emerald-800 mb-0.5">
                      Recommended Administrative Action
                    </strong>
                    {rec.recommended_action}
                  </div>
                  <details className="border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                    <summary className="cursor-pointer font-semibold text-slate-700 hover:text-emerald-800">
                      Rule Formula, Assumptions &amp; Limitations
                    </summary>
                    <div className="mt-2 space-y-1">
                      <p>
                        <strong>Rule / Formula:</strong>{' '}
                        <span className="font-mono">{rec.rule_or_calculation}</span>
                      </p>
                      <p>
                        <strong>Assumptions &amp; Limitations:</strong> {rec.assumptions_and_limitations}
                      </p>
                    </div>
                  </details>
                </div>
              ))}
            </div>

            {/* Interactive What-If Queueing Simulator */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Interactive What-If Queueing &amp; Backlog Clearance Simulator
                  </h2>
                  <p className="text-xs text-slate-500">
                    Evaluate how resolution capacity and complaint influx scenarios affect open backlog clearance.
                  </p>
                </div>
                <span className="font-mono text-[10px] rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                  Source:{' '}
                  {scenarioResult?.forecast_source === 'OLS_REGRESSION'
                    ? 'OLS Regression Forecast'
                    : 'Historical Average Fallback'}
                </span>
              </div>

              <form onSubmit={handleRunScenario} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label
                    htmlFor="sim-capacity"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Assumed Daily Resolution Capacity ({scenarioInput.assumed_daily_resolution_capacity}/day)
                  </label>
                  <input
                    id="sim-capacity"
                    type="number"
                    min={0.5}
                    max={100}
                    step={0.5}
                    value={scenarioInput.assumed_daily_resolution_capacity}
                    onChange={(e) =>
                      editScenario((p) => ({
                        ...p,
                        assumed_daily_resolution_capacity: Number(e.target.value) || 0.5,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                  <span className="mt-1 block text-[10px] text-slate-500">
                    Historical avg resolved: {scenarioResult?.actual_historical_daily_resolution ?? '--'}/day
                  </span>
                </div>

                <div>
                  <label htmlFor="sim-manual-influx" className="block text-xs font-bold text-slate-700 mb-1">
                    Manual Daily Influx Override (Optional)
                  </label>
                  <input
                    id="sim-manual-influx"
                    type="number"
                    min={0}
                    max={500}
                    step={0.5}
                    placeholder={
                      scenarioResult
                        ? `Auto (${scenarioResult.baseline_projected_daily_influx}/d)`
                        : 'Auto forecast'
                    }
                    value={scenarioInput.manual_daily_influx ?? ''}
                    onChange={(e) =>
                      editScenario((p) => ({
                        ...p,
                        manual_daily_influx: e.target.value === '' ? null : Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                  <span className="mt-1 block text-[10px] text-slate-500">
                    Leave blank to use {scenarioResult?.forecast_source === 'OLS_REGRESSION' ? 'OLS forecast' : 'historical avg'}
                  </span>
                </div>

                <div>
                  <label htmlFor="sim-influx" className="block text-xs font-bold text-slate-700 mb-1">
                    Scenario Influx Adjustment ({scenarioInput.influx_adjustment_pct >= 0 ? '+' : ''}
                    {scenarioInput.influx_adjustment_pct}%)
                  </label>
                  <input
                    id="sim-influx"
                    type="range"
                    min={-50}
                    max={100}
                    step={5}
                    value={scenarioInput.influx_adjustment_pct}
                    onChange={(e) =>
                      editScenario((p) => ({
                        ...p,
                        influx_adjustment_pct: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-700"
                  />
                  <span className="mt-1 block text-[10px] text-slate-500">
                    Hypothetical estimate only
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={scenarioBusy}
                  className="rounded-xl bg-[#0b5d3f] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#084c33] disabled:opacity-50"
                >
                  {scenarioBusy ? 'Simulating...' : 'Run Scenario'}
                </button>
              </form>

              {scenarioError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {scenarioError}
                </div>
              )}

              {scenarioResult && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500 block">
                        Actual Open Backlog
                      </span>
                      <span className="text-2xl font-black text-slate-900">
                        {scenarioResult.actual_open_backlog}
                      </span>
                      <span className="block text-[10px] text-slate-500">Measured DB count</span>
                    </div>

                    <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-sky-900 block">
                        Scenario Daily Influx
                      </span>
                      <span className="text-2xl font-black text-slate-900">
                        {scenarioResult.scenario_daily_influx}/d
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        Baseline: {scenarioResult.baseline_projected_daily_influx}/d
                      </span>
                    </div>

                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-emerald-900 block">
                        Simulated 7d / 14d Backlog
                      </span>
                      <span className="text-2xl font-black text-slate-900">
                        {scenarioResult.projected_backlog_after_7_days} /{' '}
                        {scenarioResult.projected_backlog_after_14_days}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        Net change: {scenarioResult.net_daily_backlog_change >= 0 ? '+' : ''}
                        {scenarioResult.net_daily_backlog_change}/day
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500 block">
                        Estimated Clearance
                      </span>
                      <span className="text-2xl font-black text-emerald-800">
                        {scenarioResult.estimated_days_to_clear_backlog != null
                          ? `${scenarioResult.estimated_days_to_clear_backlog}d`
                          : scenarioResult.backlog_trajectory_status}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        Status: {scenarioResult.backlog_trajectory_status}
                      </span>
                    </div>
                  </div>
                  <BacklogSimulationChart
                    openBacklog={scenarioResult.actual_open_backlog}
                    scenarioInflux={scenarioResult.scenario_daily_influx}
                    scenarioCapacity={scenarioResult.assumed_daily_resolution_capacity}
                    baselineInflux={scenarioResult.baseline_projected_daily_influx}
                    historicalCapacity={scenarioResult.actual_historical_daily_resolution}
                  />
                  <p className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-[11px] font-mono text-slate-700">
                    {scenarioResult.formula_explanation}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {scenarioResult.advisory_note}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Admin AI Summary & Print Memo */}
        {isAdmin && (
          <NarrativeBriefingPanel
            narrative={narrative}
            narrativeLoading={narrativeLoading}
            narrativeError={narrativeError}
            copied={copied}
            prescriptive={prescriptive}
            onGenerate={handleGenerateNarrative}
            onPrint={() => window.print()}
            onCopy={handleCopyText}
          />
        )}

        <footer className="rounded-xl border border-slate-200/70 bg-slate-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-slate-500 gap-1">
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            Generated at {data?.generated_at ? new Date(data.generated_at).toLocaleString() : '--'}
          </span>
          <span>RA 10173 Aligned Privacy Guardrail &bull; Aggregated Metrics Only</span>
        </footer>
      </div>

      <PrintableAnalyticsReport
        data={data}
        narrative={narrative}
        scenarioResult={scenarioResult}
        selectedAreaLabel={selectedAreaLabel}
      />
    </ProtectedRoute>
  );
}

export default function AdminAnalyticsPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton
          mode="content"
          label="Loading Business Analytics intelligence..."
        />
      }
    >
      <AdminAnalyticsContent />
    </Suspense>
  );
}
