'use client';

import { Pagination } from '@/components/ui/Pagination';
import { useLocalPagination } from '@/lib/pagination';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PublicVisibilityBadge, PublicVisibilityCheckbox } from '@/components/admin/PublicVisibilityCheckbox';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  CalendarDays,
  Plus,
  Pencil,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Clock,
  MapPin,
  Send,
  Radio,
  Eye,
  Search,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { SkeletonTableRows } from '@/components/ui/SystemStates';
import { ModuleNotificationBanner } from '@/components/dashboard/UnreadControls';
import {
  AdminPageHeader,
  AdminKpiCard,
  StaffReadOnlyBanner,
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
  getSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  getAdvisories,
  createAdvisory,
  deleteAdvisory,
  setAdvisoryPublicVisibility,
  getScheduleAreas,
  AreaItem,
} from '@/lib/api-client';
import {
  ScheduleItem,
  AdvisoryItem,
  DayOfWeek,
  WasteType,
  AdvisoryType,
  ScheduleCreatePayload,
  AdvisoryCreatePayload,
} from '@/types/schedules';

const DAYS_OF_WEEK: DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

const WASTE_TYPES: WasteType[] = [
  'BIODEGRADABLE',
  'NON_BIODEGRADABLE',
  'RECYCLABLE',
  'SPECIAL_HAZARDOUS',
];

const WASTE_BADGE_MAP: Record<WasteType, string> = {
  BIODEGRADABLE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  NON_BIODEGRADABLE: 'bg-slate-100 text-slate-700 border-slate-200',
  RECYCLABLE: 'bg-sky-50 text-sky-800 border-sky-200',
  SPECIAL_HAZARDOUS: 'bg-rose-50 text-rose-800 border-rose-200',
};

