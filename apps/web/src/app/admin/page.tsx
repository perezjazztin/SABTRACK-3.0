'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { getPersonnelBasePath } from '@/lib/portal-routes';
import { asPagedItems } from '@/lib/pagination';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  getAllReports,
  getAllClaims,
  getAdvisories,
  getSchedules,
  getAnnouncements,
} from '@/lib/api-client';
import { WasteReport, ReportStatus } from '@/types/reports';
import { ClaimItem } from '@/types/gamification';
import { AdvisoryItem, ScheduleItem } from '@/types/schedules';
import { AnnouncementItem } from '@/types/announcements';
import { getAwarenessCatalog, EducationalItem } from '@/lib/awareness-catalog';
import {
  ADMIN_BTN_GHOST_LIGHT,
  ADMIN_BTN_LIME,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_DISPLAY,
  ADMIN_SURFACE,
  AdminKpiCard,
  AdminPageHeader,
} from '@/components/admin/AdminUI';
import { SkeletonBlock } from '@/components/ui/SystemStates';
import {
  FileCheck2,
  CalendarDays,
  Award,
  AlertTriangle,
  Clock,
  MapPin,
  RefreshCw,
  ChevronRight,
  BookOpen,
  Sparkles,
  BarChart3,
  Megaphone,
  Users,
  CheckCircle2,
  Activity,
} from 'lucide-react';

const REPORT_STATUS_BADGES: Record<
  ReportStatus,
  { label: string; badge: string }
