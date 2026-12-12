'use client';

import { useRealtimeSync } from '@/lib/use-realtime-sync';
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Bricolage_Grotesque } from 'next/font/google';
import { useAuth } from '@/lib/auth-context';
import {
  getMyReports,
  getMyPointsSummary,
  getAnnouncements,
  getSchedules,
  getLeaderboard,
} from '@/lib/api-client';
import { ReportStatus, ReportListResponse } from '@/types/reports';
import { ResidentPointsSummary, LeaderboardEntry } from '@/types/gamification';
import { toMinutes } from '@/lib/pickup-time';
import { ScheduleItem } from '@/types/schedules';
import { AnnouncementItem } from '@/types/announcements';
import {
  Award, FileText, PlusCircle, Bell, Clock, MapPin, ChevronRight, ChevronLeft,
  RefreshCw, BookOpen, ArrowRight, Video, Camera, Trophy, Check, Leaf, CalendarDays, ShieldCheck, Megaphone,
} from 'lucide-react';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';
const ring = 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40';
const LIME = 'bg-[#b6f23a]';
const CARD = 'rounded-3xl border border-white bg-white/95 p-5 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.35)] ring-1 ring-emerald-900/5 transition-shadow hover:shadow-[0_16px_40px_-14px_rgba(6,78,59,0.4)]';

/* ---------- constants ---------- */

