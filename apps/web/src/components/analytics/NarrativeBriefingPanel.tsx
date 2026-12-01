'use client';

import React from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Printer,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { NarrativeSummaryResponse, PrescriptiveAnalytics } from '@/types/analytics';

const PRIORITY_BADGES: Record<string, { label: string; badge: string; dot: string }> = {
  CRITICAL: {
    label: 'Critical Priority',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-600',
  },
  HIGH: {
    label: 'High Priority',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
  },
  MODERATE: {
    label: 'Moderate',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
    dot: 'bg-sky-500',
  },
  LOW: {
    label: 'Low / Preventive',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-500',
  },
};

export function NarrativeBriefingPanel({
  narrative,
  narrativeLoading,
  narrativeError,
  copied,
  prescriptive,
  onGenerate,
  onPrint,
  onCopy,
}: {
  narrative: NarrativeSummaryResponse | null;
  narrativeLoading: boolean;
  narrativeError: string | null;
  copied: boolean;
  prescriptive?: PrescriptiveAnalytics | null;
  onGenerate: () => void;
  onPrint: () => void;
  onCopy: () => void;
}) {
  return (
    <>
      <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 sm:p-7 shadow-sm space-y-5 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200/60">
              <Sparkles className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                  AI-Assisted Summary &bull; Grounded Executive Briefing
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Admin Only
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Supplementary narrative grounded strictly in computed statistics and model validation outputs (Zero Resident PII).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGenerate}
              disabled={narrativeLoading}
              className="inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 transition-colors shadow-sm disabled:opacity-50"
            >
              <Sparkles
                className={`w-3.5 h-3.5 mr-1.5 ${narrativeLoading ? 'animate-spin' : 'text-[#b6f23a]'}`}
              />
              {narrativeLoading
                ? 'Synthesizing...'
                : narrative
                ? 'Regenerate Summary'
                : 'Summarize Reports'}
            </button>

            {narrative && (
              <>
                <button
                  type="button"
                  onClick={onPrint}
                  className="inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 transition-colors border border-slate-200 shadow-sm"
                  title="Download or Print Official Memorandum as PDF"
                >
                  <Printer className="w-3.5 h-3.5 mr-1.5 text-slate-600" />
                  Download / Print PDF
                </button>
                <button
                  type="button"
                  onClick={onCopy}
                  className="inline-flex items-center px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors border border-slate-200"
                  title="Copy memo text to clipboard"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                      <span className="text-emerald-700 font-bold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 mr-1 text-slate-500" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {narrativeError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
            {narrativeError}
          </div>
        )}

        {!narrative && !narrativeLoading && (
          <div className="p-6 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-center space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Ready to draft council-ready analytics brief
            </p>
            <p className="text-[11px] text-slate-500 max-w-lg mx-auto">
              Click &ldquo;Summarize Reports&rdquo; to synthesize verified descriptive KPIs, OLS forecast status, holdout validation metrics, and prioritized rule-based actions.
            </p>
          </div>
        )}

        {narrativeLoading && (
          <div className="py-10 text-center space-y-3">
            <div className="inline-block p-3 bg-emerald-50 rounded-full animate-pulse">
              <Sparkles className="w-6 h-6 text-emerald-700 animate-spin" />
            </div>
            <p className="text-xs font-semibold text-slate-700">
              Synthesizing validated statistical telemetry...
            </p>
          </div>
        )}

        {narrative && !narrativeLoading && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200/60 gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">Document:</span>
                <span>{narrative.title}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Engine: {narrative.model_used}
                </span>
                <span>
                  Generated:{' '}
                  {new Date(narrative.generated_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-emerald-50/40 border border-emerald-100 rounded-xl space-y-2">
              <h3 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                Executive Narrative Overview
              </h3>
              <div className="text-xs sm:text-sm text-slate-800 leading-relaxed space-y-2">
                {narrative.executive_summary.split('\n\n').map((paragraph, pIdx) => (
                  <p key={pIdx}>{paragraph}</p>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  Key Telemetry Findings
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {narrative.key_findings.map((f, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-1.5 flex-shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
                  Prioritized Council Actions
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {narrative.recommended_actions.map((a, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-1.5 flex-shrink-0" />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {(narrative.prescriptive || prescriptive) &&
              (() => {
                const activePresc = narrative.prescriptive || prescriptive;
                if (!activePresc) return null;
                return (
                  <div className="p-4 rounded-xl border border-emerald-200/90 bg-emerald-50/30 space-y-3">
                    <div className="flex items-center gap-2 border-b border-emerald-200/60 pb-2">
                      <Sliders className="w-4 h-4 text-emerald-700" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Included Advisory Directives ({activePresc.recommendations.length})
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {activePresc.recommendations.slice(0, 4).map((rec) => {
                        const badge =
                          PRIORITY_BADGES[rec.priority_level] || PRIORITY_BADGES.MODERATE;
                        return (
                          <div
                            key={rec.action_id}
                            className="p-3 bg-white rounded-xl border border-slate-200/90 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 truncate">
                                <span className="font-mono text-[10px] mr-1.5 px-1.5 py-0.5 rounded bg-slate-100">
                                  {rec.action_id}
                                </span>
                                {rec.title}
                              </span>
                              <span
                                className={`inline-flex items-center text-[9px] font-bold px-2 py-0.5 rounded-full border ${badge.badge} flex-shrink-0`}
                              >
                                {rec.priority_level}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">{rec.recommended_action}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            <div className="text-[10px] text-slate-500 italic">{narrative.governance_disclaimer}</div>
          </div>
        )}
      </div>

      {/* Printable Official Memorandum */}
      {narrative && (
        <div
          id="printable-memo"
          className="hidden print:block font-serif text-black p-8 bg-white max-w-4xl mx-auto"
        >
          <style
            dangerouslySetInnerHTML={{
              __html: `
              @media print {
                body * { visibility: hidden !important; }
                #printable-memo, #printable-memo * { visibility: visible !important; }
                #printable-memo {
                  position: absolute !important;
                  left: 0 !important; top: 0 !important; width: 100% !important;
                  padding: 24px !important; margin: 0 !important;
                  background: white !important; color: black !important;
                }
              }`,
            }}
          />
          <div className="text-center border-b-2 border-black pb-4 mb-6">
            <p className="text-[11px] uppercase tracking-widest text-slate-700">
              Republic of the Philippines &bull; Province of Batangas
            </p>
            <p className="text-sm font-bold uppercase tracking-wider text-black">
              City of Lipa &bull; Barangay Sabang
            </p>
            <h1 className="text-base font-black uppercase tracking-wide mt-3 border-t border-b border-black py-2">
              Executive Decision-Support Memorandum &bull; Business Analytics Briefing
            </h1>
            <div className="flex justify-between text-[11px] mt-2 text-slate-700">
              <span>Date: {new Date(narrative.generated_at).toLocaleDateString()}</span>
              <span>Security: ZERO RESIDENT PII (RA 10173)</span>
            </div>
          </div>

          <div className="mb-5">
            <h2 className="text-xs font-bold uppercase tracking-wider mb-2">I. Telemetry Snapshot</h2>
            <table className="w-full text-xs border border-collapse border-black">
              <thead>
                <tr className="bg-slate-100 border-b border-black text-left">
                  <th className="p-2 border-r border-black">Total Reports</th>
                  <th className="p-2 border-r border-black">Open Backlog</th>
                  <th className="p-2 border-r border-black">Resolved</th>
                  <th className="p-2 border-r border-black">Resolution Rate</th>
                  <th className="p-2 border-r border-black">Avg Turnaround</th>
                  <th className="p-2">Primary Hotspot</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-2 border-r border-black font-mono text-center">
                    {narrative.metrics_snapshot.total_reports}
                  </td>
                  <td className="p-2 border-r border-black font-mono text-center">
                    {narrative.metrics_snapshot.open_reports}
                  </td>
                  <td className="p-2 border-r border-black font-mono text-center">
                    {narrative.metrics_snapshot.resolved_reports}
                  </td>
                  <td className="p-2 border-r border-black font-mono text-center">
                    {narrative.metrics_snapshot.resolution_rate_pct != null
                      ? `${narrative.metrics_snapshot.resolution_rate_pct}%`
                      : 'N/A'}
                  </td>
                  <td className="p-2 border-r border-black font-mono text-center">
                    {narrative.metrics_snapshot.avg_resolution_days != null
                      ? `${narrative.metrics_snapshot.avg_resolution_days.toFixed(2)}d`
                      : 'N/A'}
                  </td>
                  <td className="p-2 text-center font-bold">
                    {narrative.metrics_snapshot.primary_hotspot}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mb-5">
            <h2 className="text-xs font-bold uppercase tracking-wider mb-2">II. Executive Narrative</h2>
            <div className="text-xs leading-relaxed space-y-2">
              {narrative.executive_summary.split('\n\n').map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          </div>

          <div className="mb-5">
            <h2 className="text-xs font-bold uppercase tracking-wider mb-2">III. Key Findings</h2>
            <ul className="text-xs list-disc pl-5 space-y-1">
              {narrative.key_findings.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>

          <div className="mb-5">
            <h2 className="text-xs font-bold uppercase tracking-wider mb-2">IV. Recommended Actions</h2>
            <ul className="text-xs list-disc pl-5 space-y-1">
              {narrative.recommended_actions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>

          <div className="mt-8 text-center text-[10px] text-slate-500 border-t border-slate-200 pt-3">
            {narrative.governance_disclaimer}
          </div>
        </div>
      )}
    </>
  );
}
