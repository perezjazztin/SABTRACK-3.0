'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bricolage_Grotesque } from 'next/font/google';
import { usePagedListing } from '@/lib/pagination';
import { Pagination } from '@/components/ui/Pagination';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import { useOptionalAuth } from '@/lib/auth-context';
import {
  OTHER_SABANG_LOCATION,
  SABANG_LOCATION_GROUPS,
  SABANG_LOCATIONS,
  findSabangLocation,
  formatIncidentAreaLabel,
  formatLocationOptionLabel,
  resolveResidentSavedLocation,
} from '@/lib/sabang-locations';
import {
  AlertCircle, Check, CheckCircle2, Clock, FileText, MapPin, Plus, Send,
  ShieldAlert, ChevronDown, RefreshCw, ZoomIn, X,
} from 'lucide-react';
import { createReport, editReport, getMyReports, resolveImageUrl } from '@/lib/api-client';
import { useOptionalNotifications } from '@/lib/notification-context';
import { MarkAllReadButton, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import { WasteReport, ReportCategory, ReportStatus } from '@/types/reports';
import { ImageUpload } from '@/components/ImageUpload';
import { PhotoZoomModal } from '@/components/PhotoZoomModal';
import { EvidenceThumbnail } from '@/components/EvidenceThumbnail';
import { ReportActionDialog, ReportActionMenu } from '@/components/ReportActions';
import { EmptyState, PortalNavigationSkeleton, SkeletonCardList } from '@/components/ui/SystemStates';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';
const CARD =
  'rounded-3xl border border-white bg-white/95 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.35)] ring-1 ring-emerald-900/5';

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  UNCOLLECTED_GARBAGE: 'Uncollected garbage',
  ILLEGAL_DUMPING: 'Illegal dumping',
  IMPROPER_SEGREGATION: 'Improper segregation',
  HAZARDOUS_WASTE: 'Hazardous waste',
  OVERFLOWING_BIN: 'Overflowing bin',
  OTHER: 'Other concern',
};

