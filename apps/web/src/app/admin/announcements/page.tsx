'use client';

import { Pagination } from '@/components/ui/Pagination';
import { useDebouncedSearch, usePagedListing } from '@/lib/pagination';
import React, { useState, useCallback } from 'react';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  Megaphone,
  Plus,
  Trash2,
  Pin,
  RefreshCw,
  Calendar,
  AlertTriangle,
  FileText,
  User,
  Search,
  Eye,
  Pencil,
  RotateCcw,
  Archive,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { PublicVisibilityBadge, PublicVisibilityCheckbox } from '@/components/admin/PublicVisibilityCheckbox';
import { AnnouncementRichEditor } from '@/components/announcements/AnnouncementRichEditor';
import { RichTextContent } from '@/components/announcements/RichTextContent';
import {
  getAnnouncementPlainText,
  getAnnouncementPriorityMeta,
} from '@/lib/announcement-formatting';
import { SkeletonTableRows } from '@/components/ui/SystemStates';
import { useOptionalNotifications } from '@/lib/notification-context';
import { MarkAllReadButton, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import {
  AdminPageHeader,
  AdminKpiCard,
  AdminFeedbackBanner,
  AdminModal,
  AdminConfirmDialog,
  ADMIN_SURFACE,
  ADMIN_INPUT,
  ADMIN_SELECT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_LIME,
  ADMIN_BTN_SECONDARY,
  ADMIN_BTN_GHOST_LIGHT,
  ADMIN_TH,
  ADMIN_DISPLAY,
} from '@/components/admin/AdminUI';
import {
  getAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  restoreAnnouncement,
  setAnnouncementPublicVisibility,
} from '@/lib/api-client';
import {
  AnnouncementItem,
  AnnouncementCategory,
  AnnouncementCreatePayload,
  AnnouncementPriority,
  PublicationAction,
  PublicationStatus,
} from '@/types/announcements';

const CATEGORIES: { value: AnnouncementCategory; label: string }[] = [
  { value: 'GENERAL', label: 'General Advisory' },
  { value: 'CLEANUP_DRIVE', label: 'Community Clean-Up Drive' },
  { value: 'HOLIDAY_SCHEDULE', label: 'Holiday Collection Shift' },
  { value: 'EMERGENCY', label: 'Urgent Public Emergency' },
  { value: 'POLICY_UPDATE', label: 'RA 9003 Policy / Ordinance' },
];

const CATEGORY_BADGE_MAP: Record<AnnouncementCategory, string> = {
  GENERAL: 'border-slate-200 bg-slate-100 text-slate-700',
  CLEANUP_DRIVE: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  HOLIDAY_SCHEDULE: 'border-sky-200 bg-sky-50 text-sky-800',
  EMERGENCY: 'border-rose-200 bg-rose-50 text-rose-800',
  POLICY_UPDATE: 'border-amber-200 bg-amber-50 text-amber-800',
};

const LIFECYCLE_FILTERS = [
  ['PUBLISHED', 'Published', 'published'],
  ['DRAFT', 'Drafts', 'draft'],
  ['SCHEDULED', 'Scheduled', 'scheduled'],
  ['ARCHIVED', 'Archived', 'archived'],
  ['ALL', 'All', null],
] as const;

function publicationStatus(item: AnnouncementItem): PublicationStatus {
  return item.publication_status ?? (item.is_active ? 'PUBLISHED' : 'ARCHIVED');
}

const manilaTime = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
});
const manilaFields = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function scheduleFields(timestamp?: string | null) {
  if (!timestamp) return { date: '', time: '' };
  const fields = Object.fromEntries(manilaFields.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]));
  return { date: `${fields.year}-${fields.month}-${fields.day}`, time: `${fields.hour}:${fields.minute}` };
}