> = {
  SUBMITTED: {
    label: 'Needs Triage',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  RESOLVED: {
    label: 'Resolved',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REJECTED: {
    label: 'Rejected',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const TRIAGE_PRIORITY: Record<ReportStatus, number> = {
  SUBMITTED: 0,
  UNDER_REVIEW: 1,
  IN_PROGRESS: 2,
  RESOLVED: 3,
  REJECTED: 4,
};

export default function AdminOverviewPage() {
  const pathname = usePathname();
  const { user } = useAuth();
  const isAdmin = user?.role === 'BARANGAY_ADMIN';
  const basePath = getPersonnelBasePath(pathname, user?.role);
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<WasteReport[]>([]);
  const [reportMetrics, setReportMetrics] = useState({ total: 0, resolved: 0 });
  const [reportCounts, setReportCounts] = useState<Partial<Record<ReportStatus, number>> | null>(null);
  const [pendingTotal, setPendingTotal] = useState<number | null>(null);
  const [announcementTotal, setAnnouncementTotal] = useState<number | null>(null);
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [advisories, setAdvisories] = useState<AdvisoryItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [awarenessItems, setAwarenessItems] = useState<EducationalItem[]>([]);

  useEffect(() => {
    setAwarenessItems(getAwarenessCatalog());
  }, []);

  const loadAdminMetrics = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [reportsRes, claimsRes, advisoriesRes, schedulesRes, announcementsRes, completedReportsRes, completedClaimsRes] =
        await Promise.allSettled([
          getAllReports({ includeMetrics: true, page: 1, pageSize: 4, sort: 'urgent' }),
          getAllClaims('PENDING', { page: 1, pageSize: 4, sort: 'oldest' }),
          getAdvisories(),
          getSchedules(),
          getAnnouncements(undefined, { page: 1, pageSize: 3 }),
          getAllReports({ page: 1, pageSize: 5, completedOnly: true, sort: 'recently_updated' }),
          getAllClaims(undefined, { page: 1, pageSize: 5, completedOnly: true, sort: 'recently_reviewed' }),
        ]);

      if (reportsRes.status === 'fulfilled') {
        const { items, valid_total, valid_resolved } = reportsRes.value;
        const completed = completedReportsRes.status === 'fulfilled' ? completedReportsRes.value.items : [];
        setReports([...new Map([...items, ...completed].map((item) => [item.id, item])).values()]);
        setReportCounts(reportsRes.value.status_counts ?? null);
        setReportMetrics({ total: valid_total ?? items.length, resolved: valid_resolved ?? items.filter((report) => report.status === 'RESOLVED').length });
      }
      if (claimsRes.status === 'fulfilled') {
        const pending = asPagedItems(claimsRes.value);
        const completed = completedClaimsRes.status === 'fulfilled' ? asPagedItems(completedClaimsRes.value).items : [];
        setClaims([...new Map([...pending.items, ...completed].map((item) => [item.id, item])).values()]);
        setPendingTotal(pending.pagination ? pending.total : null);
      }
      if (advisoriesRes.status === 'fulfilled') setAdvisories(advisoriesRes.value.items || []);
      if (schedulesRes.status === 'fulfilled') setSchedules(schedulesRes.value.items || []);
      if (announcementsRes.status === 'fulfilled') {
        setAnnouncements(announcementsRes.value.items);
        setAnnouncementTotal(announcementsRes.value.total);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminMetrics();
  }, [loadAdminMetrics]);

  useRealtimeSync(() => loadAdminMetrics(true), { entity: '*', intervalMs: 15000 });

  // Actionable queues strictly separated from completed activity
  const actionableReports = useMemo(
    () =>
      reports
        .filter((r) => !r.disposition && ['SUBMITTED', 'UNDER_REVIEW', 'IN_PROGRESS'].includes(r.status))
        .sort((a, b) => {
          const prioDiff = TRIAGE_PRIORITY[a.status] - TRIAGE_PRIORITY[b.status];
          if (prioDiff !== 0) return prioDiff;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }),
    [reports]
  );

  const submittedReportsCount = useMemo(
    () => reportCounts ? reportCounts.SUBMITTED ?? 0 : reports.filter((r) => !r.disposition && r.status === 'SUBMITTED').length,
    [reports, reportCounts]
  );

  const activeInvestigationCount = useMemo(
    () => reportCounts ? (reportCounts.UNDER_REVIEW ?? 0) + (reportCounts.IN_PROGRESS ?? 0) : reports.filter((r) => !r.disposition && ['UNDER_REVIEW', 'IN_PROGRESS'].includes(r.status)).length,
    [reports, reportCounts]
  );

  const resolutionRatePct = reportMetrics.total > 0 ? Math.round((reportMetrics.resolved / reportMetrics.total) * 1000) / 10 : null;

  const pendingClaims = useMemo(
    () =>
      claims
        .filter((c) => c.status === 'PENDING')
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()),
    [claims]
  );

  const recentCompletedActivity = useMemo(() => {
    const recentReports = reports
      .filter((r) => r.status === 'RESOLVED' || r.status === 'REJECTED')
      .map((r) => ({
        id: `rep-${r.id}`,
        title: r.title,
        meta: `${r.status === 'RESOLVED' ? 'Resolved' : 'Rejected'} · ${r.location_text}`,
        date: r.updated_at || r.created_at,
        kind: 'REPORT' as const,
      }));
    const recentClaims = claims
      .filter((c) => c.status === 'APPROVED' || c.status === 'REJECTED')
      .map((c) => ({
        id: `clm-${c.id}`,
        title: c.activity_title,
        meta: `${c.status === 'APPROVED' ? 'Approved' : 'Rejected'} · ${c.resident_name}`,
        date: c.reviewed_at || c.created_at,
        kind: 'CLAIM' as const,
      }));
    return [...recentReports, ...recentClaims]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
  }, [reports, claims]);

  const activeAdvisories = useMemo(
    () => advisories.filter((a) => a.is_active),
    [advisories]
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        badge={isAdmin ? 'Barangay Sabang Governance' : 'Barangay Sabang Staff Portal'}
        subtitleTag={isAdmin ? 'Barangay Administrator' : 'Barangay Staff Operations'}
        icon={Activity}
        title={isAdmin ? 'Administrative Command Overview' : 'Staff Operations Overview'}
        description="Monitor unresolved community waste reports, verify resident participation claims, and coordinate Barangay Sabang service schedules."
        summaryPills={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              {submittedReportsCount} awaiting triage
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
              <span className="h-2 w-2 rounded-full bg-[#b6f23a]" />
              {resolutionRatePct !== null ? `${resolutionRatePct}% resolved` : 'No reports yet'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
              {pendingTotal ?? pendingClaims.length} pending claims
            </span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => loadAdminMetrics()}
              disabled={loading}
              className={ADMIN_BTN_GHOST_LIGHT}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Data
            </button>
            <Link href={`${basePath}/reports?status=SUBMITTED`} className={ADMIN_BTN_LIME}>
              <FileCheck2 className="h-4 w-4" />
              Open Triage Queue
            </Link>
          </>
        }
      />

      {/* 4 Primary Operational KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminKpiCard
          label="Needs Triage"
          value={
            loading && reports.length === 0 ? (
              <SkeletonBlock className="mt-1 h-8 w-14 rounded-xl" />
            ) : (
              submittedReportsCount
            )
          }
          hint={
            loading && reports.length === 0
              ? 'Checking incoming reports…'
              : submittedReportsCount > 0
              ? 'Requires initial review'
              : 'Triage queue clear'
          }
          icon={AlertTriangle}
          tone="rose"
          pulseDot={submittedReportsCount > 0}
          href={`${basePath}/reports?status=SUBMITTED`}
        />
        <AdminKpiCard
          label="Active Investigation"
          value={
            loading && reports.length === 0 ? (
              <SkeletonBlock className="mt-1 h-8 w-14 rounded-xl" />
            ) : (
              activeInvestigationCount
            )
          }
          hint={
            loading && reports.length === 0
              ? 'Loading report volume…'
              : `${reportMetrics.total} valid reports logged`
          }
          icon={FileCheck2}
          tone="sky"
          href={`${basePath}/reports?status=IN_PROGRESS`}
        />
        <AdminKpiCard
          label="Claims to Verify"
          value={
            loading && claims.length === 0 ? (
              <SkeletonBlock className="mt-1 h-8 w-14 rounded-xl" />
            ) : (
              (pendingTotal ?? pendingClaims.length)
            )
          }
          hint={
            loading && claims.length === 0
              ? 'Checking participation queue…'
              : pendingClaims.length > 0
              ? 'Awaiting staff verification'
              : 'All claims reviewed'
          }
          icon={Award}
          tone="amber"
          href={`${basePath}/participation?status=PENDING`}
        />
        <AdminKpiCard
          label="Schedules & Advisories"
          value={
            loading && schedules.length === 0 && advisories.length === 0 ? (
              <SkeletonBlock className="mt-1 h-8 w-14 rounded-xl" />
            ) : (
              activeAdvisories.length
            )
          }
          hint={
            loading && schedules.length === 0
              ? 'Loading pickup slots…'
              : `${schedules.filter((s) => s.is_active).length} active weekly pickup slots`
          }
          icon={CalendarDays}
          tone="emerald"
          href={`${basePath}/schedules`}
        />
      </div>

      {/* Role-Specific Operational Spotlight */}
      {isAdmin ? (
        <div className={`${ADMIN_SURFACE} p-5 sm:p-6`}>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 border border-emerald-200">
                  Executive Governance Controls
                </span>
                <span className="text-[11px] font-medium text-slate-500">
                  {announcementTotal ?? announcements.length} published notices
                </span>
              </div>
              <h2 className={`${ADMIN_DISPLAY} text-lg font-extrabold text-slate-900`}>
                Analytics, Schedules &amp; Access Oversight
              </h2>
              <p className="text-xs text-slate-600 max-w-2xl">
                Review OLS report count forecasts, chronological model validation, rule-based advisories, collection timetables, and barangay user accounts.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <Link href="/admin/analytics" className={ADMIN_BTN_PRIMARY}>
                <BarChart3 className="h-4 w-4" />
                Open Analytics
              </Link>
              <Link href="/admin/schedules" className={ADMIN_BTN_SECONDARY}>
                <CalendarDays className="h-3.5 w-3.5" />
                Manage Schedules
              </Link>
              <Link href="/admin/users" className={ADMIN_BTN_SECONDARY}>
                <Users className="h-3.5 w-3.5" />
                User Directory
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className={`${ADMIN_SURFACE} bg-gradient-to-br from-white via-emerald-50/35 to-lime-50/30 p-5 sm:p-6`}>
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-900 border border-emerald-300/60">
                  <Sparkles className="h-3 w-3 text-emerald-700" />
                  Staff Full Edit Access
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {awarenessItems.filter((i) => i.isPublished !== false).length} published guides &bull;{' '}
                  {awarenessItems.filter((i) => i.type === 'video').length} videos
                </span>
              </div>
              <h2 className={`${ADMIN_DISPLAY} flex items-center gap-2 text-lg font-extrabold text-slate-900`}>
                <BookOpen className="h-5 w-5 text-emerald-800" />
                Awareness Hub &amp; Community Education
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Curate waste segregation guides, RA 9003 materials, composting resources, and instructional videos synced to residents.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <Link href={`${basePath}/awareness`} className={ADMIN_BTN_PRIMARY}>
                <BookOpen className="h-4 w-4" />
                Manage Awareness Hub
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Actionable Queues Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: Immediate Actionable Review Queue (Unresolved Only) */}
        <section className={`${ADMIN_SURFACE} p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-rose-50 text-rose-700">
                <FileCheck2 className="h-4 w-4" />
              </span>
              <div>
                <h2 className={`${ADMIN_DISPLAY} text-sm font-extrabold text-slate-900`}>
                  Immediate Review Queue
                </h2>
                <p className="text-[11px] text-slate-500">
                  Prioritizing pending &amp; active reports ({submittedReportsCount + activeInvestigationCount} open)
                </p>
              </div>
            </div>
            <Link
              href={`${basePath}/reports?status=SUBMITTED`}
              className="inline-flex items-center text-xs font-bold text-emerald-800 hover:underline"
            >
              View Queue <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
            </Link>
          </div>

          {loading && reports.length === 0 ? (
            <div role="status" aria-label="Loading triage queue" className="space-y-2.5">
              <span className="sr-only">Loading immediate review queue...</span>
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="rounded-2xl border border-slate-100 bg-[#f8fbf9] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SkeletonBlock className="h-3.5 w-32 rounded-lg" />
                    <SkeletonBlock className="h-5 w-20 rounded-full" />
                  </div>
                  <SkeletonBlock className="h-4 w-3/4 rounded-lg" />
                  <SkeletonBlock className="h-3 w-1/2 rounded-lg" />
                </div>
              ))}
            </div>
          ) : actionableReports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-emerald-200 bg-emerald-50/40 py-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-600" />
              <p className="text-xs font-bold text-emerald-950">Triage queue cleared</p>
              <p className="text-[11px] text-emerald-800/75 mt-0.5">
                All submitted reports have reached resolution or closure.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {actionableReports.slice(0, 4).map((report) => {
                const badge = REPORT_STATUS_BADGES[report.status] || REPORT_STATUS_BADGES.SUBMITTED;
                return (
                  <Link
                    key={report.id}
                    href={`${basePath}/reports?status=${report.status}`}
                    className="block rounded-2xl border border-slate-200/80 bg-[#f8fbf9] p-3.5 transition-colors hover:border-emerald-700/30 hover:bg-emerald-50/40 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono font-bold text-slate-400">
                          REP-{report.id.toString().padStart(4, '0')} &bull; {report.category.replace(/_/g, ' ')}
                        </span>
                        <h3 className="text-xs font-bold text-slate-900 truncate">{report.title}</h3>
                      </div>
                      <span
                        className={`flex-shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badge.badge}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                      <span className="inline-flex items-center gap-1 truncate max-w-[260px]">
                        <MapPin className="h-3 w-3 text-slate-400 flex-shrink-0" />
                        <span className="truncate">
                          {report.incident_location
                            ? `${report.incident_location} · ${report.location_text}`
                            : report.location_text}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 flex-shrink-0">
                        <Clock className="h-3 w-3 text-slate-400" />
                        {new Date(report.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Pending Claims Verification Queue (PENDING Only) */}
        <section className={`${ADMIN_SURFACE} p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 text-amber-700">
                <Award className="h-4 w-4" />
              </span>
              <div>
                <h2 className={`${ADMIN_DISPLAY} text-sm font-extrabold text-slate-900`}>
                  SAB-Points Claims to Verify
                </h2>
                <p className="text-[11px] text-slate-500">
                  Pending resident claims awaiting review ({pendingTotal ?? pendingClaims.length})
                </p>
              </div>
            </div>
            <Link
              href={`${basePath}/participation?status=PENDING`}
              className="inline-flex items-center text-xs font-bold text-emerald-800 hover:underline"
            >
              Verify Queue <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
            </Link>
          </div>

          {loading && claims.length === 0 ? (
            <div role="status" aria-label="Loading participation claims" className="space-y-2.5">
              <span className="sr-only">Loading pending claims...</span>
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="rounded-2xl border border-slate-100 bg-[#f8fbf9] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SkeletonBlock className="h-5 w-24 rounded-full" />
                    <SkeletonBlock className="h-5 w-16 rounded-full" />
                  </div>
                  <SkeletonBlock className="h-4 w-2/3 rounded-lg" />
                  <SkeletonBlock className="h-3 w-1/2 rounded-lg" />
                </div>
              ))}
            </div>
          ) : pendingClaims.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-emerald-200 bg-emerald-50/40 py-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-600" />
              <p className="text-xs font-bold text-emerald-950">All claims verified</p>
              <p className="text-[11px] text-emerald-800/75 mt-0.5">
                No pending resident participation submissions right now.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingClaims.slice(0, 4).map((claim) => (
                <Link
                  key={claim.id}
                  href={`${basePath}/participation?status=PENDING`}
                  className="block rounded-2xl border border-slate-200/80 bg-[#f8fbf9] p-3.5 transition-colors hover:border-emerald-700/30 hover:bg-emerald-50/40 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {claim.activity_type === 'SEGREGATION'
                        ? '25 pts fixed'
                        : `+${claim.points_requested} pts requested`}
                    </span>
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      PENDING
                    </span>
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 truncate">{claim.activity_title}</h3>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span className="truncate">Resident: {claim.resident_name}</span>
                    <span className="flex-shrink-0">{new Date(claim.created_at).toLocaleDateString()}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Recent Completed Activity + Active Advisories & Quick Actions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className={`${ADMIN_SURFACE} lg:col-span-2 p-5 sm:p-6 space-y-3.5`}>
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className={`${ADMIN_DISPLAY} text-sm font-extrabold text-slate-900`}>
              Recent Completed Decisions &amp; Activity
            </h2>
            <span className="text-[11px] font-medium text-slate-400">Separated from open queues</span>
          </div>

          {loading && reports.length === 0 && claims.length === 0 ? (
            <div className="space-y-3 py-2">
              {[1, 2, 3].map((item) => (
                <div key={item} className="flex items-center justify-between gap-3 py-1">
                  <div className="space-y-1.5 flex-1">
                    <SkeletonBlock className="h-3.5 w-2/3 rounded-lg" />
                    <SkeletonBlock className="h-3 w-1/3 rounded-lg" />
                  </div>
                  <SkeletonBlock className="h-3.5 w-16 rounded-lg" />
                </div>
              ))}
            </div>
          ) : recentCompletedActivity.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No completed report resolutions or reviewed claims recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {recentCompletedActivity.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 truncate">{item.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{item.meta}</p>
                  </div>
                  <span className="flex-shrink-0 font-mono text-[11px] text-slate-400">
                    {new Date(item.date).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${ADMIN_SURFACE} p-5 sm:p-6 space-y-3.5`}>
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className={`${ADMIN_DISPLAY} text-sm font-extrabold text-slate-900`}>
              Active Advisories &amp; Shortcuts
            </h2>
            <Link href={`${basePath}/announcements`} className="text-xs font-bold text-emerald-800 hover:underline">
              Bulletins
            </Link>
          </div>

          {activeAdvisories.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
              No active delay or route change advisories. Regular collection timetables apply.
            </p>
          ) : (
            <div className="space-y-2">
              {activeAdvisories.slice(0, 2).map((adv) => (
                <div
                  key={adv.id}
                  className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950"
                >
                  <p className="font-bold truncate">{adv.title}</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    {adv.area_name || 'All Barangay'} &bull; Effective {adv.effective_date}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 pt-1">
            <Link href={`${basePath}/announcements`} className={ADMIN_BTN_SECONDARY}>
              <Megaphone className="h-3.5 w-3.5 text-emerald-700" />
              Publish Barangay Notice
            </Link>
            <Link href={`${basePath}/analytics`} className={ADMIN_BTN_SECONDARY}>
              <BarChart3 className="h-3.5 w-3.5 text-emerald-700" />
              View Business Analytics
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
