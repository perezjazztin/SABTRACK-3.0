'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getPersonnelBasePath } from '@/lib/portal-routes';
import { useDebouncedSearch, usePagedListing } from '@/lib/pagination';
import { Pagination } from '@/components/ui/Pagination';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  User,
  Search,
  ZoomIn,
  X,
} from 'lucide-react';
import { getAllReports, getScheduleAreas, updateReportStatus, resolveImageUrl, type AreaItem } from '@/lib/api-client';
import { formatIncidentAreaLabel } from '@/lib/sabang-locations';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { PortalNavigationSkeleton, SkeletonCardList } from '@/components/ui/SystemStates';
import { useOptionalNotifications } from '@/lib/notification-context';
import { useAuth } from '@/lib/auth-context';
import { MarkAllReadButton, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import { WasteReport, ReportCategory, ReportStatus } from '@/types/reports';
import { PhotoZoomModal } from '@/components/PhotoZoomModal';
import { EvidenceThumbnail } from '@/components/EvidenceThumbnail';
import { ReportActionDialog, ReportActionMenu, type ReportAction } from '@/components/ReportActions';
import {
  ADMIN_BTN_GHOST_LIGHT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_DISPLAY,
  ADMIN_INPUT,
  ADMIN_SELECT,
  ADMIN_SURFACE,
  AdminFeedbackBanner,
  AdminKpiCard,
  AdminModal,
  AdminPageHeader,
} from '@/components/admin/AdminUI';

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  UNCOLLECTED_GARBAGE: 'Uncollected Garbage',
  ILLEGAL_DUMPING: 'Illegal Dumping',
  IMPROPER_SEGREGATION: 'Improper Segregation',
  HAZARDOUS_WASTE: 'Hazardous Waste',
  OVERFLOWING_BIN: 'Overflowing Bin',
  OTHER: 'Other Concern',
};

const STATUS_CONFIG: Record<
  ReportStatus,
  { label: string; badgeClass: string; icon: React.ElementType }
> = {
  SUBMITTED: {
    label: 'Submitted',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: Clock,
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertCircle,
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: RefreshCw,
  },
  RESOLVED: {
    label: 'Resolved',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2,
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    icon: ShieldAlert,
  },
};

function AdminReportsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const basePath = getPersonnelBasePath(pathname);
  const { user } = useAuth();
  const canArchive = basePath === '/admin' && user?.role === 'BARANGAY_ADMIN';

  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>('ALL');
  const [serviceAreas, setServiceAreas] = useState<AreaItem[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [dispositionAction, setDispositionAction] = useState<{ report: WasteReport; action: ReportAction } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'urgent' | 'newest' | 'oldest'>('urgent');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const queryStatus = searchParams?.get('status');
  useEffect(() => {
    if (queryStatus) {
      setSelectedStatus(queryStatus.toUpperCase());
    }
  }, [queryStatus]);

  const handleStatusFilterChange = (status: string) => {
    setSelectedStatus(status);
    const url = status === 'ALL' ? `${basePath}/reports` : `${basePath}/reports?status=${status}`;
    router.replace(url, { scroll: false });
  };

  const [editingReport, setEditingReport] = useState<WasteReport | null>(null);
  const [newStatus, setNewStatus] = useState<ReportStatus>('UNDER_REVIEW');
  const [remarks, setRemarks] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<{
    url: string;
    title: string;
    reportId: number | string;
    sample: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    getScheduleAreas()
      .then((items) => {
        if (active && Array.isArray(items)) setServiceAreas(items);
      })
      .catch(() => {
        // Optional filter metadata; queue remains functional even if areas lookup fails.
      });
    return () => {
      active = false;
    };
  }, []);

  const search = useDebouncedSearch(searchQuery);
  const loadReports = useCallback((page: number, pageSize: number) => getAllReports({
    status: selectedStatus === 'ALL' ? undefined : selectedStatus,
    category: selectedCategory === 'ALL' ? undefined : selectedCategory,
    areaId: selectedAreaFilter !== 'ALL' && selectedAreaFilter !== 'UNASSIGNED' ? Number(selectedAreaFilter) : undefined,
    unassignedArea: selectedAreaFilter === 'UNASSIGNED',
    scope: canArchive && showInactive ? 'inactive' : undefined,
    search: search || undefined,
    sort: sortBy,
    page,
    pageSize,
  }), [selectedStatus, selectedCategory, selectedAreaFilter, canArchive, showInactive, search, sortBy]);
  const { data, loading, error, refresh: fetchReports, controls } = usePagedListing(
    loadReports, JSON.stringify([selectedStatus, selectedCategory, selectedAreaFilter, canArchive, showInactive, search, sortBy])
  );
  const reports = data?.items ?? [];
  useRealtimeSync(() => fetchReports(true), { entity: 'reports' });

  const openUpdateModal = (report: WasteReport) => {
    setEditingReport(report);
    setNewStatus(report.status === 'SUBMITTED' ? 'UNDER_REVIEW' : report.status);
    setRemarks('');
    setAdminNotes(report.admin_notes || '');
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReport) return;

    setUpdating(true);
    setMessage(null);

    try {
      const updated = await updateReportStatus(editingReport.id, {
        status: newStatus,
        remarks: remarks.trim() || undefined,
        admin_notes: adminNotes.trim() || undefined,
      });

      void fetchReports();
      setMessage({
        type: 'success',
        text: `Report #${updated.id} updated to ${updated.status}. Audit history recorded.`,
      });
      setEditingReport(null);
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : 'Failed to update report';
      setMessage({ type: 'error', text: errMessage });
    } finally {
      setUpdating(false);
    }
  };

  const { isEntityUnread, markEntityRead } = useOptionalNotifications();

  const statusCount = (status: ReportStatus) => data?.status_counts
    ? data.status_counts[status] ?? 0
    : reports.filter((report) => report.status === status).length;
  const totalCount = data?.status_counts
    ? Object.values(data.status_counts).reduce((sum, count) => sum + count, 0)
    : data?.total ?? 0;
  const submittedCount = statusCount('SUBMITTED');
  const reviewCount = statusCount('UNDER_REVIEW');
  const inProgressCount = statusCount('IN_PROGRESS');
  const resolvedCount = statusCount('RESOLVED');
  const visibleReports = reports;

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      requiredPermission="reports:review"
      moduleName="Incident Reports & Verification Queue"
    >
      <div className="space-y-6">
      <AdminPageHeader
        badge="Operations Triage"
        subtitleTag="Incident Review & Dispatch"
        icon={FileText}
        title="Barangay Waste Incident Queue"
        description="Review citizen waste complaints, inspect evidence photos, update resolution stages, and maintain an immutable audit trail."
        summaryPills={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              {submittedCount} submitted
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
              <span className="h-2 w-2 rounded-full bg-[#b6f23a]" />
              {resolvedCount} resolved
            </span>
          </>
        }
        actions={
          <>
            <MarkAllReadButton
              module="reports"
              className="border-white/25 bg-white/15 text-white hover:bg-[#b6f23a] hover:text-emerald-950"
            />
            <button
              type="button"
              onClick={() => fetchReports()}
              disabled={loading}
              className={ADMIN_BTN_GHOST_LIGHT}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Queue
            </button>
          </>
        }
      />

      {message && (
        <AdminFeedbackBanner
          type={message.type}
          text={message.text}
          onDismiss={() => setMessage(null)}
        />
      )}

      {/* 5 Concise KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <AdminKpiCard label="In Scope" value={totalCount} icon={FileText} tone="slate" />
        <AdminKpiCard label="New Submitted" value={submittedCount} icon={Clock} tone="rose" />
        <AdminKpiCard label="Under Review" value={reviewCount} icon={AlertCircle} tone="amber" />
        <AdminKpiCard label="In Progress" value={inProgressCount} icon={RefreshCw} tone="sky" />
        <AdminKpiCard label="Resolved" value={resolvedCount} icon={CheckCircle2} tone="emerald" />
      </div>

      {/* Unified Search, Filter & Sort Toolbar */}
      <div className={`${ADMIN_SURFACE} p-4 space-y-3`}>
        <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="relative w-full 2xl:max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery} maxLength={200}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search report title, street/area, landmark, resident, or #ID..."
              aria-label="Search waste reports"
              className={`${ADMIN_INPUT} pl-10 pr-8`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {canArchive && (
              <select aria-label="Report queue" value={showInactive ? 'inactive' : 'active'} onChange={(event) => setShowInactive(event.target.value === 'inactive')} className={ADMIN_SELECT}>
                <option value="active">Active reports</option>
                <option value="inactive">Archived and withdrawn</option>
              </select>
            )}
            <select
              aria-label="Filter by report status"
              value={selectedStatus}
              onChange={(e) => handleStatusFilterChange(e.target.value)}
              className={ADMIN_SELECT}
            >
              <option value="ALL">All Statuses</option>
              <option value="SUBMITTED">Submitted Only</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="REJECTED">Rejected</option>
            </select>

            <select
              aria-label="Filter by waste category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className={ADMIN_SELECT}
            >
              <option value="ALL">All Categories</option>
              <option value="UNCOLLECTED_GARBAGE">Uncollected Garbage</option>
              <option value="ILLEGAL_DUMPING">Illegal Dumping</option>
              <option value="IMPROPER_SEGREGATION">Improper Segregation</option>
              <option value="HAZARDOUS_WASTE">Hazardous Waste</option>
              <option value="OVERFLOWING_BIN">Overflowing Bin</option>
              <option value="OTHER">Other</option>
            </select>

            <select
              aria-label="Filter by service area"
              value={selectedAreaFilter}
              onChange={(e) => setSelectedAreaFilter(e.target.value)}
              className={ADMIN_SELECT}
            >
              <option value="ALL">All Service Areas</option>
              {serviceAreas.map((area) => (
                <option key={area.id} value={String(area.id)}>
                  {area.name}
                </option>
              ))}
              <option value="UNASSIGNED">Unassigned / Other Barangay Location</option>
            </select>

            <select
              aria-label="Sort reports"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'urgent' | 'newest' | 'oldest')}
              className={ADMIN_SELECT}
            >
              <option value="urgent">Priority: Urgent Triage First</option>
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
            </select>

            <span className="ml-auto font-mono text-[11px] font-semibold text-slate-500 pl-2">
              {visibleReports.length} shown
            </span>
          </div>
        </div>
      </div>

      {/* Reports Queue */}
      {error ? (
        <div role="alert" className={`${ADMIN_SURFACE} space-y-2 p-5`}>
          <p>{error}</p>
          <button type="button" onClick={() => fetchReports()} className={ADMIN_BTN_SECONDARY}>Try again</button>
        </div>
      ) : loading && reports.length === 0 ? (
        <SkeletonCardList count={3} />
      ) : visibleReports.length === 0 ? (
        <div className={`${ADMIN_SURFACE} p-12 text-center space-y-2`}>
          <FileText className="mx-auto h-7 w-7 text-slate-300" />
          <p className="text-xs font-bold text-slate-700">No reports match your active filters.</p>
          <p className="text-[11px] text-slate-500">Try clearing the search query or switching status filter.</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleReports.map((report) => {
            const statusMeta = STATUS_CONFIG[report.status] || STATUS_CONFIG.SUBMITTED;
            const StatusIcon = statusMeta.icon;
            const isExpanded = expandedId === report.id;
            const unread = isEntityUnread('report', report.id);
            const sample = report.is_demo_data && Boolean(report.photo_url?.startsWith('/api/v1/uploads/demo-report-'));
            const openReportPhoto = () => {
              setZoomedPhoto({
                url: resolveImageUrl(report.photo_url),
                title: report.title,
                reportId: report.id,
                sample,
              });
              void markEntityRead('report', report.id);
            };

            return (
              <article
                key={report.id}
                className={`${ADMIN_SURFACE} overflow-hidden transition-all ${
                  unread ? 'ring-2 ring-[#b6f23a] border-[#84cc16]' : ''
                }`}
              >
                <div className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 border border-emerald-200/70">
                          {CATEGORY_LABELS[report.category] || report.category}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          #{report.id} &bull; {new Date(report.created_at).toLocaleString()}
                        </span>
                        {unread && <UnreadDotPill label="New" />}
                      </div>
                      <h3 className={`${ADMIN_DISPLAY} mt-1.5 text-base font-extrabold text-slate-900`}>
                        {report.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold ${statusMeta.badgeClass}`}
                      >
                        <StatusIcon className="mr-1.5 h-3.5 w-3.5" />
                        {statusMeta.label}
                      </span>
                      {report.disposition && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">{report.disposition === 'ARCHIVED' ? 'Archived' : 'Withdrawn'}</span>}
                      <ReportActionMenu reportId={report.id} actions={report.disposition
                        ? (canArchive && report.disposition === 'ARCHIVED' ? [{ label: 'Restore report', onClick: () => setDispositionAction({ report, action: 'restore' }) }] : [])
                        : [
                            { label: 'Update Status', onClick: () => { void markEntityRead('report', report.id); openUpdateModal(report); } },
                            ...(canArchive ? [
                              { label: 'Mark as duplicate', destructive: true, onClick: () => setDispositionAction({ report, action: 'duplicate' }) },
                              { label: 'Archive report', destructive: true, onClick: () => setDispositionAction({ report, action: 'archive' }) },
                            ] : []),
                          ]} />
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600">{report.description}</p>
                  {report.disposition_reason && (
                    <p className="text-xs text-slate-600">
                      {report.disposition_reason.toLowerCase().replaceAll('_', ' ')}
                      {report.duplicate_of_id ? ` · Original report #${report.duplicate_of_id}` : ''}
                      {report.disposition_at ? ` · ${new Date(report.disposition_at).toLocaleString()}` : ''}
                    </p>
                  )}

                  {report.photo_url ? (
                    <div>
                      <button
                        type="button"
                        onClick={openReportPhoto}
                        title="Zoom in on evidence photo"
                        className="group inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#f6faf7] p-1.5 pr-3 text-left transition-colors hover:border-emerald-700/30 hover:bg-emerald-50/60"
                      >
                        <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                          <EvidenceThumbnail src={resolveImageUrl(report.photo_url)} alt={`Photo evidence for report #${report.id}`} />
                        </div>
                        <div>
                          <div className="flex items-center text-xs font-bold text-slate-800 group-hover:text-emerald-900">
                            <ZoomIn className="mr-1 h-3.5 w-3.5 text-emerald-700" />
                            View Evidence Photo
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {sample ? 'Sample evidence' : 'RA 10173 Sanitized'} &bull; Click to inspect
                          </span>
                        </div>
                      </button>
                    </div>
                  ) : <p className="text-xs text-slate-500">Evidence photo unavailable</p>}

                  <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                    <span className="inline-flex items-center font-medium text-slate-700">
                      <User className="mr-1.5 h-3.5 w-3.5 text-slate-400" />
                      Complainant: {report.resident_name}
                    </span>
                    {(() => {
                      const areaLabel = formatIncidentAreaLabel(report.incident_location, report.area_name);
                      return (
                        <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                          {areaLabel && (
                            <span className="inline-flex items-center font-semibold text-slate-700">
                              <MapPin className="mr-1.5 h-3.5 w-3.5 text-emerald-700" />
                              Incident area: {areaLabel}
                            </span>
                          )}
                          <span className="inline-flex items-center text-slate-600">
                            {!areaLabel && <MapPin className="mr-1.5 h-3.5 w-3.5 text-slate-400" />}
                            {areaLabel ? `Specific location: ${report.location_text}` : report.location_text}
                          </span>
                        </div>
                      );
                    })()}
                    {report.admin_notes && (
                      <span className="inline-flex items-center rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-900">
                        Internal Note: {report.admin_notes}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const nextExpanded = isExpanded ? null : report.id;
                          setExpandedId(nextExpanded);
                          if (nextExpanded !== null) {
                            void markEntityRead('report', report.id);
                          }
                        }}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center text-xs font-bold text-emerald-800 hover:text-emerald-950"
                      >
                        {isExpanded ? (
                          <>
                            Hide Audit Timeline <ChevronUp className="ml-1 h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            View Audit Timeline ({report.status_history?.length || 1}){' '}
                            <ChevronDown className="ml-1 h-3.5 w-3.5" />
                          </>
                        )}
                      </button>

                      {unread && (
                        <button
                          type="button"
                          onClick={() => void markEntityRead('report', report.id)}
                          className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 hover:bg-[#b6f23a]/35"
                        >
                          Mark as read
                        </button>
                      )}
                    </div>

                    {report.photo_url && (
                      <button
                        type="button"
                        onClick={openReportPhoto}
                        className="inline-flex items-center text-xs font-semibold text-slate-500 hover:text-emerald-800 hover:underline"
                      >
                        <ZoomIn className="mr-1 h-3.5 w-3.5" /> View Photo Evidence
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-[#f6faf7] p-5 space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                      Immutable Status Transition History
                    </h4>
                    <div className="ml-2 space-y-3 border-l-2 border-emerald-700/25 pl-4">
                      {report.status_history?.map((h, idx) => (
                        <div key={h.id || idx} className="relative space-y-0.5 text-xs">
                          <div className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#0b5d3f]" />
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-800">{h.action ?? h.new_status}</span>
                            <span className="text-[10px] text-slate-500">
                              by {h.changed_by_name} ({h.changed_by_role})
                            </span>
                            <span className="text-[10px] text-slate-400">
                              &bull; {new Date(h.created_at).toLocaleString()}
                            </span>
                          </div>
                          {h.remarks && (
                            <p className="mt-1 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-700">
                              &ldquo;{h.remarks}&rdquo;
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Pagination {...controls} total={error ? 0 : data?.total ?? 0} label="reports" />

      {/* Status Update Modal */}
      <AdminModal
        isOpen={Boolean(editingReport)}
        onClose={() => setEditingReport(null)}
        title={editingReport ? `Update Report #${editingReport.id} Status` : ''}
        subtitle="Status changes write an immutable audit entry and notify the reporting resident."
        icon={FileText}
      >
        {editingReport && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-[#f6faf7] p-3 text-xs space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Incident Title</span>
              <p className="font-bold text-slate-900">{editingReport.title}</p>
              <p className="text-[11px] text-slate-600">
                Current Status:{' '}
                <strong className="text-emerald-800">{editingReport.status}</strong>
              </p>
            </div>

            <form onSubmit={handleUpdateStatus} className="space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Transition to New Status *
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as ReportStatus)}
                  className={`${ADMIN_SELECT} w-full py-2.5`}
                  required
                >
                  <option value="UNDER_REVIEW">UNDER_REVIEW (Assigned for verification)</option>
                  <option value="IN_PROGRESS">IN_PROGRESS (Crew dispatched / cleanup active)</option>
                  <option value="RESOLVED">RESOLVED (Waste cleared and verified)</option>
                  <option value="REJECTED">REJECTED (Invalid or out of barangay jurisdiction)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Official Status Remarks (Visible to Resident) *
                </label>
                <textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Sanitation crew dispatched. Waste cleared and inspected."
                  rows={2}
                  className={ADMIN_INPUT}
                  required
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Internal Administrative Notes (Staff Only)
                </label>
                <input
                  type="text"
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="e.g. Assigned to Eco-Patrol team."
                  className={ADMIN_INPUT}
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingReport(null)}
                  className={ADMIN_BTN_SECONDARY}
                >
                  Cancel
                </button>
                <button type="submit" disabled={updating} className={ADMIN_BTN_PRIMARY}>
                  {updating ? 'Saving...' : 'Confirm Status Change'}
                </button>
              </div>
            </form>
          </div>
        )}
      </AdminModal>

      {dispositionAction && (
        <ReportActionDialog
          key={`${dispositionAction.report.id}-${dispositionAction.action}`}
          report={dispositionAction.report} action={dispositionAction.action} onClose={() => setDispositionAction(null)}
          onSaved={(updated) => {
            setDispositionAction(null);
            setMessage({ type: 'success', text: `Report #${updated.id} ${updated.disposition ? 'archived' : 'restored'}.` });
            void fetchReports();
          }}
        />
      )}

      {zoomedPhoto && (
        <PhotoZoomModal
          isOpen={!!zoomedPhoto}
          onClose={() => setZoomedPhoto(null)}
          imageUrl={zoomedPhoto.url}
          title={zoomedPhoto.title}
          sample={zoomedPhoto.sample}
          subtitle={`Incident #${zoomedPhoto.reportId} Photo Evidence`}
          altText={`Photo evidence for incident #${zoomedPhoto.reportId}`}
        />
      )}
      </div>
    </ProtectedRoute>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton
          mode="content"
          label="Loading Barangay Incident Queue..."
        />
      }
    >
      <AdminReportsContent />
    </Suspense>
  );
}