const STATUS_CONFIG: Record<ReportStatus, { label: string; badgeClass: string; icon: React.ElementType }> = {
  SUBMITTED: { label: 'Submitted', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', icon: Clock },
  UNDER_REVIEW: { label: 'Under review', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200', icon: AlertCircle },
  IN_PROGRESS: { label: 'In progress', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200', icon: RefreshCw },
  RESOLVED: { label: 'Resolved', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  REJECTED: { label: 'Rejected', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', icon: ShieldAlert },
};

// Resident portal page for submitting waste incident reports and tracking resolution status.
function ResidentReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // State variables for submitted reports list, modal toggle, and filter criteria.
const FLOW: { key: ReportStatus; label: string }[] = [
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'UNDER_REVIEW', label: 'Reviewed' },
  { key: 'IN_PROGRESS', label: 'In progress' },
  { key: 'RESOLVED', label: 'Resolved' },
];

const FILTERS: { key: string; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'UNDER_REVIEW', label: 'Under review' },
  { key: 'IN_PROGRESS', label: 'In progress' },
  { key: 'RESOLVED', label: 'Resolved' },
  { key: 'REJECTED', label: 'Rejected' },
];

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const statusLabel = (s: string) => STATUS_CONFIG[s as ReportStatus]?.label ?? (s.charAt(0) + s.slice(1).toLowerCase());

function StatusBadge({ status, className = '' }: { status: ReportStatus; className?: string }) {
  const meta = STATUS_CONFIG[status] || STATUS_CONFIG.SUBMITTED;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-bold ${meta.badgeClass} ${className}`}>
      <Icon className="mr-1.5 h-3.5 w-3.5" />
      {meta.label}
    </span>
  );
}

// Four-step tracker: labels on desktop, numbers only on small screens.
function ProgressTrack({ status }: { status: ReportStatus }) {
  if (status === 'REJECTED') {
    return (
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
        <ShieldAlert className="h-3.5 w-3.5 flex-shrink-0" />
        This report was not accepted. See the official note for the reason.
      </p>
    );
  }
  const current = Math.max(0, FLOW.findIndex((f) => f.key === status));
  return (
    <ol className="flex w-full items-center" aria-label={`Progress: ${statusLabel(status)}`}>
      {FLOW.map((step, i) => {
        const done = i < current || status === 'RESOLVED';
        const active = i === current && status !== 'RESOLVED';
        return (
          <li key={step.key} className={`flex items-center ${i < FLOW.length - 1 ? 'flex-1' : ''}`}>
            <span className="flex items-center gap-1.5">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  done ? 'bg-emerald-600 text-white'
                    : active ? 'bg-[#b6f23a] text-[#082f23] ring-4 ring-[#b6f23a]/30'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {done ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
              </span>
              <span className={`hidden text-xs sm:inline ${done || active ? 'font-semibold text-slate-700' : 'text-slate-400'}`}>
                {step.label}
              </span>
            </span>
            {i < FLOW.length - 1 && (
              <span className={`mx-2 h-0.5 flex-1 rounded-full ${done ? 'bg-emerald-500' : 'bg-slate-100'}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<WasteReport | null>(null);
  const [withdrawing, setWithdrawing] = useState<WasteReport | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // The sidebar controls the filter through the URL (?status=...). Reading it on
  // every render keeps the page in sync, so "All Reports" always resets to ALL.
  const filterStatus = searchParams?.get('status') || 'ALL';

  // Tabs change the URL only; the page and sidebar both react to it.
  const handleFilterChange = (newStatus: string) => {
    if (!router) return;
    const url = newStatus === 'ALL' ? '/resident/reports' : `/resident/reports?status=${newStatus}`;
    router.replace(url, { scroll: false });
  };

  const [zoomedPhoto, setZoomedPhoto] = useState<{
    url: string;
    title: string;
    reportId: number | string;
    sample: boolean;
  } | null>(null);

  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const savedLocationResolution = useMemo(() => resolveResidentSavedLocation(user), [user]);

  const [category, setCategory] = useState<ReportCategory>('UNCOLLECTED_GARBAGE');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [incidentLocation, setIncidentLocation] = useState('');
  const [locationText, setLocationText] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    incidentLocation?: string;
    locationText?: string;
    title?: string;
    description?: string;
  }>({});
  const locationTouchedRef = useRef(false);

  const loadReports = useCallback((page: number, pageSize: number) => getMyReports({
    status: filterStatus === 'ALL' ? undefined : filterStatus, page, pageSize,
  }), [filterStatus]);
  const { data, loading, error, refresh: fetchReports, controls } = usePagedListing(loadReports, filterStatus);
  const reports = data?.items ?? [];
  useRealtimeSync(() => fetchReports(true), { entity: 'reports' });

  useEffect(() => {
    if (editing) document.getElementById('waste-report-form')?.scrollIntoView?.({ block: 'start' });
  }, [editing]);

  useEffect(() => {
    if (showForm && !editing && !locationTouchedRef.current && !incidentLocation && savedLocationResolution.location) {
      setIncidentLocation(savedLocationResolution.location.name);
    }
  }, [showForm, editing, incidentLocation, savedLocationResolution.location]);

  function openEditForm(report: WasteReport) {
    setMessage(null);
    setFieldErrors({});
    locationTouchedRef.current = true;
    setEditing(report);
    setCategory(report.category);
    setTitle(report.title);
    setDescription(report.description);
    const matchedReportLoc = report.incident_location
      ? (report.incident_location === OTHER_SABANG_LOCATION
          ? OTHER_SABANG_LOCATION
          : findSabangLocation(report.incident_location)?.name ?? report.incident_location)
      : (report.area_id === 1 ? 'General Luna St.' : '');
    setIncidentLocation(matchedReportLoc);
    setLocationText(report.location_text);
    setPhotoUrl(report.photo_url ?? '');
    setShowForm(true);
  }

  function toggleNewReport() {
    if (showForm && !editing) {
      setShowForm(false);
      return;
    }
    setMessage(null);
    setFieldErrors({});
    locationTouchedRef.current = false;
    setEditing(null);
    setCategory('UNCOLLECTED_GARBAGE');
    setTitle('');
    setDescription('');
    setIncidentLocation(savedLocationResolution.location?.name ?? '');
    setLocationText('');
    setPhotoUrl('');
    setShowForm(true);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const nextErrors: {
      incidentLocation?: string;
      locationText?: string;
      title?: string;
      description?: string;
    } = {};

    const cleanIncidentLocation = incidentLocation.trim();
    const isValidSabangLocation =
      cleanIncidentLocation === OTHER_SABANG_LOCATION || Boolean(findSabangLocation(cleanIncidentLocation));

    if (!cleanIncidentLocation) {
      nextErrors.incidentLocation = 'Please select the incident street or subdivision.';
    } else if (!isValidSabangLocation) {
      nextErrors.incidentLocation = 'Please select a valid location within Barangay Sabang.';
    }

    const cleanLocationText = locationText.trim();
    if (!cleanLocationText) {
      nextErrors.locationText = 'Please specify the exact location or nearby landmark of the incident.';
    } else if (cleanLocationText.length < 3) {
      nextErrors.locationText = 'Please specify the exact location or nearby landmark of the incident (at least 3 characters).';
    }

    const cleanTitle = title.trim();
    if (cleanTitle.length < 5) {
      nextErrors.title = 'Please enter a descriptive report title (at least 5 characters).';
    }

    const cleanDescription = description.trim();
    if (cleanDescription.length < 10) {
      nextErrors.description = 'Please describe the waste incident in at least 10 characters.';
    }

    setFieldErrors(nextErrors);
    const firstError =
      nextErrors.incidentLocation || nextErrors.locationText || nextErrors.title || nextErrors.description;
    if (firstError) {
      setMessage({ type: 'error', text: firstError });
      return;
    }

    if (!editing && !photoUrl.trim()) {
      setMessage({
        type: 'error',
        text: 'Kinakailangan ang larawan bilang patunay ng insidente (Evidence photo is required to submit a report).',
      });
      return;
    }

    setSubmitting(true);
    try {
      const fields = {
        category,
        title: cleanTitle,
        description: cleanDescription,
        incident_location: cleanIncidentLocation,
        location_text: cleanLocationText,
      };
      const updated = editing
        ? await editReport(editing.id, { ...fields, photo_url: photoUrl && photoUrl !== editing.photo_url ? photoUrl.trim() : undefined })
        : await createReport({ ...fields, photo_url: photoUrl.trim() });
      if (!editing && controls.page !== 1) controls.setPage(1);
      else void fetchReports();
      setMessage({ type: 'success', text: editing ? `Report #${updated.id} updated.` : 'Your report was successfully submitted to Barangay Sabang officials!' });
      setEditing(null);
      locationTouchedRef.current = false;
      setTitle('');
      setDescription('');
      setIncidentLocation('');
      setLocationText('');
      setPhotoUrl('');
      setFieldErrors({});
      setShowForm(false);
    } catch (err: unknown) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Submission failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const { isEntityUnread, markEntityRead } = useOptionalNotifications();
  const filteredReports = reports;
  const statusCount = (status: string) => data?.status_counts
    ? data.status_counts[status as ReportStatus] ?? 0
    : reports.filter((report) => report.status === status).length;
  const reportTotal = data?.status_counts
    ? Object.values(data.status_counts).reduce((sum, count) => sum + count, 0)
    : data?.total ?? 0;
  const openCount = statusCount('SUBMITTED') + statusCount('UNDER_REVIEW') + statusCount('IN_PROGRESS');
  const resolvedCount = statusCount('RESOLVED');

  return (
    <div className={`${display.variable} relative space-y-4`}>
      {/* page-wide background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-50 via-[#f3faf5] to-lime-50" />
        <div className="absolute inset-x-0 top-0 h-[28rem] bg-gradient-to-b from-emerald-200/50 to-transparent" />
        <div className="absolute -left-32 top-1/4 h-[32rem] w-[32rem] rounded-full bg-emerald-400/25 blur-3xl" />
        <div className="absolute -right-32 top-10 h-[30rem] w-[30rem] rounded-full bg-[#b6f23a]/30 blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 h-[30rem] w-[30rem] rounded-full bg-teal-400/25 blur-3xl" />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(rgba(6,95,70,0.18) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            maskImage: 'linear-gradient(to bottom, black 0%, rgba(0,0,0,0.35) 60%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 0%, rgba(0,0,0,0.35) 60%, transparent 100%)',
          }}
        />
      </div>

      {/* ===== HERO ===== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-[0_20px_50px_-24px_rgba(6,78,59,0.65)] sm:p-7">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-8 -top-8 h-44 w-44 rounded-full border border-white/10" />
        <FileText className="pointer-events-none absolute -right-4 top-4 h-44 w-44 rotate-12 text-white/[0.06]" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-[#b6f23a]/10 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-emerald-50/75">See a problem? Tell the barangay.</p>
            <h1 className={`${D} mt-1 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl`}>
              Community waste reports
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/10">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> {openCount} open
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/10">
                <span className="h-2 w-2 rounded-full bg-[#b6f23a]" /> {resolvedCount} resolved
              </span>
              <span className="text-emerald-50/65">of {reportTotal} sent</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <MarkAllReadButton
              module="reports"
              className="h-11 rounded-full border-white/25 bg-white/15 px-4 text-sm text-white hover:bg-[#b6f23a] hover:text-emerald-950"
            />
            <button
              type="button"
              onClick={() => fetchReports()}
              disabled={loading}
              title="Refresh reports list"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 text-sm font-semibold backdrop-blur transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={toggleNewReport}
              disabled={submitting}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#b6f23a] px-5 text-sm font-bold text-emerald-950 shadow-lg shadow-lime-400/20 transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {showForm && !editing ? <><X className="h-4 w-4" /> Cancel</> : <><Plus className="h-4 w-4" /> New report</>}
            </button>
          </div>
        </div>
      </section>

      {/* Notifications */}
      {message && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-2xl border p-4 text-sm ${
            message.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} className="ml-4 text-xs font-bold underline">Dismiss</button>
        </div>
      )}

      {/* Submission form */}
      {showForm && (
        <form id="waste-report-form" onSubmit={handleSubmit} noValidate className={`${CARD} scroll-mt-4 space-y-5 p-5 sm:p-7`}>
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className={`${D} flex items-center text-lg font-bold text-[#082f23]`}>
              <span className="mr-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <FileText className="h-[18px] w-[18px]" />
              </span>
              {editing ? `Edit report #${editing.id}` : 'New waste report'}
            </h2>
            <span className="rounded-full border border-emerald-200/70 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              Protected by RA 10173
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="report-category" className="block text-xs font-bold text-slate-700">Waste category *</label>
              <select id="report-category" value={category} onChange={(e) => setCategory(e.target.value as ReportCategory)} className={inputClass} required>
                {Object.entries(CATEGORY_LABELS).map(([catKey, label]) => (
                  <option key={catKey} value={catKey}>{label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="report-incident-location" className="block text-xs font-bold text-slate-700">
                Incident street or subdivision *
              </label>
              <div className="relative">
                <select
                  id="report-incident-location"
                  value={incidentLocation}
                  onChange={(e) => {
                    locationTouchedRef.current = true;
                    setIncidentLocation(e.target.value);
                    if (fieldErrors.incidentLocation) {
                      setFieldErrors((prev) => ({ ...prev, incidentLocation: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.incidentLocation) || undefined}
                  aria-describedby={
                    fieldErrors.incidentLocation ? 'report-incident-location-error' : 'report-incident-location-help'
                  }
                  className={`${inputClass} appearance-none pr-9 ${
                    fieldErrors.incidentLocation ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-500/20' : ''
                  }`}
                  required
                >
                  <option value="">Select incident street or subdivision</option>
                  {SABANG_LOCATION_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {SABANG_LOCATIONS.filter((loc) => loc.sectorId === group.sectorId).map((loc) => (
                        <option key={loc.name} value={loc.name}>
                          {formatLocationOptionLabel(loc)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value={OTHER_SABANG_LOCATION}>{OTHER_SABANG_LOCATION}</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
              </div>
              {fieldErrors.incidentLocation ? (
                <p id="report-incident-location-error" role="alert" className="text-xs font-medium text-rose-700">
                  {fieldErrors.incidentLocation}
                </p>
              ) : !editing && savedLocationResolution.location && incidentLocation === savedLocationResolution.location.name ? (
                <p id="report-incident-location-help" className="text-xs font-medium text-emerald-700">
                  Preselected from your saved area.
                </p>
              ) : incidentLocation === OTHER_SABANG_LOCATION ? (
                <p id="report-incident-location-help" className="text-xs font-medium text-amber-700">
                  SABTRACK only accepts incidents within Barangay Sabang. Enter the unlisted street, sitio, or landmark below.
                </p>
              ) : !editing && savedLocationResolution.location && incidentLocation && incidentLocation !== savedLocationResolution.location.name ? (
                <p id="report-incident-location-help" className="text-xs text-slate-500">
                  Reporting outside your saved area — your registered residential area will not change.
                </p>
              ) : !editing && !savedLocationResolution.location && savedLocationResolution.assignedSectorLabel && !incidentLocation ? (
                <p id="report-incident-location-help" className="text-xs text-slate-500">
                  Registered zone: {savedLocationResolution.assignedSectorLabel}. Select the incident street or subdivision.
                </p>
              ) : (
                <p id="report-incident-location-help" className="text-xs text-slate-500">
                  Choose the street or subdivision where the waste incident is located.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-location" className="block text-xs font-bold text-slate-700">Specific location / landmark *</label>
            <input
              id="report-location"
              type="text"
              value={locationText}
              onChange={(e) => {
                setLocationText(e.target.value);
                if (fieldErrors.locationText) {
                  setFieldErrors((prev) => ({ ...prev, locationText: undefined }));
                }
              }}
              placeholder="e.g. Block 5, beside the basketball court"
              aria-invalid={Boolean(fieldErrors.locationText) || undefined}
              aria-describedby={fieldErrors.locationText ? 'report-location-error' : 'report-location-help'}
              className={`${inputClass} ${
                fieldErrors.locationText ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-500/20' : ''
              }`}
              required
              minLength={3}
              maxLength={255}
            />
            {fieldErrors.locationText ? (
              <p id="report-location-error" role="alert" className="text-xs font-medium text-rose-700">
                {fieldErrors.locationText}
              </p>
            ) : (
              <p id="report-location-help" className="text-xs text-slate-500">
                Specify exactly where the incident is located within the selected area.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-title" className="block text-xs font-bold text-slate-700">Report title *</label>
            <input
              id="report-title" type="text" value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.title) || undefined}
              placeholder="e.g. Uncollected garbage bags piled on sidewalk" className={inputClass} required minLength={5} maxLength={200}
            />
            {fieldErrors.title && <p role="alert" className="text-xs font-medium text-rose-700">{fieldErrors.title}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-details" className="block text-xs font-bold text-slate-700">Details *</label>
            <textarea
              id="report-details" value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (fieldErrors.description) setFieldErrors((prev) => ({ ...prev, description: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.description) || undefined}
              placeholder="Describe what waste is there, how long it has been there, and any hazards..."
              rows={3} className={`${inputClass} resize-none`} required minLength={10} maxLength={2000}
            />
            {fieldErrors.description && <p role="alert" className="text-xs font-medium text-rose-700">{fieldErrors.description}</p>}
          </div>

          <div className="space-y-1.5">
            <ImageUpload
              value={photoUrl}
              onChange={(url) => {
                setPhotoUrl(url);
                if (url && message?.type === 'error') setMessage(null);
              }}
              label={editing ? 'Replacement photo (optional)' : 'Photo evidence *'}
              disabled={submitting}
              helperText={editing ? 'The existing evidence is kept unless a replacement photo is uploaded.' : 'Upload or take a photo of the waste or violation (JPEG, PNG, WebP up to 30MB). A photo is required for verification.'}
            />
            {!editing && !photoUrl && (
              <p className="text-xs font-medium text-amber-700">
                Paalala: Kinakailangan ang larawan bilang patunay ng insidente bago ma-submit ang report.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-1">
            <button type="button" disabled={submitting} onClick={() => { setEditing(null); setShowForm(false); }} className="rounded-full border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="submit" disabled={submitting || (!editing && !photoUrl.trim())}
              className="inline-flex items-center rounded-full bg-[#0b5d3f] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#0a6b48] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Saving…' : editing ? 'Save report changes' : <><Send className="mr-1.5 h-4 w-4" /> Submit report</>}
            </button>
          </div>
        </form>
      )}

      {/* Filter tabs */}
      <div className={`${CARD} flex items-center gap-1 overflow-x-auto p-1`}>
        {FILTERS.map(({ key, label }) => {
          const count = key === 'ALL' ? reportTotal : statusCount(key);
          const isActive = filterStatus === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleFilterChange(key)}
              aria-pressed={isActive}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-all ${
                isActive
                  ? 'bg-civic-forest text-white shadow-neu-green'
                  : 'text-slate-600 hover:bg-emerald-50/70 hover:text-civic-forest'
              }`}
            >
              {label}
              <span className={`min-w-[1.1rem] rounded-full px-1 py-px text-center text-[10px] font-bold ${isActive ? 'bg-[#b6f23a] text-[#082f23]' : 'bg-slate-100 text-slate-500'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Reports list */}
      {error ? (
        <div role="alert" className={`${CARD} space-y-2 p-5`}>
          <p>{error}</p>
          <button type="button" onClick={() => fetchReports()} className="font-bold text-emerald-800 underline">Try again</button>
        </div>
      ) : loading && reports.length === 0 ? (
        <SkeletonCardList count={3} />
      ) : filteredReports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No reports here yet"
          description={filterStatus === 'ALL'
            ? 'Seen uncollected garbage or illegal dumping? Send a report with a photo and staff will follow up.'
            : `You have no reports marked “${statusLabel(filterStatus)}”.`}
          action={filterStatus === 'ALL' && !showForm && (
            <button type="button" onClick={toggleNewReport} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
              <Plus className="h-4 w-4" aria-hidden="true" /> New report
            </button>
          )}
        />
      ) : (
        <div className="space-y-3">
          {filteredReports.map((report) => {
            const isExpanded = expandedReportId === report.id;
            const photo = report.photo_url ? resolveImageUrl(report.photo_url) : null;
            const sample = report.is_demo_data && Boolean(report.photo_url?.startsWith('/api/v1/uploads/demo-report-'));
            const unread = isEntityUnread('report', report.id);
            const openPhoto = () => {
              if (photo) {
                setZoomedPhoto({ url: photo, title: report.title, reportId: report.id, sample });
                void markEntityRead('report', report.id);
              }
            };

            return (
              <article
                key={report.id}
                className={`${CARD} overflow-hidden transition-shadow hover:shadow-[0_16px_40px_-14px_rgba(6,78,59,0.4)] ${
                  unread ? 'ring-2 ring-[#b6f23a]/70' : ''
                }`}
              >
                <div className="flex gap-4 p-4 sm:p-5">
                  {photo && (
                    <button
                      type="button" onClick={openPhoto} title="Zoom in on evidence photo"
                      aria-label={`View evidence photo for report #${report.id}`}
                      className="group relative hidden h-28 w-28 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-emerald-100/60 sm:block"
                    >
                      <EvidenceThumbnail src={photo} alt={`Photo evidence for report #${report.id}`} />
                      <span className="absolute inset-0 flex items-center justify-center bg-[#082f23]/0 text-white opacity-0 transition-all group-hover:bg-[#082f23]/40 group-hover:opacity-100">
                        <ZoomIn className="h-5 w-5" />
                      </span>
                    </button>
                  )}

                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            {CATEGORY_LABELS[report.category] || report.category}
                          </span>
                          <span className="text-xs text-slate-400">#{report.id} · {fmtDate(report.created_at)}</span>
                          {unread && <UnreadDotPill label="Updated" />}
                          {sample && <span className="text-xs font-medium text-slate-600">Sample evidence</span>}
                        </div>
                        <h3 className={`${D} mt-1.5 text-lg font-bold leading-snug text-[#082f23]`}>{report.title}</h3>
                        <StatusBadge status={report.status} className="mt-2 sm:hidden" />
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusBadge status={report.status} className="hidden sm:inline-flex" />
                        {report.can_edit && (
                          <ReportActionMenu reportId={report.id} actions={[
                            { label: 'Edit report', onClick: () => openEditForm(report) },
                            { label: 'Withdraw report', destructive: true, onClick: () => setWithdrawing(report) },
                          ]} />
                        )}
                      </div>
                    </div>

                    <p className="line-clamp-2 text-sm leading-relaxed text-slate-600">{report.description}</p>

                    <div className="flex flex-col gap-1.5 text-xs text-slate-500">
                      <span className="inline-flex items-start">
                        <MapPin className="mr-1.5 mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                        <span>
                          {formatIncidentAreaLabel(report.incident_location, report.area_name) && (
                            <span className="font-semibold text-slate-700">
                              {formatIncidentAreaLabel(report.incident_location, report.area_name)} &middot;{' '}
                            </span>
                          )}
                          <span>{report.location_text}</span>
                        </span>
                      </span>
                      {photo ? (
                        <button
                          type="button"
                          onClick={openPhoto}
                          aria-label={`View evidence photo for report #${report.id}`}
                          className="inline-flex w-fit items-center font-semibold text-emerald-800 hover:underline sm:hidden"
                        >
                          <ZoomIn className="mr-1 h-3.5 w-3.5" /> View photo
                        </button>
                      ) : <span>Evidence photo unavailable</span>}
                    </div>

                    {report.admin_notes && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-900">
                        <span className="font-bold">Note from barangay:</span> {report.admin_notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-100 bg-[#f6faf7] px-4 py-3 sm:flex-row sm:items-center sm:gap-6 sm:px-5">
                  <div className="min-w-0 flex-1"><ProgressTrack status={report.status} /></div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {unread && (
                      <button
                        type="button"
                        onClick={() => void markEntityRead('report', report.id)}
                        className="inline-flex items-center rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-[#b6f23a]/35"
                      >
                        Mark as read
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const nextExpanded = isExpanded ? null : report.id;
                        setExpandedReportId(nextExpanded);
                        if (nextExpanded !== null) {
                          void markEntityRead('report', report.id);
                        }
                      }}
                      aria-expanded={isExpanded}
                      className="inline-flex shrink-0 items-center text-xs font-bold text-emerald-800 transition-colors hover:text-emerald-950"
                    >
                      {isExpanded ? 'Hide history' : `History (${report.status_history?.length || 1})`}
                      <ChevronDown className={`ml-1 h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-white p-5">
                    <h4 className="mb-3 text-sm font-bold text-slate-800">Status history</h4>
                    <ol className="ml-2 space-y-4 border-l-2 border-emerald-600/25 pl-5">
                      {report.status_history?.map((h, idx) => (
                        <li key={h.id || idx} className="relative text-xs">
                          <span className="absolute -left-[27px] top-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-600 ring-1 ring-emerald-600/30" />
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-bold text-slate-800">{h.action ? statusLabel(h.action) : statusLabel(h.new_status)}</span>
                            <span className="text-slate-400">{fmtDateTime(h.created_at)} · {h.changed_by_name} ({h.changed_by_role})</span>
                          </div>
                          {h.remarks && (
                            <p className="mt-1.5 rounded-xl bg-slate-50 px-3 py-2 leading-relaxed text-slate-600">&ldquo;{h.remarks}&rdquo;</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Pagination {...controls} total={error ? 0 : data?.total ?? 0} label="reports" />

      {withdrawing && (
        <ReportActionDialog
          key={withdrawing.id} report={withdrawing} action="withdraw" onClose={() => setWithdrawing(null)}
          onSaved={(updated) => {
            void fetchReports();
            if (editing?.id === updated.id) { setEditing(null); setShowForm(false); }
            setWithdrawing(null);
            setMessage({ type: 'success', text: `Report #${updated.id} withdrawn.` });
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
          subtitle={`Report #${zoomedPhoto.reportId} Evidence Photo`}
          altText={`Evidence photo for report #${zoomedPhoto.reportId}`}
        />
      )}
    </div>
  );
}

export default function ResidentReportsPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton mode="content" label="Loading your waste reports..." />
      }
    >
      <ResidentReportsContent />
    </Suspense>
  );
}
