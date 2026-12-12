'use client';

import React from 'react';
import {
  AnalyticsOverviewResponse,
  NarrativeSummaryResponse,
  WhatIfScenarioResult,
} from '@/types/analytics';

function formatTitleLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatNum(value: number | null | undefined, digits = 2, suffix = ''): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'N/A';
  return `${value.toFixed(digits)}${suffix}`;
}

function describeTrend(direction: string): string {
  switch (direction) {
    case 'UPWARD':
      return 'Increasing (more reports expected)';
    case 'DOWNWARD':
      return 'Decreasing (fewer reports expected)';
    case 'STABLE':
      return 'Steady (similar to recent days)';
    default:
      return 'Not enough data yet';
  }
}

function describeSeverity(level: string): string {
  switch (level) {
    case 'CRITICAL':
      return 'High Attention Needed';
    case 'ELEVATED':
      return 'Watch Closely';
    default:
      return 'Normal';
  }
}

function describeAgingBucket(bucket: string): string {
  switch (bucket) {
    case '0-2 days':
      return '0-2 days (Recent)';
    case '3-7 days':
      return '3-7 days (Within 1 week)';
    case '8-14 days':
      return '8-14 days (1-2 weeks old)';
    case '15+ days':
      return '15+ days (Long overdue)';
    default:
      return bucket;
  }
}

function describeFitDiagnosis(diagnosis?: string | null): { label: string; plain: string } {
  switch (diagnosis) {
    case 'BALANCED_FIT':
      return {
        label: 'Reliable Trend Match',
        plain: 'Past estimates stayed close to what actually happened in later weeks.',
      };
    case 'LIMITED_GENERALIZATION':
    case 'POTENTIAL_OVERFITTING':
      return {
        label: 'Limited Generalization (Use With Caution)',
        plain: 'Recent volume shifts and spikes reduced out-of-sample accuracy; use forecasts only as a rough directional guide.',
      };
    case 'HIGH_ERROR_UNDERFITTING':
      return {
        label: 'Rough Estimate Only',
        plain: 'Daily report numbers vary widely, so a straight-line trend only gives a broad guide.',
      };
    default:
      return {
        label: 'Not Enough History',
        plain: 'More weeks of reports are needed before accuracy can be checked.',
      };
  }
}

function describeTrajectoryStatus(status: string): string {
  switch (status) {
    case 'CLEARING':
      return 'Backlog Shrinking';
    case 'GROWING':
      return 'Backlog Growing (Needs More Capacity)';
    case 'STALLED':
      return 'Holding Steady (No Net Reduction)';
    case 'ALREADY_CLEAR':
      return 'Clear (No Pending Backlog)';
    default:
      return status;
  }
}

