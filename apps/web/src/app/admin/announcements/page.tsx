'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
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
  deleteAnnouncement,
} from '@/lib/api-client';
import {
  AnnouncementItem,
  AnnouncementCategory,
  AnnouncementCreatePayload,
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

export default function AdminAnnouncementsPage() {
  const { isEntityUnread, markEntityRead } = useOptionalNotifications();
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [viewingItem, setViewingItem] = useState<AnnouncementItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Modal & form state
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAnnouncements();
      setAnnouncements(res.items);
    } catch (err) {
      setError('Failed to fetch announcements.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeSync(loadData, { entity: 'announcements' });

  const handleOpenModal = () => {
    setModalError(null);
    setForm({
      title: '',
      content: '',
      category: 'GENERAL',
      is_pinned: false,
    });
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setModalError(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const cleanTitle = form.title.trim();
    const cleanContent = form.content.trim();

    if (cleanTitle.length < 5) {
      setModalError('Announcement headline must be at least 5 characters long.');
      return;
    }
    if (cleanContent.length < 10) {
      setModalError('Full content & instructions must be at least 10 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      await createAnnouncement({
        ...form,
        title: cleanTitle,
        content: cleanContent,
      });
      setShowModal(false);
      setForm({
        title: '',
        content: '',
        category: 'GENERAL',
        is_pinned: false,
      });
      showToast('success', 'Official notice published successfully to community bulletins.');
      await loadData();
    } catch (err: unknown) {
      const errorMsg = (err as Error).message || 'Failed to publish announcement.';
      setModalError(errorMsg);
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
      showToast('success', 'Announcement deactivated and removed from resident bulletins.');
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to deactivate announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredAnnouncements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return announcements.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        (item.author_name || '').toLowerCase().includes(q)
      );
    });
  }, [announcements, searchQuery, categoryFilter]);

  const pinnedCount = useMemo(
    () => announcements.filter((a) => a.is_pinned).length,
    [announcements]
  );
  const emergencyCount = useMemo(
    () => announcements.filter((a) => a.category === 'EMERGENCY').length,
    [announcements]
  );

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
                onClick={loadData}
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
            onDismiss={() => setError(null)}
          />
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <AdminKpiCard
            label="Published Bulletins"
            value={announcements.length}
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
                Published Bulletins ({filteredAnnouncements.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Click any headline to preview the resident bulletin and mark it as read.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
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
                  <th className={ADMIN_TH}>Date Published</th>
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
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              CATEGORY_BADGE_MAP[item.category] || CATEGORY_BADGE_MAP.GENERAL
                            }`}
                          >
                            {item.category}
                          </span>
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
                        <td className="px-4 py-3.5 font-medium text-slate-700">
                          {item.author_name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">
                          {new Date(item.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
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
                            <button
                              type="button"
                              onClick={() => setDeleteTargetId(item.id)}
                              title="Deactivate announcement"
                              aria-label="Deactivate announcement"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Compose Notice Modal */}
        <AdminModal
          isOpen={showModal}
          onClose={handleCloseModal}
          title="Compose Official Barangay Notice"
          subtitle="Broadcast schedules, clean-up drives, or RA 9003 advisories to residents."
          icon={Megaphone}
          maxWidthClass="max-w-lg"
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
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Full Content &amp; Instructions
              </label>
              <textarea
                rows={4}
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="Provide full details, meeting location, times, and compliance guidelines..."
                className={ADMIN_INPUT}
                required
              />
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

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleCloseModal}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting} className={ADMIN_BTN_PRIMARY}>
                {submitting ? 'Publishing...' : 'Publish Notice'}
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
          {viewingItem && (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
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

              <div className="whitespace-pre-line rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-700">
                {viewingItem.content}
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setViewingItem(null)}
                  className={ADMIN_BTN_SECONDARY}
                >
                  Close Preview
                </button>
              </div>
            </div>
          )}
        </AdminModal>

        {/* Confirm Deactivation */}
        <AdminConfirmDialog
          isOpen={deleteTargetId !== null}
          title="Deactivate Published Announcement?"
          message="This removes the notice from resident feeds while retaining the record for administrative logs."
          confirmLabel="Deactivate Notice"
          tone="danger"
          busy={submitting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTargetId(null)}
        />
      </div>
    </ProtectedRoute>
  );
}
