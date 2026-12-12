'use client';

import React, { useState } from 'react';
import {
  AreaHotspotItem,
  BaselineModelComparison,
  CategoryBreakdownItem,
  CrossValidationFoldResult,
  ForecastPoint,
  GeographicSummary,
  HeatmapCell,
  HistoricalFittedPoint,
  RollingOriginModelResult,
  TrendDataPoint,
  ValidationPoint,
} from '@/types/analytics';

function shortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[1]}/${parts[2]}`;
}

function niceMax(val: number, fallback = 5): number {
  if (!Number.isFinite(val) || val <= 0) return fallback;
  if (val <= 5) return Math.ceil(val);
  const mag = Math.pow(10, Math.floor(Math.log10(val)));
  const norm = val / mag;
  const step = norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return Math.ceil(step * mag);
}

/* ------------------------------------------------------------------ */
/* 1. Historical Bar, Line & Cumulative Area Charts                   */
/* ------------------------------------------------------------------ */
export function DualTrendChart({
  data,
  mode = 'line',
  granularity = 'daily',
}: {
  data: TrendDataPoint[];
  mode?: 'bar' | 'line' | 'area';
  granularity?: 'daily' | 'weekly';
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showMaOverlay, setShowMaOverlay] = useState(false);
  const [showValues, setShowValues] = useState(false);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No time-series records in the selected filter window.
      </div>
    );
  }

  const width = 660;
  const height = 240;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 42;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const seriesA = data.map((d) =>
    mode === 'area' ? d.cumulative_submitted : d.submitted_count
  );
  const seriesB = data.map((d) =>
    mode === 'area' ? d.cumulative_resolved : d.resolved_count
  );

  const maWin = granularity === 'weekly' ? 4 : 7;
  const maSeries = seriesA.map((_, idx) => {
    const start = Math.max(0, idx - maWin + 1);
    const slice = seriesA.slice(start, idx + 1);
    return slice.reduce((acc, v) => acc + v, 0) / slice.length;
  });

  const largestCount = Math.max(...seriesA, ...seriesB, 1);
  const tickStep = niceMax(Math.ceil(largestCount / 4));
  const tickCount = Math.ceil(largestCount / tickStep);
  const yMax = tickStep * tickCount;
  const periodWidth = innerW / data.length;
  const barWidth = Math.min(24, periodWidth * 0.35);
  const xAt = (idx: number) =>
    mode === 'bar' || data.length === 1
      ? padL + (idx + 0.5) * periodWidth
      : padL + (idx / (data.length - 1)) * innerW;
  const yAt = (val: number) => padT + innerH - (val / yMax) * innerH;

  const pathA = seriesA
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`)
    .join(' ');
  const pathB = seriesB
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`)
    .join(' ');
  const pathMa = maSeries
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`)
    .join(' ');

  const areaA =
    mode === 'area' && data.length > 0
      ? `${pathA} L ${xAt(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';
  const areaB =
    mode === 'area' && data.length > 0
      ? `${pathB} L ${xAt(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  const yTicks = Array.from({ length: tickCount + 1 }, (_, index) => index * tickStep);
  const dateTickCount = Math.min(6, data.length - 1);
  const dateTicks = new Set(Array.from({ length: dateTickCount + 1 }, (_, index) =>
    Math.round(index * (data.length - 1) / Math.max(1, dateTickCount))
  ));
  const submittedLabel = mode === 'area' ? 'Cumulative Submitted' : 'Submitted Reports';
  const resolvedLabel = mode === 'area' ? 'Cumulative Resolved' : 'Resolved Reports';
  const periodLabel = granularity === 'weekly' ? 'ISO week starting (PHT)' : 'Report date (PHT)';
  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            {submittedLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            {resolvedLabel}
          </span>
          {mode === 'line' && (
            <label className="inline-flex items-center gap-1.5 font-semibold text-amber-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showMaOverlay}
                onChange={(e) => setShowMaOverlay(e.target.checked)}
                className="rounded border-slate-300 accent-amber-600"
              />
              <span>{maWin}-{granularity === 'weekly' ? 'wk' : 'd'} Moving Avg</span>
            </label>
          )}
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          {activePoint
            ? `${activePoint.date}: ${
                mode === 'area'
                  ? `${activePoint.cumulative_submitted} cum. submitted / ${activePoint.cumulative_resolved} cum. resolved`
                  : `${activePoint.submitted_count} submitted / ${activePoint.resolved_count} resolved`
              }`
            : 'Hover or focus a period to see its counts.'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[400px] select-none"
          role="img"
          aria-label={mode === 'bar' ? 'Submitted and resolved reports by period, grouped bar chart' :
            mode === 'area' ? 'Cumulative reports and resolutions chart' : 'Historical report trend chart'}
        >
          <text
            x={12}
            y={padT + innerH / 2}
            transform={`rotate(-90 12 ${padT + innerH / 2})`}
            textAnchor="middle"
            className="fill-slate-500 text-[9px] font-semibold"
          >
            Report Count
          </text>
          <text
            x={padL + innerW / 2}
            y={height - 4}
            textAnchor="middle"
            className="fill-slate-500 text-[9px] font-semibold"
          >
            {periodLabel}
          </text>

          {/* Horizontal Gridlines & Y-axis labels */}
          {yTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-600 font-mono text-[11px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Area fills */}
          {mode === 'area' && (
            <>
              <path d={areaA} fill="rgba(244,63,94,0.12)" />
              <path d={areaB} fill="rgba(16,185,129,0.18)" />
            </>
          )}

          {/* Lines */}
          {mode !== 'bar' && (
            <>
              <path d={pathA} fill="none" stroke="#f43f5e" strokeWidth="2.0" strokeLinecap="round" />
              <path d={pathB} fill="none" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
          {mode === 'line' && showMaOverlay && (
            <path d={pathMa} fill="none" stroke="#d97706" strokeWidth="2.0" strokeDasharray="4 3" />
          )}

          {/* Interactive points + X-axis labels */}
          {data.map((d, i) => {
            const cx = xAt(i);
            const cyA = yAt(seriesA[i]);
            const cyB = yAt(seriesB[i]);
            const isHovered = hoverIdx === i;
            const showTick = dateTicks.has(i);

            return (
              <g key={d.date}>
                {showTick && (
                  <text
                    x={cx}
                    y={height - 20}
                    textAnchor="middle"
                    className="fill-slate-600 font-mono text-[11px]"
                  >
                    {shortDate(d.date)}
                  </text>
                )}
                {isHovered && (
                  <line
                    x1={cx}
                    y1={padT}
                    x2={cx}
                    y2={padT + innerH}
                    stroke="#94a3b8"
                    strokeDasharray="2 2"
                  />
                )}
                {mode === 'bar' ? (
                  <>
                    <rect x={cx - barWidth * 1.1} y={cyA} width={barWidth} height={yAt(0) - cyA} fill="#f43f5e" />
                    <rect x={cx + barWidth * 0.1} y={cyB} width={barWidth} height={yAt(0) - cyB} fill="#059669" />
                  </>
                ) : (
                  <>
                    <circle cx={cx} cy={cyA} r={isHovered ? 4.5 : data.length <= 35 ? 2.5 : 0}
                      fill="#f43f5e" stroke="#ffffff" strokeWidth="1.5" />
                    <circle cx={cx} cy={cyB} r={isHovered ? 4.5 : data.length <= 35 ? 2.5 : 0}
                      fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
                  </>
                )}
                <rect
                  x={cx - periodWidth / 2}
                  y={padT}
                  width={periodWidth}
                  height={innerH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${d.date}: ${seriesA[i]} submitted, ${seriesB[i]} resolved`}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onFocus={() => setHoverIdx(i)}
                  onBlur={() => setHoverIdx(null)}
                  className="outline-none cursor-pointer"
                />
              </g>
            );
          })}
        </svg>
      </div>
      <details className="rounded-lg border border-slate-200 p-2 text-xs" onToggle={(event) => setShowValues(event.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold text-slate-800">View exact report counts</summary>
        {showValues && (
          <div className="mt-2 max-h-64 overflow-auto">
            <table aria-label="Exact report counts by period" className="w-full text-left tabular-nums">
              <thead className="sticky top-0 bg-slate-100 text-slate-700">
                <tr>
                  <th scope="col" className="px-2 py-1.5">{periodLabel}</th>
                  <th scope="col" className="px-2 py-1.5 text-right">{submittedLabel}</th>
                  <th scope="col" className="px-2 py-1.5 text-right">{resolvedLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {data.map((point, index) => (
                  <tr key={point.date}>
                    <th scope="row" className="whitespace-nowrap px-2 py-1.5 font-medium">{point.date}</th>
                    <td className="px-2 py-1.5 text-right">{seriesA[index]}</td>
                    <td className="px-2 py-1.5 text-right">{seriesB[index]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Proportional Doughnut Chart                                     */
/* ------------------------------------------------------------------ */
export interface DoughnutSlice {
  label: string;
  value: number;
  color: string;
}

export function DoughnutChart({
  slices,
  centerLabel,
  centerValue,
}: {
  slices: DoughnutSlice[];
  centerLabel: string;
  centerValue: string | number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const total = slices.reduce((acc, s) => acc + s.value, 0);

  if (total === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No records available for distribution breakdown.
      </div>
    );
  }

  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  // Precompute segments without mutating inside JSX
  const segments = slices.reduce<
    Array<DoughnutSlice & { pct: number; dashLen: number; offset: number }>
  >((acc, s) => {
    const prevOffset =
      acc.length > 0 ? acc[acc.length - 1].offset + acc[acc.length - 1].dashLen : 0;
    const pct = (s.value / total) * 100;
    const dashLen = (s.value / total) * circumference;
    acc.push({ ...s, pct, dashLen, offset: prevOffset });
    return acc;
  }, []);

  const hovered = hoverIdx !== null ? segments[hoverIdx] : null;

  return (
    <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row items-center gap-5">
      <div className="relative h-40 w-40 flex-shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={centerLabel}>
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="20"
          />
          {segments.map((seg, idx) => (
            <circle
              key={seg.label}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={hoverIdx === idx ? 24 : 20}
              strokeDasharray={`${seg.dashLen} ${circumference}`}
              strokeDashoffset={-seg.offset}
              className="transition-all duration-150 cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {hovered ? hovered.label : centerLabel}
          </span>
          <span className="text-xl font-black text-slate-900 leading-tight mt-0.5">
            {hovered ? `${hovered.value} (${hovered.pct.toFixed(1)}%)` : centerValue}
          </span>
        </div>
      </div>

      <ul className="w-full flex-1 space-y-1.5 text-xs">
        {segments.map((seg, idx) => (
          <li
            key={seg.label}
            tabIndex={0}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            onFocus={() => setHoverIdx(idx)}
            onBlur={() => setHoverIdx(null)}
            className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 transition-colors cursor-pointer ${
              hoverIdx === idx ? 'bg-emerald-50' : ''
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span className="break-words text-xs font-semibold text-slate-800">{seg.label}</span>
            </span>
            <span className="font-mono text-xs font-bold text-slate-700 flex-shrink-0">
              {seg.value} ({seg.pct.toFixed(1)}%)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2b. Sorted Horizontal Category Bar Chart                           */
/* ------------------------------------------------------------------ */
export function HorizontalCategoryBarChart({ categories }: { categories: CategoryBreakdownItem[] }) {
  if (!categories || categories.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No waste category records in the selected filter window.
      </div>
    );
  }

  const maxCnt = Math.max(...categories.map((c) => c.count), 1);

  return (
    <div className="space-y-3" role="region" aria-label="Waste category distribution bar chart">
      {categories.map((cat, idx) => {
        const isTop = idx === 0;
        const barPct = (cat.count / maxCnt) * 100;
        const label = cat.category
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (ch) => ch.toUpperCase());

        return (
          <div key={cat.category} className="space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-bold text-slate-800 truncate">
                <span>{label}</span>
                {isTop && (
                  <span className="rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[9px] font-extrabold uppercase text-emerald-900">
                    Highest
                  </span>
                )}
              </span>
              <span className="font-mono text-[11px] font-bold text-slate-700 flex-shrink-0">
                {cat.count} ({cat.percentage}%)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isTop ? 'bg-[#0b5d3f]' : 'bg-emerald-500/85'
                }`}
                style={{ width: `${barPct}%` }}
                title={`${label}: ${cat.count} reports (${cat.percentage}%)`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Stacked Area Bar Chart (Open vs Resolved vs Rejected)           */
/* ------------------------------------------------------------------ */
export function StackedAreaBarChart({ areas }: { areas: AreaHotspotItem[] }) {
  if (!areas || areas.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No service area complaints recorded for current filters.
      </div>
    );
  }

  const maxCount = Math.max(...areas.map((a) => a.report_count), 1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Resolved
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Unresolved Backlog
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Rejected
        </span>
      </div>

      <div className="space-y-2.5">
        {areas.slice(0, 8).map((area, idx) => {
          const total = Math.max(area.report_count, 1);
          const barScale = (area.report_count / maxCount) * 100;
          const resPct = (area.resolved_count / total) * 100;
          const openPct = (area.open_count / total) * 100;
          const rejPct = (area.rejected_count / total) * 100;

          return (
            <div key={`${area.area_id ?? 'na'}-${idx}`} className="space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800 truncate">{area.area_name}</span>
                <span className="font-mono text-[11px] text-slate-600 flex-shrink-0">
                  {area.report_count} total · {area.open_count} open ({area.percentage}%)
                </span>
              </div>
              <div className="h-3.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="flex h-full overflow-hidden rounded-full transition-all duration-300"
                  style={{ width: `${barScale}%` }}
                >
                  {resPct > 0 && (
                    <div
                      className="bg-emerald-600 h-full"
                      style={{ width: `${resPct}%` }}
                      title={`Resolved: ${area.resolved_count}`}
                    />
                  )}
                  {openPct > 0 && (
                    <div
                      className="bg-amber-500 h-full"
                      style={{ width: `${openPct}%` }}
                      title={`Unresolved Open: ${area.open_count}`}
                    />
                  )}
                  {rejPct > 0 && (
                    <div
                      className="bg-slate-400 h-full"
                      style={{ width: `${rejPct}%` }}
                      title={`Rejected: ${area.rejected_count}`}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Temporal Heatmap (Service Area x Day of Week)                   */
/* ------------------------------------------------------------------ */
export function TemporalHeatmap({ cells }: { cells: HeatmapCell[] }) {
  if (!cells || cells.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No temporal pattern observations in scope.
      </div>
    );
  }

  const areaNames = Array.from(new Set(cells.map((c) => c.area_name)));
  const maxVal = Math.max(...cells.map((c) => c.count), 1);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const lookup = new Map<string, number>();
  cells.forEach((c) => lookup.set(`${c.area_name}|${c.day_index}`, c.count));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
        <span>Cell values show exact report count by weekday and area.</span>
        <div className="flex items-center gap-1.5">
          <span className="font-semibold">Low</span>
          <span className="h-3 w-5 rounded bg-slate-100 border border-slate-200" title="0 reports" />
          <span className="h-3 w-5 rounded bg-[#b6f23a]/55" title="Low volume" />
          <span className="h-3 w-5 rounded bg-emerald-500/85" title="Moderate volume" />
          <span className="h-3 w-5 rounded bg-[#0b5d3f]" title="High volume" />
          <span className="font-semibold">High</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] border-collapse text-xs">
          <thead>
            <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-1.5 pr-3 text-left">Service Area</th>
              {days.map((d) => (
                <th key={d} className="px-1 py-1.5 text-center w-11">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {areaNames.map((area) => (
              <tr key={area}>
                <td className="py-1.5 pr-3 font-semibold text-slate-700 truncate max-w-[170px]">
                  {area}
                </td>
                {days.map((dayName, dIdx) => {
                  const val = lookup.get(`${area}|${dIdx}`) ?? 0;
                  const intensity = val / maxVal;
                  const cellBg =
                    val === 0
                      ? 'bg-slate-50 text-slate-500 border border-slate-100'
                      : intensity >= 0.75
                      ? 'bg-[#0b5d3f] text-white font-bold'
                      : intensity >= 0.4
                      ? 'bg-emerald-600 text-white font-semibold'
                      : 'bg-[#b6f23a]/55 text-emerald-950 font-semibold';

                  return (
                    <td key={dayName} className="p-0.5 text-center">
                      <div
                        title={`${area} on ${dayName}: ${val} reports`}
                        aria-label={`${area} on ${dayName}: ${val} reports`}
                        className={`mx-auto flex h-7 w-10 items-center justify-center rounded-md font-mono text-[11px] ${cellBg}`}
                      >
                        {val}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Geographic Coordinate Scatter Visualization                     */
/* ------------------------------------------------------------------ */
export function GeographicScatterPlot({ summary }: { summary?: GeographicSummary | null }) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  if (!summary || summary.geocoded_reports_count === 0 || summary.points.length === 0) {
    return (
      <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center">
        <p className="text-xs font-bold text-slate-700">Insufficient Coordinate Coverage</p>
        <p className="mt-1 max-w-md text-[11px] text-slate-500">
          {summary?.note ||
            'No GPS latitude/longitude coordinates are attached to reports in the current filter scope.'}
        </p>
      </div>
    );
  }

  // Group into coarser area-grid clusters (~110m precision) or cap overlapping pins for readability
  const pts = summary.points.slice(0, 60);
  const lats = pts.map((p) => p.latitude);
  const lngs = pts.map((p) => p.longitude);
  const minLat = Math.min(...lats) - 0.002;
  const maxLat = Math.max(...lats) + 0.002;
  const minLng = Math.min(...lngs) - 0.002;
  const maxLng = Math.max(...lngs) + 0.002;

  const width = 480;
  const height = 225;
  const pad = 32;
  const maxReports = Math.max(...pts.map((p) => p.report_count), 1);

  const xOf = (lng: number) =>
    maxLng === minLng
      ? width / 2
      : pad + ((lng - minLng) / (maxLng - minLng)) * (width - pad * 2);
  const yOf = (lat: number) =>
    maxLat === minLat
      ? height / 2
      : height - pad - ((lat - minLat) / (maxLat - minLat)) * (height - pad * 2);

  const activeCluster = selectedIdx !== null ? pts[selectedIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Has Open Backlog
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> All Resolved/Closed
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          {activeCluster
            ? `${activeCluster.area_name} (~${activeCluster.latitude.toFixed(3)}°N, ${activeCluster.longitude.toFixed(3)}°E): ${activeCluster.report_count} reports (${activeCluster.open_count} open)`
            : `${summary.points.length} aggregated ~110m cluster(s) · Hover/focus bubble`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto rounded-xl border border-emerald-900/10 bg-emerald-50/40"
        role="img"
        aria-label="Aggregated geographic report coordinate cluster scatter plot"
      >
        {/* Grid lines */}
        <line x1={pad} y1={height / 2} x2={width - pad} y2={height / 2} stroke="#cbd5e1" strokeDasharray="3 3" />
        <line x1={width / 2} y1={pad} x2={width / 2} y2={height - pad} stroke="#cbd5e1" strokeDasharray="3 3" />
        <text x={width / 2} y={height - 8} textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
          Longitude ({minLng.toFixed(3)}°E – {maxLng.toFixed(3)}°E)
        </text>
        <text
          x={12}
          y={height / 2}
          transform={`rotate(-90 12 ${height / 2})`}
          textAnchor="middle"
          className="fill-slate-500 font-mono text-[9px]"
        >
          Latitude ({minLat.toFixed(3)}°N – {maxLat.toFixed(3)}°N)
        </text>

        {pts.map((pt, idx) => {
          const cx = xOf(pt.longitude);
          const cy = yOf(pt.latitude);
          const r = 6 + (pt.report_count / maxReports) * 14;
          const color = pt.open_count > 0 ? '#f59e0b' : '#059669';
          const isActive = selectedIdx === idx;
          return (
            <g key={`${pt.latitude}-${pt.longitude}-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={isActive ? r + 2 : r}
                fill={color}
                fillOpacity={isActive ? '0.7' : '0.45'}
                stroke={isActive ? '#0f172a' : color}
                strokeWidth={isActive ? '2.5' : '1.8'}
                tabIndex={0}
                aria-label={`${pt.area_name} cluster: ${pt.report_count} reports, ${pt.open_count} open`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onMouseLeave={() => setSelectedIdx(null)}
                onFocus={() => setSelectedIdx(idx)}
                onBlur={() => setSelectedIdx(null)}
                className="outline-none cursor-pointer"
              >
                <title>
                  {`${pt.area_name} (~${pt.latitude.toFixed(3)}, ${pt.longitude.toFixed(3)}): ${pt.report_count} reports, ${pt.open_count} open`}
                </title>
              </circle>
              <text
                x={cx}
                y={cy + 3}
                textAnchor="middle"
                className="fill-slate-900 font-mono text-[9px] font-bold pointer-events-none"
              >
                {pt.report_count}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Predictive Chart: Historical vs Fitted OLS + Horizon Forecast   */
/* ------------------------------------------------------------------ */
export function ForecastTrajectoryChart({
  fitted,
  forecast,
}: {
  fitted: HistoricalFittedPoint[];
  forecast: ForecastPoint[];
}) {
  if (!fitted.length || !forecast.length) return null;

  const combinedLen = fitted.length + forecast.length;
  const width = 660;
  const height = 240;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allVals = [
    ...fitted.map((f) => f.actual_count),
    ...fitted.map((f) => f.fitted_count),
    ...forecast.map((f) => f.upper_bound),
    ...forecast.map((f) => f.baseline_moving_avg),
  ];
  const yMax = niceMax(Math.max(...allVals, 1));
  const xAt = (idx: number) =>
    combinedLen === 1 ? padL + innerW / 2 : padL + (idx / (combinedLen - 1)) * innerW;
  const yAt = (v: number) => padT + innerH - (v / yMax) * innerH;

  const splitX = xAt(fitted.length - 1);

  const actualPath = fitted
    .map((f, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(f.actual_count).toFixed(1)}`)
    .join(' ');
  const fittedPath = fitted
    .map((f, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(f.fitted_count).toFixed(1)}`)
    .join(' ');

  const lastFitted = fitted[fitted.length - 1];
  const forecastPath = [
    `M ${xAt(fitted.length - 1).toFixed(1)} ${yAt(lastFitted.fitted_count).toFixed(1)}`,
    ...forecast.map(
      (fp, j) =>
        `L ${xAt(fitted.length + j).toFixed(1)} ${yAt(fp.predicted_count).toFixed(1)}`
    ),
  ].join(' ');

  const maPath = forecast
    .map(
      (fp, j) =>
        `${j === 0 ? 'M' : 'L'} ${xAt(fitted.length + j).toFixed(1)} ${yAt(fp.baseline_moving_avg).toFixed(1)}`
    )
    .join(' ');

  const bandUpper = forecast.map(
    (fp, j) => `${xAt(fitted.length + j).toFixed(1)} ${yAt(fp.upper_bound).toFixed(1)}`
  );
  const bandLower = [...forecast]
    .reverse()
    .map(
      (fp, revIdx) =>
        `${xAt(fitted.length + forecast.length - 1 - revIdx).toFixed(1)} ${yAt(fp.lower_bound).toFixed(1)}`
    );
  const bandPolygon = `M ${bandUpper.join(' L ')} L ${bandLower.join(' L ')} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f * 10) / 10);
  const allDates = [...fitted.map((f) => f.date), ...forecast.map((f) => f.date)];
  const stride = Math.max(1, Math.ceil(allDates.length / 8));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 bg-emerald-700" /> Actual Count
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 bg-slate-800" /> OLS Fitted Line
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-sky-600" /> OLS Forecast
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 border-t-2 border-dotted border-amber-600" /> Moving Avg Baseline
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-2.5 w-3 rounded-sm bg-sky-200/80" /> ~95% Interval Band
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Historical counts, OLS regression fit, and forecasted report counts"
      >
        {/* Shaded Forecast Zone */}
        <rect
          x={splitX}
          y={padT}
          width={width - padR - splitX}
          height={innerH}
          fill="rgba(14,165,233,0.05)"
        />
        <line x1={splitX} y1={padT} x2={splitX} y2={padT + innerH} stroke="#0284c7" strokeDasharray="4 3" />
        <text x={splitX + 6} y={padT + 12} className="fill-sky-700 text-[10px] font-bold">
          Forecast Horizon
        </text>

        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line x1={padL} y1={yAt(t)} x2={width - padR} y2={yAt(t)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={padL - 8} y={yAt(t) + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </text>
          </g>
        ))}

        <path d={bandPolygon} fill="rgba(56,189,248,0.20)" />
        <path d={actualPath} fill="none" stroke="#059669" strokeWidth="1.9" />
        <path d={fittedPath} fill="none" stroke="#1e293b" strokeWidth="2.0" />
        <path d={forecastPath} fill="none" stroke="#0284c7" strokeWidth="2.5" strokeDasharray="6 4" />
        <path d={maPath} fill="none" stroke="#d97706" strokeWidth="2.0" strokeDasharray="2 3" />

        {forecast.map((fp, j) => (
          <circle
            key={fp.date}
            cx={xAt(fitted.length + j)}
            cy={yAt(fp.predicted_count)}
            r="3"
            fill="#ffffff"
            stroke="#0284c7"
            strokeWidth="2"
          >
            <title>
              {`${fp.date}: OLS ${fp.predicted_count} (95% range ${fp.lower_bound}–${fp.upper_bound}), MA Baseline ${fp.baseline_moving_avg}`}
            </title>
          </circle>
        ))}

        {allDates.map((d, i) =>
          i % stride === 0 || i === allDates.length - 1 ? (
            <text
              key={`${d}-${i}`}
              x={xAt(i)}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-400 font-mono text-[9px]"
            >
              {shortDate(d)}
            </text>
          ) : null
        )}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Validation Charts (Actual vs Predicted, Residuals, CV Folds)    */
/* ------------------------------------------------------------------ */
export function ActualVsPredictedValidationChart({
  points,
}: {
  points: ValidationPoint[];
}) {
  if (!points || points.length === 0) return null;

  const width = 640;
  const height = 225;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 32;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const yMax = niceMax(
    Math.max(
      ...points.map((p) => p.actual_count),
      ...points.map((p) => p.predicted_count),
      ...points.map((p) => p.baseline_predicted),
      1
    )
  );
  const xAt = (i: number) =>
    points.length === 1 ? padL + innerW / 2 : padL + (i / (points.length - 1)) * innerW;
  const yAt = (v: number) => padT + innerH - (v / yMax) * innerH;

  const testStartIdx = points.findIndex((p) => p.split === 'TEST');
  const splitX = testStartIdx > 0 ? xAt(testStartIdx) : padL;

  const actualPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.actual_count).toFixed(1)}`)
    .join(' ');
  const predPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.predicted_count).toFixed(1)}`)
    .join(' ');
  const baseTestPts = points.filter((p) => p.split === 'TEST');
  const basePath =
    testStartIdx >= 0
      ? baseTestPts
          .map(
            (p, j) =>
              `${j === 0 ? 'M' : 'L'} ${xAt(testStartIdx + j).toFixed(1)} ${yAt(p.baseline_predicted).toFixed(1)}`
          )
          .join(' ')
      : '';

  const yTicks = [0, 0.5, 1].map((f) => Math.round(yMax * f * 10) / 10);
  const stride = Math.max(1, Math.ceil(points.length / 7));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 bg-emerald-600" /> Actual Observations
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 bg-sky-600" /> OLS Predicted
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-0.5 w-4 border-t-2 border-dotted border-amber-600" /> Test Baseline (Moving Avg)
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" role="img" aria-label="Actual vs predicted holdout validation chart">
        {testStartIdx >= 0 && (
          <>
            <rect
              x={splitX}
              y={padT}
              width={width - padR - splitX}
              height={innerH}
              fill="rgba(16,185,129,0.06)"
            />
            <line x1={splitX} y1={padT} x2={splitX} y2={padT + innerH} stroke="#0f766e" strokeDasharray="4 3" />
            <text x={splitX + 6} y={padT + 12} className="fill-emerald-800 text-[10px] font-bold">
              Out-of-Sample Test Set
            </text>
          </>
        )}

        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line x1={padL} y1={yAt(t)} x2={width - padR} y2={yAt(t)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={padL - 8} y={yAt(t) + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
              {t}
            </text>
          </g>
        ))}

        <path d={actualPath} fill="none" stroke="#059669" strokeWidth="1.9" />
        <path d={predPath} fill="none" stroke="#0284c7" strokeWidth="2.2" />
        {basePath && <path d={basePath} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="2 3" />}

        {points.map((p, i) =>
          i % stride === 0 || i === points.length - 1 ? (
            <text
              key={`${p.date}-${i}`}
              x={xAt(i)}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-400 font-mono text-[9px]"
            >
              {shortDate(p.date)}
            </text>
          ) : null
        )}
      </svg>
    </div>
  );
}

export function ResidualsBarChart({ points }: { points: ValidationPoint[] }) {
  if (!points || points.length === 0) return null;

  const width = 640;
  const height = 180;
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const absMax = niceMax(Math.max(...points.map((p) => Math.abs(p.residual)), 1), 2);
  const zeroY = padT + innerH / 2;
  const scaleY = (v: number) => zeroY - (v / absMax) * (innerH / 2);
  const barW = (innerW / points.length) * 0.72;
  const xAt = (i: number) => padL + ((i + 0.5) / points.length) * innerW;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Training Residuals
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-600" /> Test Residuals (Actual − Predicted)
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-400">Zero line = exact fit</span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Prediction residuals bar chart">
        <line x1={padL} y1={zeroY} x2={width - padR} y2={zeroY} stroke="#475569" strokeWidth="1.2" />
        <text x={padL - 8} y={padT + 8} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
          +{absMax}
        </text>
        <text x={padL - 8} y={zeroY + 3} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">
          0
        </text>
        <text x={padL - 8} y={padT + innerH} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
          -{absMax}
        </text>

        {points.map((p, i) => {
          const yVal = scaleY(p.residual);
          const rectY = p.residual >= 0 ? yVal : zeroY;
          const rectH = Math.abs(yVal - zeroY);
          const color = p.split === 'TEST' ? '#0284c7' : '#94a3b8';

          return (
            <rect
              key={`${p.date}-${i}`}
              x={xAt(i) - barW / 2}
              y={rectY}
              width={barW}
              height={rectH}
              fill={color}
              rx="1"
            >
              <title>{`${p.date} (${p.split}): Residual = ${p.residual >= 0 ? '+' : ''}${p.residual}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

export function CvFoldComparisonChart({
  folds,
  baselines,
  rollingOrigins,
  olsTestRmse,
  bestHoldoutModel,
}: {
  folds: CrossValidationFoldResult[];
  baselines: BaselineModelComparison[];
  rollingOrigins?: RollingOriginModelResult[];
  olsTestRmse?: number | null;
  bestHoldoutModel?: string | null;
}) {
  if (!folds.length && !baselines.length && !(rollingOrigins && rollingOrigins.length)) return null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {folds.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Pre-Holdout Expanding-Window CV Folds (RMSE)
            </h4>
            <div className="space-y-2">
              {folds.map((f) => {
                const foldMax = Math.max(f.ols_rmse, f.baseline_rmse, 0.1);
                return (
                  <div key={f.fold} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-800">
                        Fold {f.fold} (Train {f.train_size} · Val {f.test_size})
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {shortDate(f.test_start)}–{shortDate(f.test_end)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-16 font-semibold text-sky-800">OLS RMSE</span>
                        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-sky-600 rounded-full" style={{ width: `${(f.ols_rmse / foldMax) * 100}%` }} />
                        </div>
                        <span className="w-10 text-right font-mono font-bold text-slate-800">{f.ols_rmse.toFixed(2)}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-16 font-semibold text-amber-800">MA Base</span>
                        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-full" style={{ width: `${(f.baseline_rmse / foldMax) * 100}%` }} />
                        </div>
                        <span className="w-10 text-right font-mono font-bold text-slate-800">{f.baseline_rmse.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {baselines.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Holdout Test Error Comparison (Lower RMSE is Better)
            </h4>
            <div className="space-y-2">
              {(() => {
                const allErrs = [
                  ...(olsTestRmse != null ? [{ name: 'OLS Simple Linear Regression', rmse: olsTestRmse, mae: null as number | null, accent: 'bg-sky-600' }] : []),
                  ...baselines.map((b) => ({
                    name: b.model_name,
                    rmse: b.rmse,
                    mae: b.mae,
                    accent: b.model_name.includes('Multiple Linear') ? 'bg-emerald-600' : 'bg-amber-500',
                  })),
                ];
                const maxErr = Math.max(...allErrs.map((e) => e.rmse), 0.1);
                return allErrs.map((entry) => {
                  const isBest = bestHoldoutModel === entry.name;
                  return (
                    <div
                      key={entry.name}
                      className={`rounded-xl border p-3 text-xs space-y-1 ${
                        isBest ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200/80 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 flex items-center gap-1.5">
                          <span>{entry.name}</span>
                          {isBest && (
                            <span className="rounded-full bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-900">
                              Lowest Holdout RMSE
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-700 flex-shrink-0">
                          RMSE {entry.rmse.toFixed(3)}
                          {entry.mae !== null ? ` · MAE ${entry.mae.toFixed(3)}` : ''}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${entry.accent}`}
                          style={{ width: `${Math.max(4, (entry.rmse / maxErr) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        )}
      </div>

      {rollingOrigins && rollingOrigins.length > 0 && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Horizon-Aligned Rolling-Origin Evaluation ({rollingOrigins[0].horizon_periods}-Period Blocks Across {rollingOrigins[0].origins_evaluated} Origin(s))
            </h4>
            <span className="text-[10px] text-slate-500">
              Matches actual operational forecast horizon without lookahead
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Model / Baseline</th>
                  <th className="px-3 py-2 text-right">MAE</th>
                  <th className="px-3 py-2 text-right">MSE</th>
                  <th className="px-3 py-2 text-right">RMSE</th>
                  <th className="px-3 py-2 text-right">R²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {rollingOrigins.map((ro, idx) => (
                  <tr key={ro.model_name} className={idx === 0 ? 'bg-emerald-50/60 font-semibold' : ''}>
                    <td className="px-3 py-2 text-slate-800">
                      {ro.model_name}
                      {idx === 0 && (
                        <span className="ml-2 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-900">
                          Best
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{ro.mae.toFixed(3)}</td>
                    <td className="px-3 py-2 text-right font-mono">{ro.mse.toFixed(3)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{ro.rmse.toFixed(3)}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {ro.r2 != null ? ro.r2.toFixed(3) : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Residuals vs Fitted Scatter Plot                                */
/* ------------------------------------------------------------------ */
export function ResidualsVsFittedChart({ points }: { points: ValidationPoint[] }) {
  if (!points || points.length === 0) return null;

  const width = 620;
  const height = 210;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 38;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const minPred = Math.min(...points.map((p) => p.predicted_count));
  const maxPred = Math.max(...points.map((p) => p.predicted_count), minPred + 1);
  const absMaxRes = niceMax(Math.max(...points.map((p) => Math.abs(p.residual)), 1), 2);
  const zeroY = padT + innerH / 2;

  const xOf = (pred: number) => padL + ((pred - minPred) / (maxPred - minPred)) * innerW;
  const yOf = (res: number) => zeroY - (res / absMaxRes) * (innerH / 2);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Training Points
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> Test Points
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-400">
          Checks homoscedasticity &amp; non-linear residual patterns
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Residuals versus fitted values scatter plot">
        <line x1={padL} y1={zeroY} x2={width - padR} y2={zeroY} stroke="#475569" strokeWidth="1.2" strokeDasharray="4 3" />
        <text x={padL - 8} y={padT + 8} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
          +{absMaxRes}
        </text>
        <text x={padL - 8} y={zeroY + 3} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">
          0
        </text>
        <text x={padL - 8} y={padT + innerH} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
          -{absMaxRes}
        </text>
        <text x={padL + innerW / 2} y={height - 6} textAnchor="middle" className="fill-slate-500 text-[9px] font-semibold">
          Fitted / Predicted Report Count ({minPred.toFixed(1)} to {maxPred.toFixed(1)})
        </text>

        {points.map((p, idx) => (
          <circle
            key={`${p.date}-${idx}`}
            cx={xOf(p.predicted_count)}
            cy={yOf(p.residual)}
            r={p.split === 'TEST' ? 3.5 : 2.6}
            fill={p.split === 'TEST' ? '#0284c7' : '#64748b'}
            fillOpacity="0.72"
          >
            <title>{`${p.date} (${p.split}): Fitted=${p.predicted_count}, Residual=${p.residual >= 0 ? '+' : ''}${p.residual}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 9. What-If Backlog Simulation Chart (Baseline vs Scenario 0-14d)   */
/* ------------------------------------------------------------------ */
export function BacklogSimulationChart({
  openBacklog,
  scenarioInflux,
  scenarioCapacity,
  baselineInflux,
  historicalCapacity,
}: {
  openBacklog: number;
  scenarioInflux: number;
  scenarioCapacity: number;
  baselineInflux: number;
  historicalCapacity: number;
}) {
  const days = Array.from({ length: 15 }, (_, t) => t);
  const scenarioSeries = days.map((t) => Math.max(0, openBacklog + (scenarioInflux - scenarioCapacity) * t));
  const baselineSeries = days.map((t) => Math.max(0, openBacklog + (baselineInflux - historicalCapacity) * t));

  const width = 620;
  const height = 200;
  const padL = 48;
  const padR = 18;
  const padT = 16;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const yMax = niceMax(Math.max(...scenarioSeries, ...baselineSeries, 10));
  const xAt = (t: number) => padL + (t / 14) * innerW;
  const yAt = (v: number) => padT + innerH - (v / yMax) * innerH;

  const scenPath = scenarioSeries
    .map((v, t) => `${t === 0 ? 'M' : 'L'} ${xAt(t).toFixed(1)} ${yAt(v).toFixed(1)}`)
    .join(' ');
  const basePath = baselineSeries
    .map((v, t) => `${t === 0 ? 'M' : 'L'} ${xAt(t).toFixed(1)} ${yAt(v).toFixed(1)}`)
    .join(' ');

  const yTicks = [0, 0.5, 1].map((f) => Math.round(yMax * f));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
            <span className="h-0.5 w-4 bg-emerald-600" /> Scenario Backlog ({scenarioCapacity}/d cap)
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-500" /> Historical Pace ({historicalCapacity}/d avg resolved)
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">Hypothetical 14-day queue projection</span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Baseline versus scenario projected backlog line chart">
        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line x1={padL} y1={yAt(t)} x2={width - padR} y2={yAt(t)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={padL - 8} y={yAt(t) + 3} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
              {t}
            </text>
          </g>
        ))}

        <path d={basePath} fill="none" stroke="#64748b" strokeWidth="2" strokeDasharray="5 4" />
        <path d={scenPath} fill="none" stroke="#059669" strokeWidth="2.6" />

        {[0, 7, 14].map((t) => (
          <g key={t}>
            <circle cx={xAt(t)} cy={yAt(scenarioSeries[t])} r="3.5" fill="#059669" stroke="#ffffff" strokeWidth="1.5">
              <title>{`Day ${t}: Scenario=${scenarioSeries[t].toFixed(1)}, Historical Pace=${baselineSeries[t].toFixed(1)}`}</title>
            </circle>
            <text x={xAt(t)} y={height - 16} textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
              Day {t}
            </text>
          </g>
        ))}

        <text x={padL + innerW / 2} y={height - 3} textAnchor="middle" className="fill-slate-500 text-[9px] font-semibold">
          Simulation Horizon (Days Ahead)
        </text>
      </svg>
    </div>
  );
}