export function PrintableAnalyticsReport({
  data,
  narrative,
  scenarioResult,
  selectedAreaLabel,
}: {
  data: AnalyticsOverviewResponse | null;
  narrative: NarrativeSummaryResponse | null;
  scenarioResult: WhatIfScenarioResult | null;
  selectedAreaLabel?: string;
}) {
  if (!data && !narrative) return null;

  const profile = data?.dataset_profile;
  const descriptive = data?.descriptive;
  const predictive = data?.predictive;
  const validation = data?.model_validation;
  const prescriptive = data?.prescriptive || narrative?.prescriptive;
  const activeScenario = scenarioResult || prescriptive?.default_scenario || null;
  const engagement = data?.community_engagement;

  const generatedTimestamp = narrative?.generated_at || data?.generated_at;
  const dateRangeLabel = data?.filters.days
    ? `Last ${data.filters.days} Days`
    : data?.filters.start_date || data?.filters.end_date
    ? `${data.filters.start_date || 'Start'} to ${data.filters.end_date || 'Today'}`
    : 'All Available History';

  const datasetModeLabel =
    profile?.dataset_mode === 'production'
      ? 'Live Operations Only'
      : profile?.dataset_mode === 'demo'
      ? 'Sample Demo Data Only'
      : 'All Records (Live + Sample Demo)';

  const totalReports = data?.total_reports ?? narrative?.metrics_snapshot.total_reports ?? 0;
  const openReports = data?.open_reports ?? narrative?.metrics_snapshot.open_reports ?? 0;
  const resolvedReports = data?.resolved_reports ?? narrative?.metrics_snapshot.resolved_reports ?? 0;
  const resolutionRate =
    data?.resolution_rate_pct ?? narrative?.metrics_snapshot.resolution_rate_pct ?? null;
  const avgTurnaround =
    data?.resolution_performance.avg_resolution_days ??
    narrative?.metrics_snapshot.avg_resolution_days ??
    null;
  const medianTurnaround = data?.resolution_performance.median_resolution_days ?? null;
  const primaryHotspot =
    descriptive?.area_hotspots[0]?.area_name ||
    narrative?.metrics_snapshot.primary_hotspot ||
    'N/A';
  const topCategory = descriptive?.category_distribution[0]
    ? `${formatTitleLabel(descriptive.category_distribution[0].category)} (${descriptive.category_distribution[0].percentage}%)`
    : narrative?.metrics_snapshot.dominant_category || 'None Recorded';

  const fitInfo = describeFitDiagnosis(validation?.overfitting_assessment?.diagnosis);

  return (
    <div
      id="printable-memo"
      className="hidden print:block font-serif text-slate-900 bg-white w-full max-w-none text-[11px] leading-relaxed"
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @page { size: auto; margin: 12mm; }
            @media print {
              html, body {
                background: #ffffff !important;
                color: #0f172a !important;
                height: auto !important;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .print-avoid-break { break-inside: avoid; page-break-inside: avoid; }
              table { break-inside: auto; border-collapse: collapse; }
              tr { break-inside: avoid; page-break-inside: avoid; }
              thead { display: table-header-group; }
            }
          `,
        }}
      />

      {/* Official Header */}
      <header className="border-b-2 border-slate-900 pb-3 mb-4 text-center">
        <p className="text-[10px] uppercase tracking-widest text-slate-600">
          Republic of the Philippines &bull; Province of Batangas
        </p>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-900">
          City of Lipa &bull; Barangay Sabang Solid Waste Management
        </p>
        <h1 className="text-sm font-black uppercase tracking-wide mt-2 border-y border-slate-800 py-1.5">
          {narrative?.title || 'Barangay Sabang Waste Operations & Decision Summary Report'}
        </h1>
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-slate-700">
          <span>
            Prepared on:{' '}
            {generatedTimestamp ? new Date(generatedTimestamp).toLocaleString() : new Date().toLocaleString()}
          </span>
          <span>Privacy Check: No Resident Names or Personal Info Included (RA 10173)</span>
        </div>
      </header>

      {/* Plain-English At-a-Glance Takeaway + Scope */}
      {data && (
        <section className="mb-4 space-y-2 print-avoid-break">
          <div className="border border-slate-800 bg-slate-50 p-3 text-[11px]">
            <p className="font-bold uppercase tracking-wider text-[10px] text-slate-800 mb-1">
              What This Report Tells You (Plain Summary)
            </p>
            <p>
              Out of <strong>{totalReports} total waste report(s)</strong> in this selection,{' '}
              <strong>{resolvedReports}</strong> have been completed (
              <strong>{resolutionRate != null ? `${resolutionRate}%` : 'N/A'}</strong>) and{' '}
              <strong>{openReports}</strong> are still waiting for action. On average, resolved cases
              take{' '}
              <strong>
                {avgTurnaround != null ? `${avgTurnaround.toFixed(1)} day(s)` : 'N/A'}
              </strong>{' '}
              to close. Most reports come from <strong>{primaryHotspot}</strong>, and the top
              reported issue is <strong>{topCategory}</strong>.
            </p>
          </div>

          <div className="border border-slate-300 p-2.5">
            <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-[10px]">
              <div>
                <strong>Time Period:</strong> {dateRangeLabel}
              </div>
              <div>
                <strong>Area Covered:</strong> {selectedAreaLabel || 'All Service Areas'}
              </div>
              <div>
                <strong>Records Included:</strong> {datasetModeLabel}
              </div>
              <div>
                <strong>Issue Filter:</strong>{' '}
                {data.filters.category ? formatTitleLabel(data.filters.category) : 'All Issue Types'}
              </div>
              <div>
                <strong>Status Filter:</strong>{' '}
                {data.filters.status ? formatTitleLabel(data.filters.status) : 'All Statuses'}
              </div>
              <div>
                <strong>View &amp; Outlook:</strong> {formatTitleLabel(data.filters.granularity)} &bull;{' '}
                Next {data.filters.horizon_days} Days
              </div>
              {profile && (
                <>
                  <div className="col-span-2">
                    <strong>Dates with Reports:</strong> {profile.data_start_date ?? 'N/A'} to{' '}
                    {profile.data_end_date ?? 'N/A'} ({profile.active_observation_days} active day(s))
                  </div>
                  <div>
                    <strong>Map Pin Attached:</strong>{' '}
                    {descriptive?.geographic_summary
                      ? `${descriptive.geographic_summary.geocoded_reports_count} of ${descriptive.geographic_summary.total_reports} (${descriptive.geographic_summary.coverage_pct}%)`
                      : 'N/A'}
                  </div>
                </>
              )}
            </div>
            {profile?.scope_notice && (
              <p className="mt-1.5 border-t border-slate-200 pt-1 text-[10px] font-semibold text-slate-800">
                Data Note: {profile.scope_notice}
                {profile.source_rows != null && (
                  <span className="block">
                    {profile.total_reports_in_scope} of {profile.source_rows} records included.
                    Exclusions · {profile.excluded_duplicates} duplicates · {profile.excluded_invalid} incomplete or invalid · {profile.excluded_lifecycle} other archived or withdrawn.
                  </span>
                )}
              </p>
            )}
          </div>
        </section>
      )}

      {/* I. Quick Overview (At-a-Glance Numbers) */}
      <section className="mb-4 print-avoid-break">
        <h2 className="text-xs font-bold uppercase tracking-wider border-b border-slate-400 pb-1 mb-2">
          I. Quick Overview (At-a-Glance Numbers)
        </h2>
        <table className="w-full text-[10px] border border-slate-800">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-800 text-left">
              <th className="p-1.5 border-r border-slate-300">Total Reports</th>
              <th className="p-1.5 border-r border-slate-300">Still Open</th>
              <th className="p-1.5 border-r border-slate-300">Completed (Resolved)</th>
              <th className="p-1.5 border-r border-slate-300">Closed / Not Valid</th>
              <th className="p-1.5 border-r border-slate-300">Completion Rate</th>
              <th className="p-1.5 border-r border-slate-300">Avg / Typical Time to Resolve</th>
              <th className="p-1.5 border-r border-slate-300">Top Reported Area</th>
              <th className="p-1.5">Resident Eco-Activity</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-1.5 border-r border-slate-300 font-mono font-bold text-center">
                {totalReports}
              </td>
              <td className="p-1.5 border-r border-slate-300 font-mono text-center">
                {openReports}
              </td>
              <td className="p-1.5 border-r border-slate-300 font-mono text-center">
                {resolvedReports}
              </td>
              <td className="p-1.5 border-r border-slate-300 font-mono text-center">
                {descriptive?.rejected_reports ?? 0}
              </td>
              <td className="p-1.5 border-r border-slate-300 font-mono font-bold text-center">
                {resolutionRate != null ? `${resolutionRate}%` : 'N/A'}
              </td>
              <td className="p-1.5 border-r border-slate-300 font-mono text-center">
                {avgTurnaround != null ? `${avgTurnaround.toFixed(1)}d` : 'N/A'} /{' '}
                {medianTurnaround != null ? `${medianTurnaround.toFixed(1)}d` : 'N/A'}
              </td>
              <td className="p-1.5 border-r border-slate-300 font-semibold text-center">
                {primaryHotspot}
              </td>
              <td className="p-1.5 font-mono text-center">
                {engagement?.total_claims_awarded ?? narrative?.metrics_snapshot.total_claims_awarded ?? 0}{' '}
                claims /{' '}
                {engagement?.total_points_distributed ??
                  narrative?.metrics_snapshot.total_points_distributed ??
                  0}{' '}
                pts
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* II. Written Summary & Council Highlights (when synthesized) */}
      {narrative && (
        <section className="mb-4 space-y-2.5 print-avoid-break">
          <div className="flex items-baseline justify-between border-b border-slate-400 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider">
              II. Written Executive Summary
            </h2>
            <span className="text-[9px] text-slate-600">
              Source: Automated Briefing ({narrative.model_used})
            </span>
          </div>
          <div className="space-y-1.5 text-[11px] leading-relaxed">
            {narrative.executive_summary.split('\n\n').map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <h3 className="text-[10px] font-bold uppercase tracking-wider mb-1">
                Key Takeaways
              </h3>
              <ul className="list-disc pl-4 space-y-0.5 text-[10px]">
                {narrative.key_findings.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-[10px] font-bold uppercase tracking-wider mb-1">
                Suggested Next Steps
              </h3>
              <ul className="list-disc pl-4 space-y-0.5 text-[10px]">
                {narrative.recommended_actions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* III. Breakdown of Waste Reports & Community Activity */}
      {descriptive && (
        <section className="mb-4 space-y-3">
          <div className="border-b border-slate-400 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider">
              III. Breakdown of Waste Reports &amp; Community Activity
            </h2>
            <p className="text-[9px] text-slate-600">
              Shows report progress, the most common waste issues, which puroks need attention, and how long open items have been waiting.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 print-avoid-break">
            <div>
              <h3 className="text-[10px] font-bold uppercase mb-1">Progress by Status</h3>
              <table className="w-full text-[10px] border border-slate-400">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-400">
                    <th className="p-1 text-left border-r border-slate-300">Current Stage</th>
                    <th className="p-1 text-right border-r border-slate-300">Reports</th>
                    <th className="p-1 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {descriptive.status_distribution.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-1.5 text-center text-slate-500">
                        No status records in this period.
                      </td>
                    </tr>
                  ) : (
                    descriptive.status_distribution.map((s) => (
                      <tr key={s.status} className="border-t border-slate-200">
                        <td className="p-1 border-r border-slate-300">
                          {formatTitleLabel(s.status)}
                        </td>
                        <td className="p-1 text-right font-mono border-r border-slate-300">
                          {s.count}
                        </td>
                        <td className="p-1 text-right font-mono">
                          {s.percentage != null ? `${s.percentage}%` : '0%'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-[10px] font-bold uppercase mb-1">Most Common Issues Reported</h3>
              <table className="w-full text-[10px] border border-slate-400">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-400">
                    <th className="p-1 text-left border-r border-slate-300">Waste Issue</th>
                    <th className="p-1 text-right border-r border-slate-300">Reports</th>
                    <th className="p-1 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {descriptive.category_distribution.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-1.5 text-center text-slate-500">
                        No issue records in this period.
                      </td>
                    </tr>
                  ) : (
                    descriptive.category_distribution.map((c) => (
                      <tr key={c.category} className="border-t border-slate-200">
                        <td className="p-1 border-r border-slate-300">
                          {formatTitleLabel(c.category)}
                        </td>
                        <td className="p-1 text-right font-mono border-r border-slate-300">
                          {c.count}
                        </td>
                        <td className="p-1 text-right font-mono">{c.percentage}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="print-avoid-break">
            <h3 className="text-[10px] font-bold uppercase mb-1">
              Reports by Purok / Service Area
            </h3>
            <table className="w-full text-[10px] border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400">
                  <th className="p-1 text-left border-r border-slate-300">Purok / Area</th>
                  <th className="p-1 text-right border-r border-slate-300">Total</th>
                  <th className="p-1 text-right border-r border-slate-300">Still Open</th>
                  <th className="p-1 text-right border-r border-slate-300">Resolved</th>
                  <th className="p-1 text-right border-r border-slate-300">Share of Total</th>
                  <th className="p-1 text-center">Attention Level</th>
                </tr>
              </thead>
              <tbody>
                {descriptive.area_hotspots.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-1.5 text-center text-slate-500">
                      No area reports recorded in this period.
                    </td>
                  </tr>
                ) : (
                  descriptive.area_hotspots.map((a, idx) => (
                    <tr key={`${a.area_id ?? 'na'}-${idx}`} className="border-t border-slate-200">
                      <td className="p-1 border-r border-slate-300 font-semibold">
                        {a.area_name}
                      </td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {a.report_count}
                      </td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {a.open_count}
                      </td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {a.resolved_count}
                      </td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {a.percentage}%
                      </td>
                      <td className="p-1 text-center font-bold">
                        {describeSeverity(a.severity_level)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-3 print-avoid-break">
            <div>
              <h3 className="text-[10px] font-bold uppercase mb-1">
                How Long Open Reports Have Waited
              </h3>
              <table className="w-full text-[10px] border border-slate-400">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-400">
                    <th className="p-1 text-left border-r border-slate-300">Waiting Time</th>
                    <th className="p-1 text-right border-r border-slate-300">Open Reports</th>
                    <th className="p-1 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {descriptive.backlog_aging.map((b) => (
                    <tr key={b.bucket} className="border-t border-slate-200">
                      <td className="p-1 border-r border-slate-300">
                        {describeAgingBucket(b.bucket)}
                      </td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {b.count}
                      </td>
                      <td className="p-1 text-right font-mono">{b.percentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-[10px] font-bold uppercase mb-1">
                Most Frequently Reported Spots (Top 5)
              </h3>
              <table className="w-full text-[10px] border border-slate-400">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-400">
                    <th className="p-1 text-left border-r border-slate-300">Spot / Landmark</th>
                    <th className="p-1 text-left border-r border-slate-300">Area</th>
                    <th className="p-1 text-right">Reports</th>
                  </tr>
                </thead>
                <tbody>
                  {descriptive.top_locations.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-1.5 text-center text-slate-500">
                        No street or landmark details recorded.
                      </td>
                    </tr>
                  ) : (
                    descriptive.top_locations.slice(0, 5).map((loc, idx) => (
                      <tr key={idx} className="border-t border-slate-200">
                        <td className="p-1 border-r border-slate-300">{loc.location_text}</td>
                        <td className="p-1 border-r border-slate-300">{loc.area_name}</td>
                        <td className="p-1 text-right font-mono">
                          {loc.count} ({loc.percentage}%)
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {engagement && (
            <div className="border border-slate-300 p-2 text-[10px] print-avoid-break">
              <strong>Community Clean-Up &amp; Rewards Activity:</strong> Residents submitted{' '}
              {engagement.total_claims_submitted} participation claim(s) ({engagement.total_claims_awarded}{' '}
              approved, {engagement.total_claims_rejected} declined, {engagement.total_claims_pending}{' '}
              waiting for review; approval rate among reviewed claims:{' '}
              {engagement.claim_approval_rate_pct != null
                ? `${engagement.claim_approval_rate_pct}%`
                : 'N/A'}
              ). A net total of <strong>{engagement.total_points_distributed} SAB-Points</strong> was
              issued across {engagement.active_initiatives_count} active community initiative(s).
            </div>
          )}
        </section>
      )}

      {/* IV. Upcoming Report Outlook (Forecast) */}
      {predictive && (
        <section className="mb-4 space-y-2.5">
          <div className="border-b border-slate-400 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider">
              IV. Upcoming Report Outlook (Next {predictive.forecast_horizon_days} Days)
            </h2>
            <p className="text-[9px] text-slate-600">
              Estimates how many resident waste reports to expect soon based on recent reporting patterns (this counts reports, not garbage weight).
            </p>
          </div>
          {predictive.status !== 'SUFFICIENT' ? (
            <div className="border border-slate-300 bg-slate-50 p-2.5 text-[10px] print-avoid-break">
              <strong>Outlook Not Ready Yet:</strong> There is not enough past report history to
              reliably estimate future volume. ({predictive.sufficiency_message})
            </div>
          ) : (
            <>
              <div className="border border-slate-300 bg-slate-50 p-2.5 text-[10px] space-y-1 print-avoid-break">
                <p>
                  <strong>Plain Forecast Summary:</strong> Based on{' '}
                  {predictive.dataset_size_periods} {predictive.granularity} period(s) from{' '}
                  {predictive.training_period_start} to {predictive.training_period_end}, we expect
                  about <strong>{predictive.projected_horizon_reports} report(s)</strong> over the
                  next {predictive.forecast_horizon_days} days (compared to{' '}
                  <strong>{predictive.recent_equivalent_reports ?? 'N/A'}</strong> in the previous{' '}
                  {predictive.forecast_horizon_days} days; recent average baseline:{' '}
                  {predictive.baseline_moving_avg_horizon ?? 'N/A'}).
                </p>
                <p>
                  <strong>Overall Direction:</strong> {describeTrend(predictive.trend_direction)}
                  {predictive.projected_change_pct != null
                    ? ` (${predictive.projected_change_pct >= 0 ? '+' : ''}${predictive.projected_change_pct}% vs prior period)`
                    : ''}
                </p>
              </div>

              {predictive.forecast_series.length > 0 && (
                <div className="print-avoid-break">
                  <h3 className="text-[10px] font-bold uppercase mb-1">
                    Estimated Reports by Upcoming Period
                  </h3>
                  <table className="w-full text-[10px] border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-400">
                        <th className="p-1 text-left border-r border-slate-300">Date</th>
                        <th className="p-1 text-right border-r border-slate-300">Expected Reports</th>
                        <th className="p-1 text-right border-r border-slate-300">
                          Likely Range (Low - High)
                        </th>
                        <th className="p-1 text-right">Recent Average</th>
                      </tr>
                    </thead>
                    <tbody>
                      {predictive.forecast_series.slice(0, 14).map((fp) => (
                        <tr key={fp.date} className="border-t border-slate-200">
                          <td className="p-1 font-mono border-r border-slate-300">{fp.date}</td>
                          <td className="p-1 text-right font-mono font-bold border-r border-slate-300">
                            {fp.predicted_count.toFixed(1)}
                          </td>
                          <td className="p-1 text-right font-mono border-r border-slate-300">
                            {fp.lower_bound.toFixed(1)} – {fp.upper_bound.toFixed(1)}
                          </td>
                          <td className="p-1 text-right font-mono">
                            {fp.baseline_moving_avg.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {predictive.coefficients?.equation && (
                    <p className="mt-1 text-[9px] text-slate-500 font-mono">
                      Technical note (OLS trend line): {predictive.coefficients.equation}
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {predictive.area_forecasts.length > 0 && (
            <div className="print-avoid-break">
              <h3 className="text-[10px] font-bold uppercase mb-1">
                Outlook by Purok / Service Area
              </h3>
              <table className="w-full text-[10px] border border-slate-400">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-400">
                    <th className="p-1 text-left border-r border-slate-300">Purok / Area</th>
                    <th className="p-1 text-right border-r border-slate-300">Past Reports</th>
                    <th className="p-1 text-right border-r border-slate-300">Still Open</th>
                    <th className="p-1 text-right border-r border-slate-300">
                      Expected ({predictive.forecast_horizon_days}d)
                    </th>
                    <th className="p-1 text-left border-r border-slate-300">Direction</th>
                    <th className="p-1 text-left">Suggested Monitoring Focus</th>
                  </tr>
                </thead>
                <tbody>
                  {predictive.area_forecasts.map((af, idx) => (
                    <tr key={`${af.area_id ?? 'na'}-${idx}`} className="border-t border-slate-200">
                      <td className="p-1 font-semibold border-r border-slate-300">{af.area_name}</td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {af.historical_count} ({af.historical_share_pct}%)
                      </td>
                      <td className="p-1 text-right font-mono border-r border-slate-300">
                        {af.open_count}
                      </td>
                      <td className="p-1 text-right font-mono font-bold border-r border-slate-300">
                        {af.status === 'SUFFICIENT' && af.predicted_horizon_reports != null
                          ? af.predicted_horizon_reports
                          : 'Needs more data'}
                      </td>
                      <td className="p-1 border-r border-slate-300">
                        {af.status === 'SUFFICIENT'
                          ? describeTrend(af.trend_direction)
                          : 'Not enough area history'}
                      </td>
                      <td className="p-1">{af.recommended_monitoring_focus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* V. How Reliable Is This Forecast? (Accuracy Check) */}
      {validation && (
        <section className="mb-4 space-y-2.5 print-avoid-break">
          <div className="border-b border-slate-400 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider">
              V. How Reliable Is This Forecast? (Accuracy Check)
            </h2>
            <p className="text-[9px] text-slate-600">
              We checked how closely the forecast matched past weeks it had not seen yet. Smaller miss numbers mean closer estimates.
            </p>
          </div>
          {validation.status !== 'SUFFICIENT' ? (
            <div className="border border-slate-300 bg-slate-50 p-2.5 text-[10px]">
              <strong>Accuracy Check Skipped:</strong> More multi-week report history is needed
              before we can score past forecast accuracy. ({validation.sufficiency_message})
            </div>
          ) : (
            <>
              <div className="border border-slate-300 bg-slate-50 p-2 text-[10px]">
                <strong>Overall Reliability Verdict: {fitInfo.label}</strong> &mdash; {fitInfo.plain}{' '}
                (Checked on {validation.test_size} recent test periods after learning from{' '}
                {validation.train_size} earlier periods: {validation.train_period} vs{' '}
                {validation.test_period}.)
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <h3 className="text-[10px] font-bold uppercase mb-1">
                    How Close Were the Estimates?
                  </h3>
                  <table className="w-full text-[10px] border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-400">
                        <th className="p-1 text-left border-r border-slate-300">Period Checked</th>
                        <th className="p-1 text-right border-r border-slate-300">
                          Avg Miss (MAE)
                        </th>
                        <th className="p-1 text-right border-r border-slate-300">
                          Typical Error (RMSE)
                        </th>
                        <th className="p-1 text-right">Trend Fit (R&sup2;)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validation.in_sample_metrics && (
                        <tr className="border-t border-slate-200">
                          <td className="p-1 font-semibold border-r border-slate-300">
                            Earlier Training ({validation.in_sample_metrics.sample_size} periods)
                          </td>
                          <td className="p-1 text-right font-mono border-r border-slate-300">
                            &plusmn;{formatNum(validation.in_sample_metrics.mae, 2)}
                          </td>
                          <td className="p-1 text-right font-mono border-r border-slate-300">
                            {formatNum(validation.in_sample_metrics.rmse, 2)}
                          </td>
                          <td className="p-1 text-right font-mono">
                            {formatNum(validation.in_sample_metrics.r2, 2)}
                          </td>
                        </tr>
                      )}
                      {validation.out_of_sample_metrics && (
                        <tr className="border-t border-slate-200">
                          <td className="p-1 font-semibold border-r border-slate-300">
                            Unseen Test ({validation.out_of_sample_metrics.sample_size} periods)
                          </td>
                          <td className="p-1 text-right font-mono border-r border-slate-300">
                            &plusmn;{formatNum(validation.out_of_sample_metrics.mae, 2)}
                          </td>
                          <td className="p-1 text-right font-mono border-r border-slate-300">
                            {formatNum(validation.out_of_sample_metrics.rmse, 2)}
                          </td>
                          <td className="p-1 text-right font-mono">
                            {formatNum(validation.out_of_sample_metrics.r2, 2)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h3 className="text-[10px] font-bold uppercase mb-1">
                    Compared Against Simple Averages
                  </h3>
                  <table className="w-full text-[10px] border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-400">
                        <th className="p-1 text-left border-r border-slate-300">Simple Method</th>
                        <th className="p-1 text-right border-r border-slate-300">Avg Miss</th>
                        <th className="p-1 text-right">Typical Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validation.baseline_comparisons.map((b) => (
                        <tr key={b.model_name} className="border-t border-slate-200">
                          <td className="p-1 border-r border-slate-300">{b.model_name}</td>
                          <td className="p-1 text-right font-mono border-r border-slate-300">
                            &plusmn;{formatNum(b.mae, 2)}
                          </td>
                          <td className="p-1 text-right font-mono">{formatNum(b.rmse, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {validation.cv_mean_rmse != null && (
                    <p className="mt-1 text-[9px] text-slate-700">
                      Pre-holdout multi-round check ({validation.cv_folds.length} rounds): average miss{' '}
                      &plusmn;{formatNum(validation.cv_mean_mae, 2)} reports/period (vs{' '}
                      {formatNum(validation.cv_baseline_mean_mae, 2)} for simple average).
                    </p>
                  )}
                  {validation.rolling_origin_comparisons && validation.rolling_origin_comparisons.length > 0 && (
                    <p className="mt-0.5 text-[9px] text-slate-700">
                      {validation.rolling_origin_comparisons[0].horizon_periods}-period rolling-origin check (lowest RMSE):{' '}
                      <strong>{validation.rolling_origin_comparisons[0].model_name}</strong> (RMSE{' '}
                      {formatNum(validation.rolling_origin_comparisons[0].rmse, 2)}).
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* VI. Recommended Action Plan & Workload Planning */}
      {prescriptive && (
        <section className="mb-4 space-y-2.5">
          <div className="border-b border-slate-400 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider">
              VI. Recommended Action Plan &amp; Workload Planning
            </h2>
            <p className="text-[9px] text-slate-600">
              Practical steps prioritized from current open reports, hotspots, and daily workload capacity.
            </p>
          </div>

          {activeScenario && (
            <div className="border border-slate-300 p-2.5 text-[10px] space-y-1.5 print-avoid-break">
              <div className="font-bold uppercase text-slate-800">
                Backlog Clearance Check ({describeTrajectoryStatus(activeScenario.backlog_trajectory_status)})
              </div>
              <p>
                Right now there are <strong>{activeScenario.actual_open_backlog} open report(s)</strong>,
                with about <strong>{activeScenario.scenario_daily_influx} new report(s)/day</strong>{' '}
                expected. If staff resolve{' '}
                <strong>{activeScenario.assumed_daily_resolution_capacity} report(s)/day</strong>,
                the open backlog changes by{' '}
                <strong>
                  {activeScenario.net_daily_backlog_change >= 0 ? '+' : ''}
                  {activeScenario.net_daily_backlog_change} report(s)/day
                </strong>
                {activeScenario.estimated_days_to_clear_backlog != null
                  ? ` and could be cleared in roughly ${activeScenario.estimated_days_to_clear_backlog} day(s).`
                  : '.'}{' '}
                Projected open reports: <strong>{activeScenario.projected_backlog_after_7_days}</strong>{' '}
                in 7 days and <strong>{activeScenario.projected_backlog_after_14_days}</strong> in 14
                days.
              </p>
              <p className="text-[9px] text-slate-500 font-mono">
                Calculation: {activeScenario.formula_explanation}
              </p>
            </div>
          )}

          {prescriptive.recommendations.length > 0 && (
            <table className="w-full text-[10px] border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400">
                  <th className="p-1 text-left border-r border-slate-300 w-24">Priority</th>
                  <th className="p-1 text-left border-r border-slate-300 w-36">Focus &amp; Area</th>
                  <th className="p-1 text-left border-r border-slate-300">What Was Observed</th>
                  <th className="p-1 text-left">What To Do Next</th>
                </tr>
              </thead>
              <tbody>
                {prescriptive.recommendations.map((rec) => (
                  <tr key={rec.action_id} className="border-t border-slate-200 align-top">
                    <td className="p-1 border-r border-slate-300 font-mono">
                      <strong>{rec.action_id}</strong>
                      <span className="block">
                        {formatTitleLabel(rec.priority_level)} ({rec.priority_score})
                      </span>
                    </td>
                    <td className="p-1 border-r border-slate-300">
                      <strong>{rec.title}</strong>
                      <span className="block text-slate-600">{rec.target_area_name}</span>
                    </td>
                    <td className="p-1 border-r border-slate-300">
                      <span className="block">{rec.identified_concern}</span>
                      <span className="block text-slate-600 mt-0.5">{rec.supporting_evidence}</span>
                    </td>
                    <td className="p-1 font-semibold">{rec.recommended_action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <p className="text-[9px] text-slate-600 italic">{prescriptive.authority_notice}</p>
        </section>
      )}

      {/* Governance Footer */}
      <footer className="mt-5 border-t border-slate-400 pt-2 text-center text-[9px] text-slate-600">
        {narrative?.governance_disclaimer ||
          'Decision-Support Summary • Prepared for Barangay Sabang Solid Waste Management Committee • Contains no resident names or personal data (RA 10173).'}
      </footer>
    </div>
  );
}
