'use client';

import { Pagination } from '@/components/ui/Pagination';
import { useDebouncedSearch, usePagedListing } from '@/lib/pagination';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Megaphone, Pin } from 'lucide-react';
import { ApiClientError, getPublicAnnouncement, getPublicAnnouncementPage } from '@/lib/api-client';
import { getAnnouncementPriorityMeta } from '@/lib/announcement-formatting';
import { RichTextContent } from '@/components/announcements/RichTextContent';
import type { AnnouncementCategory } from '@/types/announcements';
import type { PublicAnnouncement } from '@/types/public-services';
import {
  publicCard, PublicData, publicFocus, publicHeading, publicInput, PublicIntro, publicLink, PublicPage,
} from './PublicPage';

const categoryLabels: Record<AnnouncementCategory, string> = {
  GENERAL: 'General notice',
  CLEANUP_DRIVE: 'Clean-up drive',
  HOLIDAY_SCHEDULE: 'Holiday schedule',
  EMERGENCY: 'Emergency',
  POLICY_UPDATE: 'Policy update',
};

const dateFormatter = new Intl.DateTimeFormat('en-PH', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Manila',
});

function AnnouncementMeta({ item }: { item: PublicAnnouncement }) {
  const meta = getAnnouncementPriorityMeta(item.category, item.is_pinned);
  const PriorityIcon = meta.priorityIcon;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm font-semibold text-slate-600">
      {meta.tier !== 'general' && (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${meta.priorityBadgeClass}`}>
          <PriorityIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {meta.priorityLabel}
        </span>
      )}
      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${meta.chipClass}`}>
        {categoryLabels[item.category]}
      </span>
      {item.is_pinned && (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
          Featured
        </span>
      )}
      <span className="text-xs font-medium text-slate-600">
        Published by {item.published_by || 'Barangay Sabang'}
      </span>
      <time dateTime={item.published_at ?? item.created_at} className="text-xs font-medium text-slate-500">
        {dateFormatter.format(new Date(item.published_at ?? item.created_at))}
      </time>
    </div>
  );
}

function BulletinGroup({ title, items }: { title: string; items: PublicAnnouncement[] }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className={`${publicHeading} text-2xl`}>{title}</h2>
      <ul className="grid gap-4 md:grid-cols-2">
        {items.map((item) => {
          const meta = getAnnouncementPriorityMeta(item.category, item.is_pinned);
          return (
            <li
              key={item.id}
              className={`${publicCard} relative min-w-0 overflow-hidden ${
                meta.tier === 'urgent'
                  ? 'border-rose-300 bg-rose-50/70'
                  : meta.tier === 'important'
                  ? 'border-amber-300/90 bg-amber-50/45'
                  : ''
              }`}
            >
              <span className={`absolute inset-y-0 left-0 w-1.5 ${meta.accentClass}`} aria-hidden="true" />
              <article className="flex h-full flex-col gap-3 pl-2">
                <AnnouncementMeta item={item} />
                <h3 className={`${publicHeading} break-words text-xl ${meta.titleClass}`}>
                  <Link href={`/announcements/${item.id}`} className={`rounded-sm hover:underline ${publicFocus}`}>{item.title}</Link>
                </h3>
                <RichTextContent
                  content={item.content}
                  compact
                  className="text-sm leading-relaxed text-slate-700"
                />
                <Link href={`/announcements/${item.id}`} aria-label={`Read full notice: ${item.title}`} className={`${publicLink} mt-auto self-start`}>
                  Read full notice <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Bulletin() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const query = useDebouncedSearch(search);
  const loadPage = useCallback((page: number, pageSize: number) => getPublicAnnouncementPage({
    page, pageSize, category: category || undefined, search: query || undefined,
  }), [category, query]);
  const { data, loading, error, errorStatus, refresh, controls } = usePagedListing(
    loadPage, JSON.stringify([category, query]), 10, true, true,
  );
  useRealtimeSync(() => refresh(true), { intervalMs: 30000, websocket: false });
  const matches = data?.items ?? [];
  const featured = matches.filter((item) => item.is_pinned || item.category === 'EMERGENCY');
  const other = matches.filter((item) => !item.is_pinned && item.category !== 'EMERGENCY');

  return (
    <div className="space-y-8">
      <div className="grid max-w-3xl gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div>
          <label htmlFor="announcement-search" className="mb-2 block font-bold text-slate-800">Search announcements</label>
          <input
            id="announcement-search"
            type="search"
            maxLength={200}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={publicInput}
          />
        </div>
        <div>
          <label htmlFor="announcement-category" className="mb-2 block font-bold text-slate-800">Category</label>
          <select id="announcement-category" value={category} onChange={(event) => setCategory(event.target.value)} className={publicInput}>
            <option value="">All categories</option>
            {Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>

      {error ? (
        <div className={publicCard}>
          <p role="alert">{errorStatus === 0
            ? 'Could not reach SABTRACK. Check your connection and try again.'
            : 'Public information is temporarily unavailable. Try again in a moment.'}</p>
          <button type="button" className={publicLink} onClick={() => refresh()}>Try again</button>
        </div>
      ) : loading && !data ? (
        <p role="status" className={publicCard}>Loading announcements?</p>
      ) : matches.length === 0 ? (
        <p role="status" className={publicCard}>
          {query || category ? 'No announcements match your search or category.' : 'No public announcements are available yet.'}
        </p>
      ) : (
        <>
          {featured.length > 0 && <BulletinGroup title="Urgent and featured notices" items={featured} />}
          {other.length > 0 && <BulletinGroup title={featured.length ? 'More announcements' : 'Published notices'} items={other} />}
          <Pagination {...controls} total={data?.total ?? 0} label="announcements" />
        </>
      )}
    </div>
  );
}

export function Announcements() {
  return (
    <PublicPage>
      <PublicIntro icon={Megaphone} title="Announcements" description="Read official Barangay Sabang notices, emergency alerts, and community updates." />
      <Bulletin />
    </PublicPage>
  );
}

export function AnnouncementDetails({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => {
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
      return Promise.reject(new ApiClientError('Announcement not found.', 404));
    }
    return getPublicAnnouncement(id, signal);
  }, [id]);

  return (
    <PublicPage>
      <Link href="/announcements" className={`${publicLink} mb-5`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All announcements
      </Link>
      <PublicData load={load}>
        {(item) => {
          const meta = getAnnouncementPriorityMeta(item.category, item.is_pinned);
          return (
            <article
              className={`${publicCard} relative max-w-3xl space-y-5 overflow-hidden break-words ${
                meta.tier === 'urgent'
                  ? 'border-rose-300 bg-rose-50/50'
                  : meta.tier === 'important'
                  ? 'border-amber-300 bg-amber-50/35'
                  : ''
              }`}
            >
              <span className={`absolute inset-y-0 left-0 w-1.5 ${meta.accentClass}`} aria-hidden="true" />
              <div className="space-y-4 pl-2">
                <AnnouncementMeta item={item} />
                <h1 className={`${publicHeading} text-3xl sm:text-4xl ${meta.titleClass}`}>{item.title}</h1>
                <RichTextContent
                  content={item.content}
                  className="text-base leading-relaxed text-slate-800"
                />
              </div>
            </article>
          );
        }}
      </PublicData>
    </PublicPage>
  );
}