const ADVISORY_BADGE_MAP: Record<AdvisoryType, string> = {
  DELAY: 'bg-amber-50 text-amber-800 border-amber-200',
  ROUTE_CHANGE: 'bg-rose-50 text-rose-800 border-rose-200',
  HOLIDAY_SUSPENSION: 'bg-sky-50 text-sky-800 border-sky-200',
  SPECIAL_COLLECTION: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

function formatWasteLabel(type: WasteType): string {
  switch (type) {
    case 'BIODEGRADABLE':
      return 'Biodegradable';
    case 'NON_BIODEGRADABLE':
      return 'Residual / Non-Bio';
    case 'RECYCLABLE':
      return 'Recyclable';
    case 'SPECIAL_HAZARDOUS':
      return 'Special / Hazardous';
    default:
      return String(type).replace(/_/g, ' ');
  }
}

function formatDayLabel(day: DayOfWeek): string {
  return day.charAt(0) + day.slice(1).toLowerCase();
}

export default function AdminSchedulesPage() {
  const { user, hasPermission } = useAuth();
  const isAdmin = user?.role === 'BARANGAY_ADMIN' && hasPermission('schedules:manage');
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [advisories, setAdvisories] = useState<AdvisoryItem[]>([]);
  const [areas, setAreas] = useState<AreaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [dayFilter, setDayFilter] = useState<string>('ALL');
  const [wasteFilter, setWasteFilter] = useState<string>('ALL');

  // Modals state
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleItem | null>(null);
  const [showAdvisoryModal, setShowAdvisoryModal] = useState(false);
  const [deactivateTargetId, setDeactivateTargetId] = useState<number | null>(null);
  const [deleteAdvisoryTarget, setDeleteAdvisoryTarget] = useState<AdvisoryItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [schedForm, setSchedForm] = useState<ScheduleCreatePayload>({
    area_id: 1,
    day_of_week: 'MONDAY',
    waste_type: 'BIODEGRADABLE',
    start_time: '06:00 AM',
    end_time: '09:00 AM',
    notes: '',
    is_public: true,
  });

  const [advForm, setAdvForm] = useState<AdvisoryCreatePayload>({
    area_id: null,
    title: '',
    message: '',
    advisory_type: 'DELAY',
    effective_date: '',
  });
  const activeAreaIds = new Set(areas.map((area) => area.id));

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (type === 'success') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      if (!silent) setError(null);
      try {
        const [schedRes, advRes, areaList] = await Promise.all([
          getSchedules(),
          getAdvisories(),
          getScheduleAreas(),
        ]);
        setSchedules(schedRes.items);
        setAdvisories(advRes.items);
        setAreas(areaList);
        if (areaList.length > 0 && !schedForm.area_id) {
          setSchedForm((prev) => ({ ...prev, area_id: areaList[0].id }));
        }
      } catch (err) {
        if (!silent) setError('Failed to fetch schedule data.');
        console.error(err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [schedForm.area_id]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeSync(() => loadData(true), { entity: 'schedules' });

  const handleOpenAddSchedule = () => {
    setEditingSchedule(null);
    setSchedForm({
      area_id: areas[0]?.id || 1,
      day_of_week: 'MONDAY',
      waste_type: 'BIODEGRADABLE',
      start_time: '06:00 AM',
      end_time: '09:00 AM',
      notes: '',
      is_public: true,
    });
    setShowScheduleModal(true);
  };

  const handleOpenEditSchedule = (item: ScheduleItem) => {
    setEditingSchedule(item);
    setSchedForm({
      area_id: item.area_id,
      day_of_week: item.day_of_week,
      waste_type: item.waste_type,
      start_time: item.start_time,
      end_time: item.end_time,
      notes: item.notes || '',
      is_public: item.is_public,
    });
    setShowScheduleModal(true);
  };

  const handleCloseScheduleModal = () => {
    setShowScheduleModal(false);
    setEditingSchedule(null);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingSchedule) {
        await updateSchedule(editingSchedule.id, schedForm);
        showToast('success', 'Collection schedule slot updated.');
      } else {
        await createSchedule(schedForm);
        showToast('success', 'New collection schedule slot created.');
      }
      setShowScheduleModal(false);
      setEditingSchedule(null);
      setSchedForm({
        area_id: areas[0]?.id || 1,
        day_of_week: 'MONDAY',
        waste_type: 'BIODEGRADABLE',
        start_time: '06:00 AM',
        end_time: '09:00 AM',
        notes: '',
        is_public: true,
      });
      await loadData();
    } catch (err: unknown) {
      showToast(
        'error',
        (err as Error).message || `Failed to ${editingSchedule ? 'update' : 'create'} schedule.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteSchedule = async () => {
    if (deactivateTargetId === null) return;
    setSubmitting(true);
    try {
      await deleteSchedule(deactivateTargetId);
      setDeactivateTargetId(null);
      showToast('success', 'Collection schedule slot deactivated.');
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to deactivate schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAdvisory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await createAdvisory(advForm);
      setShowAdvisoryModal(false);
      setAdvForm({
        area_id: null,
        title: '',
        message: '',
        advisory_type: 'DELAY',
        effective_date: '',
      });
      showToast('success', 'Service advisory broadcasted and email notices queued.');
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to broadcast advisory.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteAdvisory = async () => {
    if (!deleteAdvisoryTarget) return;
    setSubmitting(true);
    try {
      await deleteAdvisory(deleteAdvisoryTarget.id);
      setDeleteAdvisoryTarget(null);
      showToast('success', 'Route advisory removed and email notices queued.');
      await loadData();
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to remove advisory.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvisoryPublicVisibility = async (advisory: AdvisoryItem) => {
    setSubmitting(true);
    try {
      const result = await setAdvisoryPublicVisibility(advisory.id, !advisory.is_public);
      await loadData(true);
      showToast('success', result.is_public ? 'Advisory is visible on the public website.' : 'Advisory was removed from the public website.');
    } catch (err: unknown) {
      showToast('error', (err as Error).message || 'Failed to update public visibility.');
    } finally {
      setSubmitting(false);
    }
  };

  const advisoryPage = useLocalPagination(advisories);
  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedules.filter((slot) => {
      if (dayFilter !== 'ALL' && slot.day_of_week !== dayFilter) return false;
      if (wasteFilter !== 'ALL' && slot.waste_type !== wasteFilter) return false;
      if (!q) return true;
      const areaLabel = (slot.area_name || `Purok ${slot.area_id}`).toLowerCase();
      return (
        areaLabel.includes(q) ||
        slot.day_of_week.toLowerCase().includes(q) ||
        slot.waste_type.toLowerCase().includes(q) ||
        (slot.notes || '').toLowerCase().includes(q)
      );
    });
  }, [schedules, searchQuery, dayFilter, wasteFilter]);

  const coveredPuroks = useMemo(() => {
    if (areas.length > 0) return areas.length;
    return new Set(schedules.map((s) => s.area_id)).size;
  }, [areas, schedules]);

  const schedulePage = useLocalPagination(filteredSchedules, JSON.stringify([searchQuery, dayFilter, wasteFilter]), 20);

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      moduleName="Collection Schedules & Advisories"
    >
      <div className="space-y-6">
        <AdminPageHeader
          badge={isAdmin ? 'Barangay Admin Authorization' : 'Barangay Operations · View Access'}
          title="Collection Schedules & Advisories"
          description="Coordinate weekly Barangay Sabang garbage collection routes, designated waste streams, and live route advisories across every purok."
          icon={CalendarDays}
          actions={
            <>
              <button
                type="button"
                onClick={() => loadData()}
                className={ADMIN_BTN_GHOST_LIGHT}
                title="Refresh collection timetable"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAdvisoryModal(true)}
                    className={ADMIN_BTN_GHOST_LIGHT}
                  >
                    <Radio className="h-4 w-4 text-amber-300" />
                    Broadcast Advisory
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenAddSchedule}
                    className={ADMIN_BTN_LIME}
                  >
                    <Plus className="h-4 w-4" />
                    Add Collection Slot
                  </button>
                </>
              )}
            </>
          }
        />

        {!isAdmin && (
          <StaffReadOnlyBanner description="Weekly pickup slots and emergency route advisories are governed by Barangay Administrators. You may inspect assigned purok windows and active notices below." />
        )}

        <ModuleNotificationBanner
          module="schedules"
          title="Collection schedule & advisory updates"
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

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <AdminKpiCard
            label="Active Pickup Slots"
            value={schedules.length}
            hint="Weekly route assignments"
            icon={CalendarDays}
            tone="emerald"
          />
          <AdminKpiCard
            label="Covered Puroks"
            value={coveredPuroks}
            hint="Barangay Sabang zones"
            icon={MapPin}
            tone="sky"
          />
          <AdminKpiCard
            label="Active Advisories"
            value={advisories.length}
            hint={advisories.length > 0 ? 'Live route disruptions / shifts' : 'Routes running smoothly'}
            icon={AlertTriangle}
            tone={advisories.length > 0 ? 'amber' : 'slate'}
            pulseDot={advisories.length > 0}
          />
        </div>

        {/* Active Advisories Panel */}
        <section className={`${ADMIN_SURFACE} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-950/10 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <Radio className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className={`${ADMIN_DISPLAY} text-base font-extrabold text-emerald-950`}>
                  Active Route Advisories
                </h2>
                <p className="text-xs text-slate-500">
                  Real-time delay notices, holiday shifts, and special collections visible to residents
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
              {advisories.length} active
            </span>
          </div>

          {loading && advisories.length === 0 ? (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {[1, 2].map((n) => (
                <div key={n} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              ))}
            </div>
          ) : advisories.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-emerald-900/15 bg-emerald-50/40 p-5 text-center">
              <p className="text-sm font-semibold text-emerald-900">
                No active collection route advisories
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                All Barangay Sabang waste collection routes are operating on their standard schedule.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {advisoryPage.items.map((adv) => (
                <div
                  key={adv.id}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 transition-colors hover:bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                        ADVISORY_BADGE_MAP[adv.advisory_type] || ADVISORY_BADGE_MAP.DELAY
                      }`}
                    >
                      {adv.advisory_type.replace(/_/g, ' ')}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-500">
                        {adv.area_name || 'All Barangay Areas'}
                        {adv.effective_date ? ` · Effective ${adv.effective_date}` : ''}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteAdvisoryTarget(adv)}
                          title="Delete advisory"
                          aria-label={`Delete advisory ${adv.title}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{adv.title}</h3>
                    <PublicVisibilityBadge visible={Boolean(adv.is_public && adv.is_active && (adv.area_id == null || activeAreaIds.has(adv.area_id)))} />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{adv.message}</p>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleAdvisoryPublicVisibility(adv)}
                      aria-label={`${adv.is_public ? 'Remove from public website' : 'Show on public website'}: ${adv.title}`}
                      className={`${ADMIN_BTN_SECONDARY} mt-3`}
                    >
                      {adv.is_public ? 'Remove from public website' : 'Show on public website'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <Pagination {...advisoryPage.controls} total={advisories.length} label="advisories" />

        {/* Weekly Timetable Directory */}
        <section className={`${ADMIN_SURFACE} overflow-hidden`}>
          <div className="flex flex-col gap-4 border-b border-emerald-950/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className={`${ADMIN_DISPLAY} text-base font-extrabold text-emerald-950`}>
                Weekly Timetable Directory
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {filteredSchedules.length} of {schedules.length} pickup slots shown
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search area, notes, day..."
                  aria-label="Search collection schedules"
                  className={`${ADMIN_INPUT} py-2 pl-10 pr-3 text-xs`}
                />
              </div>
              <select
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                aria-label="Filter by day of week"
                className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
              >
                <option value="ALL">All Days</option>
                {DAYS_OF_WEEK.map((d) => (
                  <option key={d} value={d}>
                    {formatDayLabel(d)}
                  </option>
                ))}
              </select>
              <select
                value={wasteFilter}
                onChange={(e) => setWasteFilter(e.target.value)}
                aria-label="Filter by waste category"
                className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
              >
                <option value="ALL">All Waste Types</option>
                {WASTE_TYPES.map((w) => (
                  <option key={w} value={w}>
                    {formatWasteLabel(w)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && schedules.length === 0 ? (
            <SkeletonTableRows rows={5} columns={6} />
          ) : filteredSchedules.length === 0 ? (
            <div className="p-12 text-center">
              <CalendarDays className="mx-auto h-10 w-10 text-emerald-800/30" />
              <h3 className="mt-3 text-sm font-bold text-slate-800">
                No matching collection schedule slots
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Adjust your day/waste filters or add a new collection route slot.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-emerald-900/10 bg-[#f0f7f2]">
                    <th className={ADMIN_TH}>Day</th>
                    <th className={ADMIN_TH}>Area / Purok</th>
                    <th className={ADMIN_TH}>Collection Window</th>
                    <th className={ADMIN_TH}>Waste Stream</th>
                    <th className={ADMIN_TH}>Route Notes</th>
                    <th className={`${ADMIN_TH} text-right`}>
                      {isAdmin ? 'Actions' : 'Access'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {schedulePage.items.map((slot) => (
                    <tr
                      key={slot.id}
                      className="transition-colors hover:bg-emerald-50/40"
                    >
                      <td className="px-4 py-3.5 font-bold text-emerald-950">
                        {formatDayLabel(slot.day_of_week)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                          {slot.area_name || `Area #${slot.area_id}`}
                        </span>
                        <div className="mt-1">
                          <PublicVisibilityBadge visible={Boolean(slot.is_public && slot.is_active && activeAreaIds.has(slot.area_id))} />
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          <Clock className="h-3.5 w-3.5 text-emerald-700" />
                          {slot.start_time} - {slot.end_time}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            WASTE_BADGE_MAP[slot.waste_type] || WASTE_BADGE_MAP.BIODEGRADABLE
                          }`}
                        >
                          {slot.waste_type}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-xs text-slate-600">
                        {slot.notes ? (
                          <span className="line-clamp-2">{slot.notes}</span>
                        ) : (
                          <span className="italic text-slate-400">Standard curb pickup</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {isAdmin ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditSchedule(slot)}
                              title="Edit schedule"
                              aria-label="Edit schedule"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeactivateTargetId(slot.id)}
                              title="Deactivate schedule"
                              aria-label="Deactivate schedule"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                            <Eye className="h-3 w-3 text-slate-500" />
                            View Only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="p-3"><Pagination {...schedulePage.controls} total={filteredSchedules.length} label="schedule slots" /></div>
            </div>
          )}
        </section>

        {/* Create / Edit Schedule Modal */}
        <AdminModal
          isOpen={showScheduleModal}
          onClose={handleCloseScheduleModal}
          title={editingSchedule ? 'Edit Collection Schedule Slot' : 'Add Collection Schedule Slot'}
          subtitle="Assign day, purok zone, collection window, and waste classification."
          icon={CalendarDays}
        >
          <form onSubmit={handleSaveSchedule} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Target Area / Purok
                </label>
                <select
                  value={schedForm.area_id}
                  onChange={(e) =>
                    setSchedForm({ ...schedForm, area_id: Number(e.target.value) })
                  }
                  className={ADMIN_SELECT}
                  required
                >
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                  {areas.length === 0 && <option value={1}>Purok 1</option>}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Day of Week
                </label>
                <select
                  value={schedForm.day_of_week}
                  onChange={(e) =>
                    setSchedForm({ ...schedForm, day_of_week: e.target.value as DayOfWeek })
                  }
                  className={ADMIN_SELECT}
                  required
                >
                  {DAYS_OF_WEEK.map((d) => (
                    <option key={d} value={d}>
                      {formatDayLabel(d)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Waste Category
              </label>
              <select
                value={schedForm.waste_type}
                onChange={(e) =>
                  setSchedForm({ ...schedForm, waste_type: e.target.value as WasteType })
                }
                className={ADMIN_SELECT}
                required
              >
                {WASTE_TYPES.map((w) => (
                  <option key={w} value={w}>
                    {formatWasteLabel(w)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Start Time
                </label>
                <input
                  type="text"
                  value={schedForm.start_time}
                  onChange={(e) =>
                    setSchedForm({ ...schedForm, start_time: e.target.value })
                  }
                  placeholder="06:00 AM"
                  className={ADMIN_INPUT}
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  End Time
                </label>
                <input
                  type="text"
                  value={schedForm.end_time}
                  onChange={(e) =>
                    setSchedForm({ ...schedForm, end_time: e.target.value })
                  }
                  placeholder="09:00 AM"
                  className={ADMIN_INPUT}
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Operational Notes
              </label>
              <textarea
                rows={3}
                value={schedForm.notes || ''}
                onChange={(e) => setSchedForm({ ...schedForm, notes: e.target.value })}
                placeholder="Instructions for residents or collection truck routing notes..."
                className={ADMIN_INPUT}
              />
            </div>

            <PublicVisibilityCheckbox
              checked={schedForm.is_public}
              onChange={(is_public) => setSchedForm({ ...schedForm, is_public })}
              description="Guests can see the service area, collection day, time, and waste type. Operational notes stay in the portal."
            />

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleCloseScheduleModal}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting} className={ADMIN_BTN_PRIMARY}>
                {submitting
                  ? 'Saving...'
                  : editingSchedule
                  ? 'Save Changes'
                  : 'Create Slot'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Broadcast Advisory Modal */}
        <AdminModal
          isOpen={showAdvisoryModal}
          onClose={() => setShowAdvisoryModal(false)}
          title="Broadcast Service Advisory"
          subtitle="Send an urgent collection delay, route adjustment, or special pickup notice."
          icon={Radio}
        >
          <form onSubmit={handleCreateAdvisory} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Advisory Type
                </label>
                <select
                  value={advForm.advisory_type}
                  onChange={(e) =>
                    setAdvForm({
                      ...advForm,
                      advisory_type: e.target.value as AdvisoryType,
                    })
                  }
                  className={ADMIN_SELECT}
                  required
                >
                  <option value="DELAY">Collection Delay</option>
                  <option value="ROUTE_CHANGE">Route Change</option>
                  <option value="HOLIDAY_SUSPENSION">Holiday Suspension</option>
                  <option value="SPECIAL_COLLECTION">Special Collection</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Affected Area
                </label>
                <select
                  value={advForm.area_id ?? ''}
                  onChange={(e) =>
                    setAdvForm({
                      ...advForm,
                      area_id: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className={ADMIN_SELECT}
                >
                  <option value="">All Barangay Areas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Advisory Headline
              </label>
              <input
                type="text"
                value={advForm.title}
                onChange={(e) => setAdvForm({ ...advForm, title: e.target.value })}
                placeholder="e.g. Truck Dispatch Delayed by 2 Hours"
                className={ADMIN_INPUT}
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Effective Date
              </label>
              <input
                type="text"
                value={advForm.effective_date || ''}
                onChange={(e) => setAdvForm({ ...advForm, effective_date: e.target.value })}
                placeholder="e.g. October 18, 2026"
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Details for Residents
              </label>
              <textarea
                rows={3}
                value={advForm.message}
                onChange={(e) => setAdvForm({ ...advForm, message: e.target.value })}
                placeholder="Explain the route impact and adjusted collection instructions..."
                className={ADMIN_INPUT}
                required
              />
            </div>

            <PublicVisibilityCheckbox
              checked={advForm.is_public}
              onChange={(is_public) => setAdvForm({ ...advForm, is_public })}
              description="Select this for community-wide information after reviewing the full advisory."
            />

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowAdvisoryModal(false)}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting} className={ADMIN_BTN_PRIMARY}>
                <Send className="h-4 w-4" />
                {submitting ? 'Broadcasting...' : 'Broadcast Advisory'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Deactivate Confirmation Dialog */}
        <AdminConfirmDialog
          isOpen={deactivateTargetId !== null}
          title="Deactivate Collection Schedule?"
          message="This removes the pickup slot from the active resident timetable. Historical logs remain preserved."
          confirmLabel="Deactivate Slot"
          tone="danger"
          busy={submitting}
          onConfirm={handleConfirmDeleteSchedule}
          onCancel={() => setDeactivateTargetId(null)}
        />

        {/* Delete Advisory Confirmation Dialog */}
        <AdminConfirmDialog
          isOpen={deleteAdvisoryTarget !== null}
          title="Delete Route Advisory?"
          message={`This removes "${deleteAdvisoryTarget?.title ?? 'this advisory'}" from active resident notices and notifies affected users via email.`}
          confirmLabel="Delete Advisory"
          tone="danger"
          busy={submitting}
          onConfirm={handleConfirmDeleteAdvisory}
          onCancel={() => setDeleteAdvisoryTarget(null)}
        />
      </div>
    </ProtectedRoute>
  );
}