const STATUS_BADGES: Record<ReportStatus, { label: string; bg: string; text: string; border: string; dot: string }> = {
  SUBMITTED: { label: 'Submitted', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', dot: 'bg-rose-500' },
  UNDER_REVIEW: { label: 'Under review', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  IN_PROGRESS: { label: 'In progress', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', dot: 'bg-sky-500' },
  RESOLVED: { label: 'Resolved', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  REJECTED: { label: 'Rejected', bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200', dot: 'bg-slate-400' },
};
const REPORT_STEPS: ReportStatus[] = ['SUBMITTED', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED'];
const STEP_LABELS: Record<string, string> = { SUBMITTED: 'Submitted', UNDER_REVIEW: 'Review', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' };

const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

const CATEGORY_STYLES: Record<string, { chip: string; dot: string; icon: React.ElementType; tile: string; grad: string }> = {
  CLEANUP_DRIVE: { chip: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500', icon: Leaf, tile: 'bg-emerald-100 text-emerald-700', grad: 'from-emerald-600 to-teal-800' },
  HOLIDAY_SCHEDULE: { chip: 'bg-sky-50 text-sky-800 border-sky-200', dot: 'bg-sky-500', icon: CalendarDays, tile: 'bg-sky-100 text-sky-700', grad: 'from-sky-600 to-indigo-800' },
  POLICY_UPDATE: { chip: 'bg-violet-50 text-violet-800 border-violet-200', dot: 'bg-violet-500', icon: ShieldCheck, tile: 'bg-violet-100 text-violet-700', grad: 'from-violet-600 to-purple-900' },
};
const CATEGORY_FALLBACK = { chip: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400', icon: Megaphone, tile: 'bg-slate-100 text-slate-600', grad: 'from-slate-600 to-slate-900' };

const WASTE_TONES = {
  bio: { dot: 'bg-emerald-400', cell: 'bg-emerald-50 text-emerald-800' },
  nonbio: { dot: 'bg-amber-400', cell: 'bg-amber-50 text-amber-800' },
  recycle: { dot: 'bg-sky-400', cell: 'bg-sky-50 text-sky-800' },
  hazard: { dot: 'bg-rose-400', cell: 'bg-rose-50 text-rose-800' },
  other: { dot: 'bg-slate-300', cell: 'bg-slate-100 text-slate-600' },
};
function wasteTone(type?: string) {
  const t = (type || '').toUpperCase();
  if (t.includes('NON')) return WASTE_TONES.nonbio;
  if (t.includes('BIO')) return WASTE_TONES.bio;
  if (t.includes('RECYCL')) return WASTE_TONES.recycle;
  if (t.includes('HAZ')) return WASTE_TONES.hazard;
  return WASTE_TONES.other;
}

const pretty = (s?: string) => (s ? s.replace(/_/g, ' ') : '');
const sentence = (s?: string) => {
  const p = pretty(s).toLowerCase();
  return p ? p.charAt(0).toUpperCase() + p.slice(1) : '';
};
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

/* ---------- time helpers (Philippine time) ---------- */

function manilaParts(d: Date) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', hour12: false,
  });
  const p: Record<string, string> = {};
  f.formatToParts(d).forEach((x) => { p[x.type] = x.value; });
  let h = parseInt(p.hour, 10);
  if (h === 24) h = 0;
  return {
    day: p.weekday.toUpperCase(),
    minutes: h * 60 + parseInt(p.minute, 10),
    year: parseInt(p.year, 10),
    month: parseInt(p.month, 10),
    date: parseInt(p.day, 10),
  };
}

function fmtDuration(mins: number) {
  if (mins < 1) return 'under a minute';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function timeAgo(iso: string) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

function greetingFor(minutes: number | null) {
  if (minutes === null) return 'Hello';
  const h = minutes / 60;
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

type PickupState = 'none' | 'upcoming' | 'active' | 'done' | 'unknown';

function describePickup(s: ScheduleItem | undefined, nowMin: number | null): { state: PickupState; headline: string; detail?: string } {
  if (!s) return { state: 'none', headline: 'No pickup today' };
  const start = toMinutes(s.start_time);
  const end = toMinutes(s.end_time);
  if (nowMin === null || start === null || end === null) return { state: 'unknown', headline: 'Pickup scheduled today' };
  if (nowMin < start) return { state: 'upcoming', headline: `The truck arrives in ${fmtDuration(start - nowMin)}` };
  if (nowMin <= end) return { state: 'active', headline: 'The truck is collecting now', detail: `Ends in ${fmtDuration(end - nowMin)}` };
  return { state: 'done', headline: 'Today’s pickup is done' };
}

function findNext(schedules: ScheduleItem[], todayIdx: number) {
  for (let o = 1; o <= 7; o++) {
    const idx = (todayIdx + o) % 7;
    const s = schedules.find((x) => x.day_of_week === DAYS[idx] && x.is_active);
    if (s) return { idx, offset: o, s };
  }
  return null;
}

/* ---------- small hooks & blocks ---------- */

function useNow(ms = 30000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function useCountUp(target: number, duration = 900) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVal(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min((t - start) / duration, 1);
      setVal(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-slate-200/70 ${className}`} />;
}

function SectionHead({ title, href, linkLabel, badge, icon: Icon }: { title: string; href: string; linkLabel: string; badge?: string; icon?: React.ElementType }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        {Icon && <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-100 text-emerald-700"><Icon className="h-4 w-4" /></span>}
        <h2 className={`${D} whitespace-nowrap text-lg font-extrabold tracking-tight text-slate-900`}>{title}</h2>
        {badge && <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">{badge}</span>}
      </div>
      <Link href={href} className={`flex flex-shrink-0 items-center whitespace-nowrap rounded-md text-xs font-bold text-emerald-700 hover:text-emerald-800 ${ring}`}>
        {linkLabel} <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function ReportProgress({ status }: { status: ReportStatus }) {
  if (status === 'REJECTED') return <p className="text-[11px] font-medium text-slate-500">This report was closed without action.</p>;
  const current = REPORT_STEPS.indexOf(status);
  return (
    <div className="grid grid-cols-4">
      {REPORT_STEPS.map((step, i) => {
        const done = i <= current;
        return (
          <div key={step} className="min-w-0">
            <div className="flex items-center">
              <div className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border-2 ${done ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300 bg-white'}`}>
                {done && <Check className="h-2.5 w-2.5 text-white" strokeWidth={4} />}
              </div>
              {i < REPORT_STEPS.length - 1 && <div className={`mx-1 h-0.5 flex-1 rounded ${i < current ? 'bg-emerald-600' : 'bg-slate-200'}`} />}
            </div>
            <p className={`mt-1.5 truncate text-[10px] font-semibold ${i === current ? 'text-emerald-700' : 'text-slate-400'}`}>{STEP_LABELS[step]}</p>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- calendar & leaderboard ---------- */

function MiniCalendar({ schedules, today }: { schedules: ScheduleItem[]; today: { year: number; month: number; date: number } | null }) {
  const [offset, setOffset] = useState(0);
  const base = today ?? (() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1, date: d.getDate() }; })();
  const first = new Date(Date.UTC(base.year, base.month - 1 + offset, 1));
  const daysInMonth = new Date(Date.UTC(base.year, base.month + offset, 0)).getUTCDate();
  const startDow = first.getUTCDay();
  const monthLabel = first.toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const todayDate = offset === 0 && today ? today.date : -1;

  const cells: (number | null)[] = [
    ...Array.from({ length: startDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  // one entry per waste type per day, so duplicate rows in the data don't repeat dots or break React keys
  const byDow = DAYS.map((day) => {
    const seen = new Set<string>();
    return schedules.filter((s) => {
      if (s.day_of_week !== day || !s.is_active || seen.has(s.waste_type)) return false;
      seen.add(s.waste_type);
      return true;
    });
  });
  const dow0 = new Date(Date.UTC(base.year, base.month - 1, base.date)).getUTCDay();
  const upcoming = [1, 2, 3, 4, 5, 6, 7]
    .map((o) => ({ o, items: byDow[(dow0 + o) % 7], date: new Date(Date.UTC(base.year, base.month - 1, base.date + o)) }))
    .filter((x) => x.items.length > 0)
    .slice(0, 3);
  const legend = Array.from(new Map(schedules.filter((s) => s.is_active).map((s) => [s.waste_type, s])).values());

  return (
    <div className={`${CARD} flex h-full flex-col`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className={`${D} text-lg font-extrabold tracking-tight text-slate-900`}>{monthLabel}</h2>
        <div className="flex items-center gap-1">
          {[{ d: -1, l: 'Previous month', I: ChevronLeft }, { d: 1, l: 'Next month', I: ChevronRight }].map(({ d, l, I }) => (
            <button key={l} type="button" onClick={() => setOffset((o) => o + d)} aria-label={l}
              className={`grid h-8 w-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${ring}`}>
              <I className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d} className="pb-1 text-[11px] font-semibold text-slate-400">{d}</div>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <div key={`e${i}`} />;
          const items = byDow[(startDow + d - 1) % 7];
          const isToday = d === todayDate;
          return (
            <div key={d} title={items.map((s) => sentence(s.waste_type)).join(', ') || 'No pickup'}
              className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold ${isToday ? 'bg-emerald-800 text-white shadow-md' : items.length ? 'bg-slate-50 text-slate-800' : 'text-slate-300'}`}>
              {d}
              {items.length > 0 && (
                <span className="absolute bottom-1 flex gap-0.5">
                  {items.slice(0, 2).map((s) => (
                    <span key={`${s.waste_type}-${s.start_time}`} className={`h-1 w-1 rounded-full ${isToday ? 'bg-white/80' : wasteTone(s.waste_type).dot}`} />
                  ))}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {upcoming.length > 0 && (
        <div className="mt-4 flex-1">
          <p className="mb-2 text-xs font-bold text-slate-500">Coming up</p>
          <ul className="space-y-1.5">
            {upcoming.map(({ o, items, date }) => (
              <li key={o} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-xs font-bold text-slate-800">
                  {o === 1 ? 'Tomorrow' : date.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}
                </span>
                <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                  {items.slice(0, 2).map((s) => (
                    <span key={`${s.waste_type}-${s.start_time}`} className="inline-flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${wasteTone(s.waste_type).dot}`} />
                      {sentence(s.waste_type)}
                    </span>
                  ))}
                  <span className="font-semibold text-slate-600">{items[0].start_time}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {legend.map((s) => (
            <span key={s.waste_type} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className={`h-2 w-2 rounded-full ${wasteTone(s.waste_type).dot}`} />
              {sentence(s.waste_type)}
            </span>
          ))}
        </div>
        <Link href="/resident/schedules" className={`inline-flex items-center rounded-md text-xs font-bold text-emerald-700 hover:text-emerald-800 ${ring}`}>
          Timetable <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

const RANK_TROPHY = ['text-yellow-500', 'text-slate-400', 'text-amber-700'];

function Leaderboard({ entries, loading }: { entries: LeaderboardEntry[]; loading: boolean }) {
  const top = entries.slice(0, 5);
  const me = entries.find((e) => e.is_current_user);
  const rows = me && me.rank > 5 ? [...top, me] : top;

  return (
    <div className={`${CARD} flex h-full flex-col`}>
      <SectionHead title="Leaderboard" href="/resident/points" linkLabel="View all" icon={Trophy} />
      {loading && entries.length === 0 ? (
        <div className="space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-slate-50/70 px-4 py-8 text-center">
          <Trophy className="h-7 w-7 text-slate-300" />
          <p className="mt-2 text-xs text-slate-500">No rankings yet. File a report or join a cleanup to earn SAB-Points.</p>
        </div>
      ) : (
        <ol className="space-y-1.5">
          {rows.map((e, i) => {
            const gap = me && me.rank > 5 && i === rows.length - 1;
            return (
              <li key={e.rank}
                className={`grid grid-cols-[2rem_1fr_auto] items-center gap-3 rounded-2xl px-3 py-2.5 ${e.is_current_user ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'bg-slate-50/70'} ${gap ? 'mt-3' : ''}`}>
                <span className="flex justify-center">
                  {e.rank <= 3 ? <Trophy className={`h-5 w-5 ${RANK_TROPHY[e.rank - 1]}`} aria-label={`Rank ${e.rank}`} /> : <span className="text-sm font-bold text-slate-500">#{e.rank}</span>}
                </span>
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-extrabold text-emerald-800">
                    {(e.display_name || '?').trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-slate-900">{e.display_name}</span>
                      {e.is_current_user && <span className="rounded-full bg-emerald-200/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">You</span>}
                    </span>
                  </span>
                </span>
                <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                  {e.total_points.toLocaleString()} <span className="text-[11px] font-semibold text-slate-400">pts</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-auto pt-4">
        <div className="rounded-2xl bg-[#b6f23a]/25 p-3.5">
          <p className="text-xs font-bold text-emerald-900">Climb the ranks</p>
          <p className="mt-0.5 text-xs leading-relaxed text-emerald-900/75">File reports, join cleanup drives, and sort your waste to earn SAB-Points.</p>
        </div>
      </div>
    </div>
  );
}

/* ---------- page ---------- */

export default function ResidentDashboard() {
  const { user } = useAuth();
  const now = useNow();
  const [loading, setLoading] = useState(true);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [reportFeed, setReportFeed] = useState<ReportListResponse | null>(null);
  const reports = reportFeed?.items ?? [];
  const [pointsSummary, setPointsSummary] = useState<ResidentPointsSummary | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [slots, setSchedules] = useState<ScheduleItem[]>([]);
  const schedules = slots.filter(slot => slot.area_id === user?.area_id && slot.is_active)
    .sort((a, b) => (toMinutes(a.start_time) ?? 1440) - (toMinutes(b.start_time) ?? 1440));
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const loadDashboardData = useCallback(async (silent = false) => {
    if (user && user.role !== 'RESIDENT') return;
    if (!silent) setLoading(true);
    try {
      const [reportsRes, pointsRes, announcementsRes, schedulesRes, boardRes] = await Promise.allSettled([
        getMyReports({ page: 1, pageSize: 3 }), getMyPointsSummary(), getAnnouncements(undefined, { page: 1, pageSize: 3 }), getSchedules({ areaId: user?.area_id ?? undefined }), getLeaderboard(),
      ]);
      if (reportsRes.status === 'fulfilled') setReportFeed(reportsRes.value);
      if (pointsRes.status === 'fulfilled') setPointsSummary(pointsRes.value);
      if (announcementsRes.status === 'fulfilled') setAnnouncements(announcementsRes.value.items || []);
      if (schedulesRes.status === 'fulfilled') setSchedules(schedulesRes.value.items || []);
      if (boardRes.status === 'fulfilled') setLeaderboard(Array.isArray(boardRes.value) ? boardRes.value : []);
      if ([reportsRes, pointsRes, announcementsRes, schedulesRes, boardRes].every(r => r.status === 'fulfilled')) {
        setSyncedAt(new Date());
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user]);

  useEffect(() => { loadDashboardData(); }, [loadDashboardData]);
  useRealtimeSync(() => loadDashboardData(true), { entity: '*', intervalMs: 15000 });

  /* derived */
  const counts = reportFeed?.status_counts;
  const activeCount = counts ? (counts.SUBMITTED ?? 0) + (counts.IN_PROGRESS ?? 0) + (counts.UNDER_REVIEW ?? 0)
    : reports.filter((r) => ['SUBMITTED', 'IN_PROGRESS', 'UNDER_REVIEW'].includes(r.status)).length;
  const recentReports = reports.slice(0, 3);
  const recentAnnouncements = announcements.slice(0, 3);

  const parts = now ? manilaParts(now) : null;
  const nowMin = parts ? parts.minutes : null;
  const todayIdx = parts ? Math.max(0, DAYS.indexOf(parts.day)) : new Date().getDay();
  const todayName = DAYS[todayIdx];

  const active = (day: string) => schedules.filter((s) => s.day_of_week === day && s.is_active);
  const todaysSchedules = active(todayName);
  const todaysSchedule =
    todaysSchedules.find((s) => { const end = toMinutes(s.end_time); return end === null || nowMin === null || nowMin <= end; }) ??
    todaysSchedules[todaysSchedules.length - 1];

  const pickup = describePickup(todaysSchedule, nowMin);
  const next = findNext(schedules, todayIdx);
  const showNext = pickup.state === 'none' || pickup.state === 'done';

  const totalPoints = pointsSummary?.total_points ?? 0;
  const nextMilestone = (Math.floor(totalPoints / 100) + 1) * 100;
  const milestoneProgress = (totalPoints % 100) / 100;
  const shownPoints = useCountUp(totalPoints);
  const myRank = leaderboard.find((e) => e.is_current_user)?.rank;

  const firstName = (() => {
    const n = user?.full_name;
    if (!n || n.toLowerCase().includes('demo')) return '';
    return n.replace(/\s*\(fictional\)/i, '').trim().split(' ')[0];
  })();

  const syncedLabel = syncedAt
    ? syncedAt.toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', hour12: true })
    : '';

  return (
    <div className={`${display.variable} relative space-y-4`}>
      {/* page-wide background: fixed to the viewport so it is seamless while scrolling */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-50 via-[#f3faf5] to-lime-50" />
        <div className="absolute inset-x-0 top-0 h-[28rem] bg-gradient-to-b from-emerald-200/50 to-transparent" />
        <div className="absolute -left-32 top-1/4 h-[32rem] w-[32rem] rounded-full bg-emerald-400/25 blur-3xl" />
        <div className="absolute -right-32 top-10 h-[30rem] w-[30rem] rounded-full bg-[#b6f23a]/30 blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 h-[30rem] w-[30rem] rounded-full bg-teal-400/25 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#b6f23a]/25 blur-3xl" />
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

      {/* ===== ROW 1: pickup + points (left) | calendar (right) ===== */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* pickup status */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-[0_20px_50px_-24px_rgba(6,78,59,0.65)] sm:p-6">
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-[#b6f23a]/10 blur-3xl" />
            <div className="relative z-10">
              <p className="text-sm font-medium text-emerald-50/75">
                {greetingFor(nowMin)}{firstName ? `, ${firstName}` : ''}. Let&apos;s keep Sabang clean.
              </p>
              {now === null ? (
                <Skeleton className="mt-3 h-9 w-72 max-w-full !bg-white/10" />
              ) : (
                <h1 className={`${D} mt-1.5 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl`}>{user?.area_id ? pickup.headline : 'Select your service area'}</h1>
              )}

              <div className="mt-2.5 flex min-h-[1.75rem] flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-emerald-50/85">
                {now !== null && !showNext && todaysSchedule && (
                  <>
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-semibold text-white">
                      <span className={`h-2 w-2 rounded-full ${wasteTone(todaysSchedule.waste_type).dot}`} />
                      {sentence(todaysSchedule.waste_type)}
                    </span>
                    <span>{todaysSchedule.start_time} – {todaysSchedule.end_time}</span>
                    {pickup.detail && <span className="font-semibold text-[#d5fb8a]">{pickup.detail}</span>}
                  </>
                )}
                {now !== null && showNext && next && (
                  <>
                    <span>Next pickup</span>
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-semibold text-white">
                      <span className={`h-2 w-2 rounded-full ${wasteTone(next.s.waste_type).dot}`} />
                      {sentence(next.s.waste_type)}
                    </span>
                    <span>{next.offset === 1 ? 'tomorrow' : titleCase(DAYS[next.idx])}, {next.s.start_time} – {next.s.end_time}</span>
                  </>
                )}
                {now !== null && showNext && !next && !loading && <span>{user?.area_id ? 'No collections are scheduled yet.' : 'Set your location in your profile to see pickup times.'}</span>}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link href="/resident/reports"
                  className={`inline-flex items-center gap-2 rounded-full ${LIME} px-4 py-2.5 text-sm font-bold text-emerald-950 shadow-lg shadow-lime-400/20 transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white`}>
                  <PlusCircle className="h-4 w-4" /> File a report
                </Link>
                <button onClick={() => loadDashboardData()} disabled={loading} title="Refresh dashboard" aria-label="Refresh dashboard"
                  className="grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/10 transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                {syncedLabel && <span className="text-[11px] text-emerald-50/60">Synced {syncedLabel}</span>}
              </div>
            </div>
          </div>

          {/* points */}
          <Link href="/resident/points" className={`group relative flex flex-1 flex-col justify-between overflow-hidden rounded-3xl bg-[#082f23] p-5 text-white shadow-sm transition hover:shadow-xl ${ring}`}>
            <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-[#b6f23a]/15 blur-3xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-100/75">
                  <Award className="h-4 w-4 text-[#b6f23a]" /> SAB-Points
                </div>
                {loading && !pointsSummary ? (
                  <Skeleton className="mt-3 h-14 w-32 !bg-white/10" />
                ) : (
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`${D} text-6xl font-black leading-none tracking-tight text-[#b6f23a] tabular-nums`}>{shownPoints}</span>
                    <span className="text-sm text-emerald-100/60">pts</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {myRank && <span className="rounded-full bg-[#b6f23a] px-3 py-1 text-xs font-extrabold text-emerald-950">Rank #{myRank}</span>}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
                  <Trophy className="h-3.5 w-3.5 text-[#b6f23a]" /> {pointsSummary?.tier || 'Eco Volunteer'}
                </span>
              </div>
            </div>
            <div className="relative mt-5 grid grid-cols-3 gap-2">
              {[{ i: Camera, t: 'Report waste' }, { i: Leaf, t: 'Join cleanups' }, { i: BookOpen, t: 'Learn & sort' }].map(({ i: I, t }) => (
                <div key={t} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/[0.07] px-2 py-3 text-center ring-1 ring-white/10">
                  <I className="h-4 w-4 text-[#b6f23a]" />
                  <span className="text-[11px] font-semibold text-emerald-50/85">{t}</span>
                </div>
              ))}
            </div>
            <div className="relative mt-5">
              <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(milestoneProgress * 100)} aria-label="Progress to next milestone">
                <div className="h-full rounded-full bg-[#b6f23a] transition-[width] duration-1000 motion-reduce:transition-none" style={{ width: `${Math.max(milestoneProgress * 100, totalPoints > 0 ? 4 : 0)}%` }} />
              </div>
              <p className="mt-2 text-xs text-emerald-100/65">{nextMilestone - totalPoints} pts to your next {nextMilestone}-pt milestone</p>
            </div>
          </Link>
        </div>

        {/* calendar = the one place for the weekly schedule */}
        <div className="lg:col-span-5">
          <MiniCalendar schedules={schedules} today={parts ? { year: parts.year, month: parts.month, date: parts.date } : null} />
        </div>
      </section>

      {/* ===== ROW 2: reports (7) | leaderboard (5) ===== */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={`${CARD} flex flex-col lg:col-span-7`}>
          <SectionHead icon={FileText} title="My recent reports" href="/resident/reports" linkLabel={`View all (${reportFeed?.total ?? 0})`} badge={activeCount > 0 ? `${activeCount} active` : undefined} />

          {loading && reports.length === 0 ? (
            <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
          ) : recentReports.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-slate-50/70 px-6 py-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><Camera className="h-6 w-6" /></div>
              <p className="mt-3 text-sm font-bold text-slate-800">No reports yet</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                See uncollected waste or an illegal dump site? Add a photo and a location, and Barangay Sabang will take it from there.
              </p>
              <Link href="/resident/reports" className={`mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-800 ${ring}`}>
                <PlusCircle className="h-3.5 w-3.5" /> File your first report
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {recentReports.map((report) => {
                const badge = STATUS_BADGES[report.status] || STATUS_BADGES.SUBMITTED;
                return (
                  <div key={report.id} className="rounded-2xl bg-slate-50/80 p-4 transition hover:bg-emerald-50/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${badge.bg} ${badge.text}`}><FileText className="h-[18px] w-[18px]" /></span>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-slate-900">{report.title}</h3>
                          <p className="text-[11px] font-medium text-slate-400">REP-{report.id.toString().padStart(4, '0')}</p>
                        </div>
                      </div>
                      <span className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} /> {badge.label}
                      </span>
                    </div>
                    <div className="my-3.5"><ReportProgress status={report.status} /></div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="flex min-w-0 items-center gap-1.5"><MapPin className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" /><span className="truncate">{report.incident_location ? `${report.incident_location} · ${report.location_text}` : report.location_text}</span></span>
                      <span className="ml-3 flex flex-shrink-0 items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-slate-400" />{timeAgo(report.created_at)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <Leaderboard entries={leaderboard} loading={loading} />
        </div>
      </section>

      {/* ===== BULLETINS: featured + list ===== */}
      <section className={CARD}>
        <SectionHead icon={Bell} title="Barangay bulletins" href="/resident/announcements" linkLabel="All bulletins" />
        {loading && announcements.length === 0 ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>
        ) : recentAnnouncements.length === 0 ? (
          <div className="rounded-2xl bg-slate-50/70 py-8 text-center">
            <Bell className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 px-4 text-xs text-slate-500">No bulletins yet. New announcements from the barangay show up here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {(() => {
              const [lead, ...rest] = recentAnnouncements;
              const lc = CATEGORY_STYLES[lead.category] || CATEGORY_FALLBACK;
              const LeadIcon = lc.icon;
              return (
                <>
                  <article className={`relative flex min-h-[15rem] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br ${lc.grad} p-6 text-white ${rest.length ? 'lg:col-span-6' : 'lg:col-span-12'}`}>
                    <LeadIcon className="pointer-events-none absolute -bottom-8 -right-6 h-48 w-48 -rotate-12 text-white/10" aria-hidden="true" />
                    <div className="pointer-events-none absolute -left-10 -top-16 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
                    <div className="relative">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-950">Latest</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur">
                          <LeadIcon className="h-3 w-3" /> {sentence(lead.category)}
                        </span>
                        <span className="ml-auto text-[11px] text-white/70">{timeAgo(lead.created_at)}</span>
                      </div>
                      <h3 className={`${D} mt-4 text-xl font-extrabold leading-snug tracking-tight sm:text-2xl`}>{lead.title}</h3>
                      <p className="mt-2 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/80">{lead.content}</p>
                    </div>
                    <Link href="/resident/announcements" className="relative mt-5 inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-900 transition hover:bg-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                      Read more <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </article>

                  {rest.length > 0 && (
                    <div className="flex flex-col gap-3 lg:col-span-6">
                      {rest.map((item) => {
                        const cat = CATEGORY_STYLES[item.category] || CATEGORY_FALLBACK;
                        const Icon = cat.icon;
                        return (
                          <article key={item.id} className="group flex flex-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 transition hover:border-emerald-200 hover:bg-white hover:shadow-md">
                            <span className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ${cat.tile}`}>
                              <Icon className="h-6 w-6" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${cat.chip}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${cat.dot}`} /> {sentence(item.category)}
                                </span>
                                <span className="flex-shrink-0 text-[11px] text-slate-400">{timeAgo(item.created_at)}</span>
                              </div>
                              <h3 className="mt-2 text-sm font-bold leading-snug text-slate-900">{item.title}</h3>
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">{item.content}</p>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </section>

      {/* ===== AWARENESS: slim banner ===== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] to-[#082f23] px-5 py-4 text-white sm:px-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-[#b6f23a]/10 blur-3xl" />
        <div className="relative flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <span className="hidden h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 sm:flex"><BookOpen className="h-5 w-5 text-[#b6f23a]" /></span>
            <div>
              <h3 className={`${D} text-lg font-extrabold leading-tight tracking-tight`}>Learn to sort waste the right way.</h3>
              <p className="mt-0.5 text-sm text-emerald-50/75">Short video guides on segregation, RA 9003, and home composting.</p>
            </div>
          </div>
          <Link
            href="/resident/awareness"
            className={`inline-flex flex-shrink-0 items-center justify-center gap-2 rounded-full ${LIME} px-5 py-3 text-sm font-bold text-emerald-950 shadow-lg shadow-lime-400/20 transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white`}
          >
            <Video className="h-4 w-4" />
            Open Awareness Hub
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