export default function AdminAnnouncementsPage() {
  const { isEntityUnread, markEntityRead } = useOptionalNotifications();
  const [viewingItem, setViewingItem] = useState<AnnouncementItem | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [lifecycleFilter, setLifecycleFilter] = useState<PublicationStatus | 'ALL'>('PUBLISHED');
  const [priority, setPriority] = useState<AnnouncementPriority | ''>('');

  // Modal & form state
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<AnnouncementItem | null>(null);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AnnouncementItem | null>(null);
  const [publicationAction, setPublicationAction] = useState<PublicationAction>('publish');
  const [schedule, setSchedule] = useState({ date: '', time: '' });
  const [form, setForm] = useState<AnnouncementCreatePayload>({
    title: '',
    content: '',
    category: 'GENERAL',
    is_pinned: false,
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (type === 'success') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const search = useDebouncedSearch(searchQuery);
  const loadPage = useCallback((page: number, pageSize: number) => getAnnouncements(
    categoryFilter === 'ALL' ? undefined : categoryFilter,
    {
      page,
      pageSize,
      search: search || undefined,
      management: true,
      statusFilter: lifecycleFilter,
      priority: priority || undefined,
    },
  ), [categoryFilter, lifecycleFilter, priority, search]);
  const { data, loading, error, refresh: loadData, clearError, controls } = usePagedListing(
    loadPage, JSON.stringify([categoryFilter, lifecycleFilter, priority, search]), 20,
  );
  const announcements = data?.items ?? [];
  useRealtimeSync(() => loadData(true), { entity: 'announcements' });

  const handleOpenModal = () => {
    setModalError(null);
    setEditingItem(null);
    setPublicationAction('publish');
    setSchedule(scheduleFields());
    setForm({
      title: '',
      content: '',
      category: 'GENERAL',
      is_pinned: false,
    });
    setShowModal(true);
  };

  const handleOpenEditModal = (item: AnnouncementItem) => {
    setModalError(null);
    setEditingItem(item);
    const status = publicationStatus(item);
    setPublicationAction(status === 'SCHEDULED' ? 'schedule' : status === 'DRAFT' ? 'draft' : 'publish');
    setSchedule(scheduleFields(status === 'SCHEDULED' ? item.scheduled_at : null));
    setForm({
      title: item.title,
      content: item.content,
      category: item.category,
      is_pinned: item.is_pinned,
      is_public: Boolean(item.is_public),
    });
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingItem(null);
    setModalError(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const cleanTitle = form.title.trim();
    const cleanContent = form.content.trim();
    const plainContent = getAnnouncementPlainText(cleanContent);

    const publishedEdit = editingItem && publicationStatus(editingItem) === 'PUBLISHED';
    if (publicationAction === 'draft' && !cleanTitle) {
      setModalError('Enter an announcement headline.');
      return;
    }
    if (publicationAction !== 'draft' && cleanTitle.length < 5) {
      setModalError('Announcement headline must be at least 5 characters long.');
      return;
    }
    if (publicationAction !== 'draft' && plainContent.length < 10) {
      setModalError('Full content & instructions must be at least 10 characters long.');
      return;
    }

    const previousSchedule = scheduleFields(editingItem?.scheduled_at);
    const keepSchedule = editingItem && publicationStatus(editingItem) === 'SCHEDULED'
      && publicationAction === 'schedule' && schedule.date === previousSchedule.date && schedule.time === previousSchedule.time;
    if (publicationAction === 'schedule' && (!schedule.date || !schedule.time)) {
      setModalError('Select a Philippine date and time for publication.');
      return;
    }
    const publication: Pick<AnnouncementCreatePayload, 'publication_action' | 'scheduled_at'> =
      publishedEdit || keepSchedule ? {} : {
      publication_action: publicationAction,
      ...(publicationAction === 'schedule' ? { scheduled_at: `${schedule.date}T${schedule.time}:00+08:00` } : {}),
    };
    setSubmitting(true);
    try {
      const saved = editingItem
        ? await updateAnnouncement(editingItem.id, {
          title: cleanTitle,
          content: cleanContent,
          category: form.category,
          is_pinned: form.is_pinned,
          is_public: Boolean(form.is_public),
          expected_updated_at: editingItem.updated_at,
          ...publication,
        })
        : await createAnnouncement({
          ...form,
          title: cleanTitle,
          content: cleanContent,
          ...publication,
        });
      if (publication.publication_action) {
        const nextStatus = publicationAction === 'draft' ? 'DRAFT' : publicationAction === 'schedule' ? 'SCHEDULED' : 'PUBLISHED';
        setLifecycleFilter(saved?.publication_status ?? nextStatus);
      }
      showToast('success', publishedEdit || keepSchedule ? 'Official notice updated successfully.'
        : publicationAction === 'draft' ? 'Draft saved.'
        : publicationAction === 'schedule' ? 'Announcement scheduled.'
        : 'Official notice published successfully to community bulletins.');
      setShowModal(false);
      setEditingItem(null);
      setForm({
        title: '',
        content: '',
        category: 'GENERAL',
        is_pinned: false,
      });
      await loadData();
    } catch (err: unknown) {
      const errorMsg = (err as Error).message || 'Failed to save announcement.';
      setModalError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!cancelTarget || submitting) return;
    setSubmitting(true);
    try {
      await updateAnnouncement(cancelTarget.id, {
        publication_action: 'draft', expected_updated_at: cancelTarget.updated_at,
      });
      setCancelTarget(null);
      setLifecycleFilter('DRAFT');
      showToast('success', 'Publication schedule cancelled. The draft is available for editing.');
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to cancel the schedule.');
      setCancelTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteTargetId === null) return;
    setSubmitting(true);
    try {
      await deleteAnnouncement(deleteTargetId);
      setDeleteTargetId(null);
      showToast('success', 'Announcement archived and removed from resident bulletins.');
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to archive announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestoreAnnouncement = async (item: AnnouncementItem) => {
    setSubmitting(true);
    try {
      await restoreAnnouncement(item.id);
      if (viewingItem?.id === item.id) {
        setViewingItem(null);
      }
      showToast(
        'success',
        'Announcement restored to internal feed. Public website visibility stays off until explicitly enabled.',
      );
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to restore announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublicVisibility = async (item: AnnouncementItem) => {
    setSubmitting(true);
    try {
      const result = await setAnnouncementPublicVisibility(item.id, !item.is_public);
      setViewingItem((current) => current?.id === item.id ? { ...current, ...result } : current);
      await loadData();
      showToast('success', result.is_public ? 'Announcement is visible on the public website.' : 'Announcement was removed from the public website.');
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to update public visibility.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredAnnouncements = announcements;
  const editingPublished = editingItem && publicationStatus(editingItem) === 'PUBLISHED';
  const pinnedCount = data?.counts?.pinned ?? announcements.filter((item) => item.is_pinned).length;
  const emergencyCount = data?.counts?.emergency ?? announcements.filter((item) => item.category === 'EMERGENCY').length;

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      requiredPermission="announcements:manage"
      moduleName="Official Announcements & Bulletin Publisher"
    >
      <div className="space-y-6">
        <AdminPageHeader
          badge="Civic Communications"
          subtitleTag="Barangay Sabang Council"
          title="Announcements & Bulletins Publisher"
          description="Publish official waste advisories, environmental ordinances, clean-up drives, and urgent bulletins to Barangay Sabang residents."
          icon={Megaphone}
          actions={
            <>
              <MarkAllReadButton module="announcements" />
              <button
                type="button"
                onClick={() => loadData()}
                disabled={loading}
                className={ADMIN_BTN_GHOST_LIGHT}
                title="Refresh bulletins"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleOpenModal}
                className={ADMIN_BTN_LIME}
              >
                <Plus className="h-4 w-4" />
                Compose Notice
              </button>
            </>
          }
        />

        {feedback && (
          <AdminFeedbackBanner
            type={feedback.type}
            text={feedback.text}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {error && (
          <AdminFeedbackBanner
            type="error"
            text={error}
            onDismiss={clearError}
          />
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <AdminKpiCard
            label="Published Bulletins"
            value={data?.counts?.published ?? data?.total ?? 0}
            hint="Visible across resident feeds"
            icon={Megaphone}
            tone="emerald"
          />
          <AdminKpiCard
            label="Pinned Notices"
            value={pinnedCount}
            hint="Highlighted top advisories"
            icon={Pin}
            tone="sky"
          />
          <AdminKpiCard
            label="Emergency Advisories"
            value={emergencyCount}
            hint={emergencyCount > 0 ? 'Urgent notices active' : 'No active emergency alerts'}
            icon={AlertTriangle}
            tone={emergencyCount > 0 ? 'rose' : 'slate'}
            pulseDot={emergencyCount > 0}
          />
        </div>

        {/* Announcements Directory Table */}
        <section className={`${ADMIN_SURFACE} overflow-hidden`}>
          <div className="flex flex-col gap-4 border-b border-emerald-950/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className={`${ADMIN_DISPLAY} text-base font-extrabold text-emerald-950`}>
                Announcements ({data?.total ?? 0})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Click any headline to preview the resident bulletin and mark it as read.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex flex-wrap rounded-xl border border-emerald-900/10 bg-[#f0f7f2] p-1 text-xs"
                role="group" aria-label="Publication status">
                {LIFECYCLE_FILTERS.map(([value, label, key]) => (
                  <button key={value} type="button" aria-pressed={lifecycleFilter === value}
                    onClick={() => setLifecycleFilter(value)}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                      lifecycleFilter === value ? 'bg-[#082f23] text-white shadow-xs' : 'text-slate-600 hover:text-emerald-900'
                    }`}>
                    {value === 'ARCHIVED' && <Archive className="h-3.5 w-3.5" />}
                    {label}{key && data?.counts?.[key] !== undefined ? ` (${data.counts[key]})` : ''}
                  </button>
                ))}
              </div>
              <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery} maxLength={200}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search headline or author..."
                  aria-label="Search announcements"
                  className={`${ADMIN_INPUT} py-2 pl-10 pr-3 text-xs`}
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select value={priority} aria-label="Filter by priority"
                onChange={(event) => setPriority(event.target.value as AnnouncementPriority | '')}
                className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}>
                <option value="">All priorities</option>
                <option value="URGENT">Urgent</option>
                <option value="PINNED">Pinned</option>
                <option value="STANDARD">Standard</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-900/10 bg-[#f0f7f2]">
                  <th className={ADMIN_TH}>Headline</th>
                  <th className={ADMIN_TH}>Category</th>
                  <th className={ADMIN_TH}>Priority</th>
                  <th className={ADMIN_TH}>Author</th>
                  <th className={ADMIN_TH}>Publication</th>
                  <th className={`${ADMIN_TH} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading && announcements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-0">
                      <SkeletonTableRows rows={4} columns={6} />
                    </td>
                  </tr>
                ) : filteredAnnouncements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                      <div className="mx-auto max-w-xs space-y-3">
                        <Megaphone className="mx-auto h-10 w-10 text-emerald-900/25" />
                        <p className="font-semibold text-slate-700">
                          No matching bulletins found. Click &ldquo;Compose Notice&rdquo; to publish one.
                        </p>
                        <button
                          type="button"
                          onClick={handleOpenModal}
                          className={ADMIN_BTN_PRIMARY}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Compose First Notice
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredAnnouncements.map((item) => {
                    const unread = isEntityUnread('announcement', item.id);
                    const status = publicationStatus(item);
                    const handleViewItem = () => {
                      setViewingItem(item);
                      void markEntityRead('announcement', item.id);
                    };

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors hover:bg-emerald-50/40 ${
                          unread ? 'bg-[#f6fee8]' : ''
                        }`}
                      >
                        <td className="max-w-sm px-4 py-3.5 font-semibold text-slate-900">
                          <button
                            type="button"
                            onClick={handleViewItem}
                            className="flex items-center gap-2 text-left transition-colors hover:text-emerald-800 hover:underline"
                          >
                            {item.is_pinned && (
                              <Pin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                            )}
                            <span className="truncate font-bold">{item.title}</span>
                            {unread && <UnreadDotPill label="New" />}
                          </button>
                          <div className="mt-1">
                            {status === 'PUBLISHED' && <PublicVisibilityBadge visible={Boolean(item.is_public)} />}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(() => {
                              const priority = getAnnouncementPriorityMeta(item.category, item.is_pinned);
                              const PriorityIcon = priority.priorityIcon;
                              return priority.tier !== 'general' ? (
                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${priority.priorityBadgeClass}`}>
                                  <PriorityIcon className="h-3 w-3" aria-hidden="true" />
                                  {priority.priorityLabel}
                                </span>
                              ) : null;
                            })()}
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                CATEGORY_BADGE_MAP[item.category] || CATEGORY_BADGE_MAP.GENERAL
                              }`}
                            >
                              {item.category}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          {item.is_pinned ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              <Pin className="h-3 w-3" />
                              Pinned
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-500">Standard</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-800">{item.author_name}</span>
                              {item.creator_account_status === 'ARCHIVED' && (
                                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  Archived account
                                </span>
                              )}
                            </div>
                            {item.creator_role && (
                              <p className="text-[11px] text-slate-500">{item.creator_role}</p>
                            )}
                            {item.last_editor_name && (
                              <p className="text-[10px] text-slate-400">
                                Last updated by {item.last_editor_name}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">
                          <span className="block font-semibold capitalize text-slate-800">{status.toLowerCase()}</span>
                          {status === 'SCHEDULED' && item.scheduled_at && (
                            <time dateTime={item.scheduled_at}>Scheduled for {manilaTime.format(new Date(item.scheduled_at))} PST</time>
                          )}
                          {status === 'PUBLISHED' && (
                            item.published_at ? <time dateTime={item.published_at}>{manilaTime.format(new Date(item.published_at))} PST</time>
                              : 'Publication time unavailable'
                          )}
                          {item.schedule_review_reason && <span className="block text-amber-800">Administrative review required</span>}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {unread && (
                              <button
                                type="button"
                                onClick={handleViewItem}
                                className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/35"
                              >
                                Mark read
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleViewItem}
                              title="Preview bulletin"
                              aria-label="Preview bulletin"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {item.is_active ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(item)}
                                  title="Edit announcement"
                                  aria-label="Edit announcement"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {status === 'SCHEDULED' && (
                                  <button type="button" onClick={() => setCancelTarget(item)}
                                    className={ADMIN_BTN_SECONDARY}>Cancel Schedule</button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDeleteTargetId(item.id)}
                                  title="Deactivate announcement"
                                  aria-label="Deactivate announcement"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleRestoreAnnouncement(item)}
                                title="Restore announcement"
                                aria-label="Restore announcement"
                                className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Restore
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            <div className="p-3"><Pagination {...controls} total={data?.total ?? 0} label="announcements" /></div>
          </div>
        </section>

        {/* Compose / Edit Notice Modal */}
        <AdminModal
          isOpen={showModal}
          onClose={handleCloseModal}
          title={editingItem ? 'Edit Barangay Notice' : 'Compose Official Barangay Notice'}
          subtitle={
            editingItem
              ? 'Update headline, formatting, priority, or public visibility.'
              : 'Broadcast schedules, clean-up drives, or RA 9003 advisories to residents.'
          }
          icon={Megaphone}
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleCreate} className="space-y-4 text-xs">
            {modalError && (
              <AdminFeedbackBanner
                type="error"
                text={modalError}
                onDismiss={() => setModalError(null)}
              />
            )}

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Announcement Headline
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Barangay Sabang Clean-Up Drive at Purok 3"
                className={ADMIN_INPUT}
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Bulletin Category
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as AnnouncementCategory })
                }
                className={ADMIN_SELECT}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="announcement-rich-editor"
                className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600"
              >
                Full Content &amp; Instructions
              </label>
              <AnnouncementRichEditor
                id="announcement-rich-editor"
                label="Full Content & Instructions"
                value={form.content}
                onChange={(content) => setForm((prev) => ({ ...prev, content }))}
                disabled={submitting}
              />
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider text-slate-600">
                  Live Resident Preview
                </span>
                <button
                  type="button"
                  onClick={() => setShowLivePreview((prev) => !prev)}
                  className="rounded-lg px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100/70"
                >
                  {showLivePreview ? 'Hide preview' : 'Show preview'}
                </button>
              </div>
              {showLivePreview && (() => {
                const previewMeta = getAnnouncementPriorityMeta(form.category, Boolean(form.is_pinned));
                const PreviewIcon = previewMeta.priorityIcon;
                return (
                  <div
                    aria-label="Announcement live preview"
                    className={`relative mt-3 overflow-hidden rounded-2xl border p-4 shadow-xs ${previewMeta.cardClass}`}
                  >
                    <span className={`absolute inset-y-0 left-0 w-1.5 ${previewMeta.accentClass}`} aria-hidden="true" />
                    <div className="space-y-2 pl-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {previewMeta.tier !== 'general' && (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${previewMeta.priorityBadgeClass}`}>
                            <PreviewIcon className="h-3 w-3" aria-hidden="true" />
                            {previewMeta.priorityLabel}
                          </span>
                        )}
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${previewMeta.chipClass}`}>
                          {previewMeta.categoryLabel}
                        </span>
                        {form.is_pinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#b6f23a] px-2 py-0.5 text-[11px] font-bold text-[#082f23]">
                            <Pin className="h-3 w-3" />
                            Pinned
                          </span>
                        )}
                        <PublicVisibilityBadge visible={Boolean(form.is_public)} />
                      </div>
                      <h4 className={`font-[family-name:var(--font-display)] text-base font-bold ${previewMeta.titleClass}`}>
                        {form.title.trim() || 'Headline preview appears here'}
                      </h4>
                      {getAnnouncementPlainText(form.content) ? (
                        <RichTextContent
                          content={form.content}
                          className="text-xs leading-relaxed text-slate-700"
                        />
                      ) : (
                        <p className="text-xs italic text-slate-400">
                          Formatted notice body will appear here as you compose.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-emerald-900/10 bg-emerald-50/50 p-3">
              <input
                type="checkbox"
                checked={form.is_pinned}
                onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })}
                className="h-4 w-4 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
              />
              <div>
                <span className="font-bold text-emerald-950">Pin to top of resident feed</span>
                <p className="text-[11px] text-slate-500">
                  Keeps critical advisories visible above standard posts.
                </p>
              </div>
            </label>

            <PublicVisibilityCheckbox
              checked={form.is_public}
              onChange={(is_public) => setForm({ ...form, is_public })}
              description="Select this for community-wide information after reviewing the full notice."
            />

            {!editingPublished && (
              <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-3">
                <legend className="px-1 font-bold text-slate-700">Publishing Options</legend>
                {editingItem?.schedule_review_reason && (
                  <p className="text-amber-800" role="status">{editingItem.schedule_review_reason}</p>
                )}
                <select aria-label="Publication option" value={publicationAction} className={ADMIN_SELECT}
                  onChange={(event) => setPublicationAction(event.target.value as PublicationAction)}>
                  <option value="publish">Publish Now</option>
                  <option value="schedule">Schedule Publication</option>
                  <option value="draft">Save as Draft</option>
                </select>
                {publicationAction === 'schedule' && (
                  <>
                    <p className="text-slate-600">Philippine Standard Time (Asia/Manila, UTC+8)</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="font-semibold">Publication date
                        <input type="date" required className={ADMIN_INPUT} value={schedule.date}
                          onChange={(event) => setSchedule({ ...schedule, date: event.target.value })} />
                      </label>
                      <label className="font-semibold">Publication time
                        <input type="time" required className={ADMIN_INPUT} value={schedule.time}
                          onChange={(event) => setSchedule({ ...schedule, time: event.target.value })} />
                      </label>
                    </div>
                  </>
                )}
              </fieldset>
            )}
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleCloseModal}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting} className={ADMIN_BTN_PRIMARY}>
                {submitting ? 'Saving...' : editingPublished ? 'Save Changes'
                  : publicationAction === 'draft' ? 'Save as Draft'
                  : publicationAction === 'schedule' ? 'Schedule Announcement' : 'Publish Announcement'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Preview Published Bulletin Modal */}
        <AdminModal
          isOpen={Boolean(viewingItem)}
          onClose={() => setViewingItem(null)}
          title={viewingItem?.title || ''}
          subtitle={viewingItem ? `Category: ${viewingItem.category.replace(/_/g, ' ')}` : undefined}
          icon={FileText}
          maxWidthClass="max-w-lg"
        >
          {viewingItem && (() => {
            const viewMeta = getAnnouncementPriorityMeta(viewingItem.category, viewingItem.is_pinned);
            const ViewPriorityIcon = viewMeta.priorityIcon;
            return (
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {viewMeta.tier !== 'general' && (
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${viewMeta.priorityBadgeClass}`}>
                      <ViewPriorityIcon className="h-3 w-3" aria-hidden="true" />
                      {viewMeta.priorityLabel}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <User className="h-3.5 w-3.5 text-emerald-700" />
                    {viewingItem.author_name}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                    {new Date(viewingItem.created_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                  {viewingItem.is_pinned && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                      <Pin className="h-3 w-3" />
                      Pinned Bulletin
                    </span>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-600">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <span className="font-semibold text-slate-500">Created by: </span>
                      <span className="font-bold text-slate-800">{viewingItem.author_name}</span>
                      {viewingItem.creator_account_status === 'ARCHIVED' && (
                        <span className="ml-1.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Archived
                        </span>
                      )}
                    </div>
                    {viewingItem.creator_role && (
                      <div>
                        <span className="font-semibold text-slate-500">Role: </span>
                        <span className="font-semibold text-slate-800">{viewingItem.creator_role}</span>
                      </div>
                    )}
                    <div>
                      <span className="font-semibold text-slate-500">Created on: </span>
                      <span className="font-semibold text-slate-800">
                        {new Date(viewingItem.created_at).toLocaleDateString('en-US', {
                          month: 'long',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    {viewingItem.last_editor_name && (
                      <div>
                        <span className="font-semibold text-slate-500">Last updated by: </span>
                        <span className="font-semibold text-slate-800">
                          {viewingItem.last_editor_name}
                          {viewingItem.last_editor_role ? ` (${viewingItem.last_editor_role})` : ''}
                        </span>
                      </div>
                    )}
                    {viewingItem.scheduled_at && (
                      <div>
                        <span className="font-semibold text-slate-500">
                          {publicationStatus(viewingItem) === 'SCHEDULED' ? 'Scheduled for ' : 'Last scheduled for '}
                        </span>
                        {manilaTime.format(new Date(viewingItem.scheduled_at))} PST
                        {viewingItem.scheduled_by_name && ` · ${viewingItem.scheduled_by_name}`}
                      </div>
                    )}
                    {viewingItem.published_at && (
                      <div>
                        <span className="font-semibold text-slate-500">Published on </span>
                        {manilaTime.format(new Date(viewingItem.published_at))} PST
                        {viewingItem.published_by_name && ` · ${viewingItem.published_by_name}`}
                      </div>
                    )}
                    {!viewingItem.is_active && viewingItem.archived_at && (
                      <div className="sm:col-span-2 text-amber-900">
                        <span className="font-semibold">Archived on: </span>
                        <span>{new Date(viewingItem.archived_at).toLocaleDateString()}</span>
                        {viewingItem.archived_by_name ? ` by ${viewingItem.archived_by_name}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                <div className={`relative overflow-hidden rounded-2xl border p-4 text-xs leading-relaxed ${viewMeta.cardClass}`}>
                  <span className={`absolute inset-y-0 left-0 w-1.5 ${viewMeta.accentClass}`} aria-hidden="true" />
                  <div className="pl-2">
                    <RichTextContent
                      content={viewingItem.content}
                      className="text-xs leading-relaxed text-slate-700"
                    />
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-600">
                    {!viewingItem.is_active
                      ? 'Archived notice. Restore it to resume management.'
                      : publicationStatus(viewingItem) !== 'PUBLISHED'
                      ? 'Only personnel with announcement management access can view this notice.'
                      : viewingItem.is_public
                      ? 'Visible on the public website.'
                      : 'Visible in the signed-in portal.'}
                  </p>
                  {publicationStatus(viewingItem) === 'PUBLISHED' && !viewingItem.is_public && (
                    <p className="text-xs text-slate-600">Guests will be able to read the headline and full notice.</p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    {viewingItem.is_active ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const target = viewingItem;
                            setViewingItem(null);
                            handleOpenEditModal(target);
                          }}
                          className={ADMIN_BTN_SECONDARY}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Notice
                        </button>
                        {publicationStatus(viewingItem) === 'PUBLISHED' && <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handlePublicVisibility(viewingItem)}
                          className={ADMIN_BTN_SECONDARY}
                        >
                          {viewingItem.is_public ? 'Remove from public website' : 'Show on public website'}
                        </button>}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleRestoreAnnouncement(viewingItem)}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore Notice
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingItem(null)}
                      className={ADMIN_BTN_SECONDARY}
                    >
                      Close Preview
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </AdminModal>

        {/* Confirm Deactivation */}
        <AdminConfirmDialog
          isOpen={deleteTargetId !== null}
          title="Archive announcement?"
          message="The notice and its history will be retained for management. Any pending publication schedule will be cancelled."
          confirmLabel="Deactivate Notice"
          tone="danger"
          busy={submitting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTargetId(null)}
        />
        <AdminConfirmDialog isOpen={cancelTarget !== null} title="Cancel publication schedule?"
          message="The announcement will return to Drafts with its content and creator preserved."
          confirmLabel="Cancel Schedule" busy={submitting}
          onConfirm={() => void handleCancelSchedule()} onCancel={() => setCancelTarget(null)} />
      </div>
    </ProtectedRoute>
  );
}
