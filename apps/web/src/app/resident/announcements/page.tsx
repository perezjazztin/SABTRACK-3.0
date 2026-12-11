'use client';

import { useRealtimeSync } from '@/lib/use-realtime-sync';

import { Pagination } from '@/components/ui/Pagination';
import { useDebouncedSearch, usePagedListing } from '@/lib/pagination';
import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bricolage_Grotesque } from 'next/font/google';
import {
  Bell,
  Pin,
  Calendar,
  AlertTriangle,
  Sparkles,
  ShieldAlert,
  FileText,
  Search,
  RefreshCw,
  User,
  Plus,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { getPortalBasePath } from '@/lib/portal-routes';
import { getAnnouncements } from '@/lib/api-client';
import { useOptionalNotifications } from '@/lib/notification-context';
import { MarkAllReadButton, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import { AnnouncementItem, AnnouncementCategory } from '@/types/announcements';
import { getAnnouncementPriorityMeta } from '@/lib/announcement-formatting';
import { RichTextContent } from '@/components/announcements/RichTextContent';
import { PortalNavigationSkeleton, SkeletonCardList } from '@/components/ui/SystemStates';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';

// Filter tabs for switching between bulletin categories.
const CATEGORY_TABS: { key: string; label: string; icon: React.ElementType }[] = [
  { key: 'ALL', label: 'All notices', icon: Bell },
  { key: 'CLEANUP_DRIVE', label: 'Clean-up drives', icon: Sparkles },
  { key: 'HOLIDAY_SCHEDULE', label: 'Holiday shifts', icon: Calendar },
  { key: 'EMERGENCY', label: 'Emergency', icon: AlertTriangle },
  { key: 'POLICY_UPDATE', label: 'RA 9003 policies', icon: ShieldAlert },
  { key: 'GENERAL', label: 'General', icon: FileText },
];

// Colour, label and icon for each announcement category.
const CATEGORY_CONFIG: Record<
  AnnouncementCategory,
  { label: string; chip: string; accent: string; iconBox: string; icon: React.ElementType }
> = {
  GENERAL: {
    label: 'General notice',
    chip: 'bg-slate-100 text-slate-700',
    accent: 'bg-slate-300',
    iconBox: 'bg-slate-100 text-slate-600',
    icon: FileText,
  },
  CLEANUP_DRIVE: {
    label: 'Clean-up drive',
    chip: 'bg-emerald-50 text-emerald-800',
    accent: 'bg-emerald-500',
    iconBox: 'bg-emerald-100 text-emerald-700',
    icon: Sparkles,
  },
  HOLIDAY_SCHEDULE: {
    label: 'Holiday schedule',
    chip: 'bg-sky-50 text-sky-800',
    accent: 'bg-sky-500',
    iconBox: 'bg-sky-100 text-sky-700',
    icon: Calendar,
  },
  EMERGENCY: {
    label: 'Emergency alert',
    chip: 'bg-rose-50 text-rose-800',
    accent: 'bg-rose-500',
    iconBox: 'bg-rose-100 text-rose-700',
    icon: AlertTriangle,
  },
  POLICY_UPDATE: {
    label: 'RA 9003 policy',
    chip: 'bg-violet-50 text-violet-800',
    accent: 'bg-violet-500',
    iconBox: 'bg-violet-100 text-violet-700',
    icon: ShieldAlert,
  },
};

const cleanName = (n: string) => n.replace(/\s*\(\s*fictional\s*\)/gi, '').trim();

const formatResidentPublisher = (item: AnnouncementItem) =>
  item.published_by && item.author_name === 'Barangay Sabang'
    ? `Published by ${item.published_by}`
    : `Issued by ${cleanName(item.author_name)}`;

const fmtDate = (iso: string, withYear = true) =>
  new Date(iso).toLocaleDateString('en-PH', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
  });

// Public community bulletin board for residents to view official barangay waste advisories.
function ResidentAnnouncementsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const { user } = useAuth();
  const canManage = user?.role === 'BARANGAY_STAFF' || user?.role === 'BARANGAY_ADMIN';
  const { isEntityUnread, markEntityRead } = useOptionalNotifications();

  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>(() => searchParams?.get('category') || 'ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Synchronize state with URL search param
  const queryCat = searchParams?.get('category');
  useEffect(() => {
    if (queryCat) {
      setSelectedCategory(queryCat);
    }
  }, [queryCat]);

  const handleCategoryChange = (key: string) => {
    setSelectedCategory(key);
    if (router && typeof router.replace === 'function') {
      const url = key === 'ALL' ? '/resident/announcements' : `/resident/announcements?category=${key}`;
      router.replace(url, { scroll: false });
    }
  };

  // Retrieves public notices matching the selected category filter.
  const search = useDebouncedSearch(searchQuery);
  const loadPage = useCallback((page: number, pageSize: number) => getAnnouncements(
    selectedCategory === 'ALL' ? undefined : selectedCategory,
    { page, pageSize, search: search || undefined },
  ), [selectedCategory, search]);
  const { data, loading, error, refresh: loadData, controls } = usePagedListing(
    loadPage, JSON.stringify([selectedCategory, search]),
  );
  const announcements = data?.items ?? [];
  const filtered = announcements;
  useRealtimeSync(() => loadData(true), { entity: 'announcements' });

  const pinnedItems = filtered.filter((a) => a.is_pinned);
  const regularItems = filtered.filter((a) => !a.is_pinned);
  const pinnedCount = data?.counts?.pinned ?? pinnedItems.length;
  const emergencyCount = data?.counts?.emergency ?? announcements.filter((a) => a.category === 'EMERGENCY').length;

  return (
    <div className={`${display.variable} space-y-4`}>
      {/* Header */}
      <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-[0_24px_60px_-28px_rgba(6,78,59,0.65)] sm:p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[26rem] w-[26rem] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-10 -top-10 h-[17rem] w-[17rem] rounded-full border border-white/10" />
        <Bell className="pointer-events-none absolute -right-4 top-4 h-44 w-44 rotate-12 text-white/[0.05]" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-28 left-1/4 h-60 w-60 rounded-full bg-[#b6f23a]/10 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-emerald-50/75">
              Official notices from the Barangay Sabang Council.
            </p>
            <h1 className={`${D} mt-1 text-2xl font-extrabold leading-tight tracking-tight sm:text-[2rem]`}>
              Announcements &amp; advisories
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-semibold">
                <span className="h-2 w-2 rounded-full bg-[#b6f23a]" />
                {(data?.counts?.published ?? data?.total ?? 0)} {(data?.counts?.published ?? data?.total) === 1 ? 'notice' : 'notices'}
              </span>
              {pinnedCount > 0 && (
                <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-semibold">
                  <Pin className="h-3 w-3 text-[#d5fb8a]" />
                  {pinnedCount} pinned
                </span>
              )}
              {emergencyCount > 0 && (
                <span className="inline-flex items-center gap-2 rounded-full bg-rose-500/25 px-3 py-1 font-semibold">
                  <span className="h-2 w-2 rounded-full bg-rose-300" />
                  {emergencyCount} emergency
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MarkAllReadButton
              module="announcements"
              className="h-11 rounded-xl border-white/25 bg-white/15 px-4 text-sm text-white hover:bg-[#b6f23a] hover:text-[#082f23]"
            />
            <button
              onClick={() => loadData()}
              disabled={loading}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManage && (
              <Link
                href={`${getPortalBasePath(user?.role)}/announcements`}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#b6f23a] px-5 text-sm font-bold text-[#082f23] transition-colors hover:bg-[#c6f75c]"
              >
                <Plus className="h-4 w-4" />
                Compose notice
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Filter and search bar */}
      <div className="flex flex-col items-stretch gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto">
          {CATEGORY_TABS.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = selectedCategory === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => handleCategoryChange(tab.key)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-civic-forest text-white shadow-neu-green'
                    : 'text-slate-600 hover:text-civic-forest hover:bg-emerald-50/70'
                }`}
              >
                <TabIcon className={`h-4 w-4 ${isActive ? 'text-[#b6f23a]' : ''}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery} maxLength={200}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search announcements"
            aria-label="Search announcements"
            className="w-full rounded-xl border border-slate-200 bg-[#f4f8f5] py-2.5 pl-9 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Pinned announcements */}
      {pinnedItems.length > 0 && (
        <section className="space-y-2.5">
          <h2 className={`${D} flex items-center gap-1.5 px-1 text-base font-bold text-[#082f23]`}>
            <Pin className="h-4 w-4 text-emerald-700" />
            Pinned
          </h2>
          <div className="space-y-3">
            {pinnedItems.map((item) => {
              const config = CATEGORY_CONFIG[item.category] ?? CATEGORY_CONFIG.GENERAL;
              const priority = getAnnouncementPriorityMeta(item.category, item.is_pinned);
              const IconComp = config.icon;
              const PriorityIcon = priority.priorityIcon;
              const unread = isEntityUnread('announcement', item.id);
              const handleOpenNotice = () => {
                setSelectedAnnouncement(item);
                void markEntityRead('announcement', item.id);
              };

              return (
                <article
                  key={item.id}
                  className={`relative overflow-hidden rounded-3xl border p-5 shadow-sm sm:p-6 ${
                    priority.tier === 'urgent'
                      ? 'border-rose-300 bg-gradient-to-br from-rose-50 via-white to-rose-50/50'
                      : priority.tier === 'important'
                      ? 'border-amber-300/90 bg-gradient-to-br from-amber-50/75 via-white to-white'
                      : 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white'
                  } ${unread ? 'ring-2 ring-[#b6f23a]/70' : ''}`}
                >
                  <span className={`absolute inset-y-0 left-0 w-1.5 ${priority.accentClass}`} />
                  <div className="flex gap-4">
                    <span
                      className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:flex ${priority.iconBoxClass}`}
                    >
                      <IconComp className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-xs font-bold text-[#082f23]">
                            <Pin className="h-3 w-3" />
                            Featured
                          </span>
                          {priority.tier !== 'general' && (
                            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${priority.priorityBadgeClass}`}>
                              <PriorityIcon className="h-3 w-3" aria-hidden="true" />
                              {priority.priorityLabel}
                            </span>
                          )}
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${priority.chipClass}`}>
                            {config.label}
                          </span>
                          {unread && <UnreadDotPill label="New" />}
                        </div>
                        <span className="text-xs text-slate-500">{fmtDate(item.published_at ?? item.created_at)}</span>
                      </div>

                      <h3 className={`${D} mt-2 text-xl font-bold leading-snug ${priority.titleClass}`}>{item.title}</h3>
                      <div className="mt-1.5 max-w-3xl">
                        <RichTextContent
                          content={item.content}
                          compact
                          className="text-sm leading-relaxed text-slate-700"
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                          <User className="h-3.5 w-3.5 text-slate-400" />
                          {formatResidentPublisher(item)}
                        </p>
                        <button
                          type="button"
                          onClick={handleOpenNotice}
                          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 transition-colors hover:bg-[#b6f23a]/35"
                        >
                          {unread ? 'Read notice' : 'View notice'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Regular announcements */}
      <section className="space-y-2.5">
        {pinnedItems.length > 0 && regularItems.length > 0 && (
          <h2 className={`${D} px-1 text-base font-bold text-[#082f23]`}>All advisories</h2>
        )}

        {loading && announcements.length === 0 ? (
          <SkeletonCardList count={4} columns={2} />
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Bell className="h-6 w-6" />
            </div>
            <h3 className={`${D} text-base font-bold text-[#082f23]`}>No announcements found</h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
              {searchQuery
                ? 'Nothing matches your search. Try a different word or clear the search.'
                : 'There are no published advisories in this category yet.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {regularItems.map((item) => {
              const config = CATEGORY_CONFIG[item.category] ?? CATEGORY_CONFIG.GENERAL;
              const priority = getAnnouncementPriorityMeta(item.category, item.is_pinned);
              const PriorityIcon = priority.priorityIcon;
              const unread = isEntityUnread('announcement', item.id);
              const handleOpenNotice = () => {
                setSelectedAnnouncement(item);
                void markEntityRead('announcement', item.id);
              };

              return (
                <article
                  key={item.id}
                  className={`group relative flex flex-col justify-between gap-3 overflow-hidden rounded-3xl border p-5 shadow-sm transition-shadow hover:shadow-md ${
                    priority.cardClass
                  } ${unread ? 'ring-2 ring-[#b6f23a]/60' : ''}`}
                >
                  <span className={`absolute inset-y-0 left-0 w-1.5 ${priority.accentClass}`} />
                  <div className="space-y-2 pl-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {priority.tier !== 'general' && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${priority.priorityBadgeClass}`}
                          >
                            <PriorityIcon className="h-3 w-3" aria-hidden="true" />
                            {priority.priorityLabel}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${priority.chipClass}`}
                        >
                          {config.label}
                        </span>
                        {unread && <UnreadDotPill label="New" />}
                      </div>
                      <span className="text-xs text-slate-500">{fmtDate(item.published_at ?? item.created_at, false)}</span>
                    </div>

                    <h3 className={`${D} text-base font-bold leading-snug ${priority.titleClass}`}>{item.title}</h3>
                    <RichTextContent
                      content={item.content}
                      compact
                      className="text-sm leading-relaxed text-slate-600"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pl-1 pt-3">
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      {item.published_by && item.author_name === 'Barangay Sabang'
                        ? item.published_by
                        : cleanName(item.author_name)}
                    </p>
                    <button
                      type="button"
                      onClick={handleOpenNotice}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 transition-colors hover:bg-[#b6f23a]/35"
                    >
                      {unread ? 'Read notice' : 'View notice'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Pagination {...controls} total={data?.total ?? 0} label="announcements" />

      {selectedAnnouncement && (() => {
        const selectedPriority = getAnnouncementPriorityMeta(
          selectedAnnouncement.category,
          selectedAnnouncement.is_pinned,
        );
        const SelectedPriorityIcon = selectedPriority.priorityIcon;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedAnnouncement.title}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedPriority.tier !== 'general' && (
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${selectedPriority.priorityBadgeClass}`}>
                        <SelectedPriorityIcon className="h-3 w-3" aria-hidden="true" />
                        {selectedPriority.priorityLabel}
                      </span>
                    )}
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${selectedPriority.chipClass}`}>
                      {(CATEGORY_CONFIG[selectedAnnouncement.category] ?? CATEGORY_CONFIG.GENERAL).label}
                    </span>
                  </div>
                  <h3 className={`${D} mt-2 text-xl font-extrabold ${selectedPriority.titleClass}`}>
                    {selectedAnnouncement.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {fmtDate(selectedAnnouncement.published_at ?? selectedAnnouncement.created_at)} · {formatResidentPublisher(selectedAnnouncement)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAnnouncement(null)}
                  aria-label="Close notice"
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="max-h-[55vh] overflow-y-auto pr-1">
                <RichTextContent
                  content={selectedAnnouncement.content}
                  className="text-sm leading-relaxed text-slate-700"
                />
              </div>
              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedAnnouncement(null)}
                  className="rounded-xl bg-[#082f23] px-4 py-2 text-xs font-bold text-white hover:bg-[#0b5d3f]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default function ResidentAnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton mode="content" label="Loading Barangay Sabang notices..." />
      }
    >
      <ResidentAnnouncementsContent />
    </Suspense>
  );
}
