'use client';

import { ClaimEvidenceViewer } from '@/components/ClaimEvidence';
import type { ClaimItem } from '@/types/gamification';

import { asPagedItems, useLocalPagination, usePagedListing } from '@/lib/pagination';
import { Pagination } from '@/components/ui/Pagination';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bricolage_Grotesque } from 'next/font/google';
import {
  Award, Sparkles, CheckCircle2, Clock, XCircle, Plus, RefreshCw, FileText, X, Camera, Layers,
  Trophy, Gift, Star, Medal, Crown, ArrowRight, ShieldCheck, Ticket, Users, Target, Flame, Lock, Zap,
} from 'lucide-react';
import { ImageUpload } from '@/components/ImageUpload';
import {
  getMyPointsSummary, getInitiatives, submitClaim, getLeaderboard, getCivicTasks, getRewards,
  redeemReward, getMyRedemptions, getMyClaims, getMyLedger,
} from '@/lib/api-client';
import { useOptionalNotifications } from '@/lib/notification-context';
import { MarkAllReadButton, ModuleNotificationBanner, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import {
  ResidentPointsSummary, InitiativeItem, ClaimCreatePayload, LeaderboardEntry, CivicTaskItem,
  RewardItem, RedemptionRequest,
} from '@/types/gamification';
import { PortalNavigationSkeleton } from '@/components/ui/SystemStates';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';
const CARD =
  'rounded-3xl border border-white bg-white/95 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.35)] ring-1 ring-emerald-900/5';
const LIME = 'bg-[#b6f23a]';
const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

/* ─── constants ─── */

type Tab = 'leaderboard' | 'tasks' | 'redeem' | 'history';
type DataSection = 'points summary' | 'initiatives' | 'leaderboard' | 'civic tasks' | 'rewards';

// Points needed to reach Bronze / Silver / Gold. Edit these to match your backend tier rules.
const TIER_AT = [0, 50, 200];
const GOLD_TARGET = TIER_AT[2];
const TIERS = ['Bronze Eco-Citizen', 'Silver Eco-Warrior', 'Gold Barangay Champion'];
const TIER_SHORT = ['Bronze', 'Silver', 'Gold'];

const TIER_COLORS: Record<string, string> = {
  'Gold Barangay Champion': 'text-yellow-700 bg-yellow-50 border-yellow-300',
  'Silver Eco-Warrior': 'text-slate-600 bg-slate-100 border-slate-300',
  'Bronze Eco-Citizen': 'text-amber-700 bg-amber-50 border-amber-300',
};
const TIER_ICONS: Record<string, React.ElementType> = {
  'Gold Barangay Champion': Crown,
  'Silver Eco-Warrior': Medal,
  'Bronze Eco-Citizen': Star,
};
const TASK_CATEGORY_STYLES: Record<string, string> = {
  REPORTING: 'bg-sky-50 text-sky-700 border-sky-200',
  SEGREGATION: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLIANCE: 'bg-violet-50 text-violet-700 border-violet-200',
  MILESTONE: 'bg-amber-50 text-amber-700 border-amber-200',
};
const REDEMPTION_STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-300',
  APPROVED: 'bg-sky-50 text-sky-800 border-sky-300',
  FULFILLED: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-300',
};
const DEFAULT_PLACEHOLDER_IMAGE = '/images/placeholder_card.jpg';

/* ─── helpers ─── */

function HistoryFeedback({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <div role={error ? 'alert' : 'status'} className="space-y-2 p-4 text-sm text-slate-700">
      <p>{error || 'Loading history?'}</p>
      {error && <button onClick={retry} type="button" className="font-bold text-emerald-800 underline">Try again</button>}
    </div>
  );
}

function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-slate-200/70 ${className}`} />;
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

function TierBadge({ tier }: { tier: string }) {
  const Icon = TIER_ICONS[tier] ?? Star;
  const cls = TIER_COLORS[tier] ?? 'text-slate-600 bg-slate-100 border-slate-300';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${cls}`}>
      <Icon className="h-3 w-3" /> {tier}
    </span>
  );
}

function Bar({ pct, color = 'bg-emerald-500', track = 'bg-slate-200' }: { pct: number; color?: string; track?: string }) {
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full ${track}`}>
      <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

// Circular level ring that wraps the tier icon.
function Ring({ pct, children }: { pct: number; children: React.ReactNode }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-36 w-36 flex-shrink-0 sm:h-40 sm:w-40">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="10" />
        <circle
          cx="60" cy="60" r={r} fill="none" stroke="#b6f23a" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, pct) / 100)}
          className="transition-[stroke-dashoffset] duration-1000 motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

function SectionTitle({ icon: Icon, title, right, tint = 'bg-emerald-100 text-emerald-700' }: { icon: React.ElementType; title: string; right?: React.ReactNode; tint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className={`${D} flex items-center gap-2.5 text-base font-extrabold tracking-tight text-slate-900`}>
        <span className={`grid h-7 w-7 place-items-center rounded-xl ${tint}`}><Icon className="h-4 w-4" /></span>
        {title}
      </h2>
      {right && <div className="text-xs text-slate-500">{right}</div>}
    </div>
  );
}

/* ─── page ─── */

// Resident rewards portal managing SAB-Points, civic task claims, voucher redemption, and leaderboard rankings.
function ResidentPointsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [summary, setSummary] = useState<ResidentPointsSummary | null>(null);
  const [initiatives, setInitiatives] = useState<InitiativeItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [civicTasks, setCivicTasks] = useState<CivicTaskItem[]>([]);
  const [rewards, setRewards] = useState<RewardItem[]>([]);

  const [activeTab, setActiveTab] = useState<Tab>('leaderboard');
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<Partial<Record<DataSection, string>>>({});
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Synchronize state with URL search param
  const queryTab = searchParams?.get('tab');
  useEffect(() => {
    if (queryTab) {
      const lower = queryTab.toLowerCase();
      if (lower === 'tasks' || lower === 'quests') {
        setActiveTab('tasks');
      } else if (lower === 'redeem' || lower === 'rewards') {
        setActiveTab('redeem');
      } else if (lower === 'history' || lower === 'claims' || lower === 'vouchers') {
        setActiveTab('history');
      } else if (lower === 'leaderboard') {
        setActiveTab('leaderboard');
      }
    }
  }, [queryTab]);

  const handleTabChange = (key: Tab) => {
    setActiveTab(key);
    if (router && typeof router.replace === 'function') {
      router.replace(`/resident/points?tab=${key}`, { scroll: false });
    }
  };

  // Claim modal
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proof, setProof] = useState<ClaimItem | null>(null);
  const emptyForm: ClaimCreatePayload = {
    initiative_id: null, activity_title: '', description: '', evidence_url: '', activity_type: 'OTHER', points_requested: 25,
  };
  const [form, setForm] = useState<ClaimCreatePayload>(emptyForm);

  const [redeemTarget, setRedeemTarget] = useState<RewardItem | null>(null);
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [redeemResult, setRedeemResult] = useState<RedemptionRequest | null>(null);

  // Each section loads independently, so one failing endpoint no longer blanks the whole page.
  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await Promise.allSettled([
      getMyPointsSummary(), getInitiatives(), getLeaderboard(), getCivicTasks(), getRewards(),
    ]);
    if (res[0].status === 'fulfilled') setSummary(res[0].value);
    if (res[1].status === 'fulfilled') setInitiatives(res[1].value);
    if (res[2].status === 'fulfilled') setLeaderboard(res[2].value);
    if (res[3].status === 'fulfilled') setCivicTasks(res[3].value);
    if (res[4].status === 'fulfilled') setRewards(res[4].value);
    const sectionNames: DataSection[] = [
      'points summary',
      'initiatives',
      'leaderboard',
      'civic tasks',
      'rewards',
    ];
    const errors: Partial<Record<DataSection, string>> = {};
    res.forEach((result, index) => {
      if (result.status === 'rejected') {
        const reason: unknown = result.reason;
        errors[sectionNames[index]] = reason instanceof Error ? reason.message : 'Unknown error';
      }
    });
    setLoadErrors(errors);
    setLoading(false);
  }, []);

  const loadClaims = useCallback(async (page: number, pageSize: number) => asPagedItems(await getMyClaims({ page, pageSize })), []);
  const loadLedger = useCallback((page: number, pageSize: number) => getMyLedger({ page, pageSize }), []);
  const loadVouchers = useCallback(async (page: number, pageSize: number) => asPagedItems(await getMyRedemptions({ page, pageSize })), []);
  const claims = usePagedListing(loadClaims, 'claims', 10, activeTab === 'history');
  const ledger = usePagedListing(loadLedger, 'ledger', 10, activeTab === 'history');
  const vouchers = usePagedListing(loadVouchers, 'vouchers', 10, activeTab === 'history');
  const myRedemptions = vouchers.data?.items ?? [];
  const myClaims = claims.data?.items ?? [];
  const ledgerEntries = ledger.data?.items ?? [];
  useRealtimeSync(() => {
    void claims.refresh(true);
    void ledger.refresh(true);
    void vouchers.refresh(true);
  }, { intervalMs: 10000, enabled: activeTab === 'history' });

  const { isEntityUnread, markEntityRead } = useOptionalNotifications();

  useEffect(() => { loadData(); }, [loadData]);
  useRealtimeSync(loadData, { entity: '*' });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingProof || submitting) return;
    setSubmitting(true);
    try {
      await submitClaim(form);
      setShowClaimModal(false);
      setForm(emptyForm);
      setToast({ type: 'success', text: 'Claim sent! Barangay staff will review it soon.' });
      await loadData();
    } catch (err: unknown) {
      setToast({ type: 'error', text: (err as Error).message || 'Failed to submit claim.' });
    } finally {
      setSubmitting(false);
    }
  };


  const handleOpenClaimModal = () => {
    setForm((f) => ({ ...f, activity_type: 'OTHER' }));
    setShowClaimModal(true);
  };

  const handleSelectSegregationTask = (task: CivicTaskItem) => {
    setForm({
      initiative_id: null, activity_title: task.title, description: '', evidence_url: '',
      activity_type: 'SEGREGATION', points_requested: task.points_reward,
    });
    setShowClaimModal(true);
  };

  const totalPoints = summary?.total_points ?? 0;
  const tier = summary?.tier ?? 'Bronze Eco-Citizen';
  const currentReward = rewards.find((reward) => reward.id === redeemTarget?.id);
  const canConfirmReward = !!redeemTarget && !!currentReward && currentReward.is_available !== false
    && currentReward.stock_quantity > 0 && currentReward.points_required === redeemTarget.points_required;

  const handleRedeem = async () => {
    if (redeemLoading || !redeemTarget || !canConfirmReward || totalPoints < redeemTarget.points_required) return;
    setRedeemLoading(true);
    try {
      const result = await redeemReward(redeemTarget.id, redeemTarget.points_required);
      setRedeemResult(result);
      await loadData();
    } catch (err: unknown) {
      setToast({ type: 'error', text: (err as Error).message || 'Redemption failed.' });
      setRedeemTarget(null);
    } finally {
      setRedeemLoading(false);
    }
  };

  /* derived */
  const shownPoints = useCountUp(totalPoints);
  const goldPct = Math.round((totalPoints / GOLD_TARGET) * 100);
  const tierIdx = Math.max(0, TIERS.indexOf(tier));
  const TierIcon = TIER_ICONS[tier] ?? Star;
  const toGold = Math.max(0, GOLD_TARGET - totalPoints);
  const trackFill = (() => {
    if (tierIdx >= TIERS.length - 1) return 1;
    const lo = TIER_AT[tierIdx];
    const hi = TIER_AT[tierIdx + 1];
    const frac = Math.min(1, Math.max(0, (totalPoints - lo) / (hi - lo)));
    return (tierIdx + frac) / (TIERS.length - 1);
  })();

  const me = leaderboard.find((e) => e.is_current_user);
  const doneTasks = civicTasks.filter((t) => t.status === 'COMPLETED').length;
  const pendingClaims = summary?.pending_claims_count ?? (summary?.recent_claims ?? []).filter((c) => c.status === 'PENDING').length;

  const nextTask = civicTasks.find((t) => t.status !== 'COMPLETED' && t.status !== 'UNAVAILABLE');
  const sortedRewards = [...rewards].sort((a, b) => a.points_required - b.points_required);
  const availableRewards = sortedRewards.filter((r) => r.is_available !== false && r.stock_quantity > 0);
  const nextReward = availableRewards.find((r) => r.points_required > totalPoints);
  const affordableCount = availableRewards.filter((r) => totalPoints >= r.points_required).length;
  const taskOrder = (t: CivicTaskItem) => (t.status === 'COMPLETED' ? 1 : t.status === 'UNAVAILABLE' ? 2 : 0);
  const sortedTasks = [...civicTasks].sort((a, b) => taskOrder(a) - taskOrder(b));
  const availableTasks = civicTasks.filter((t) => taskOrder(t) === 0).length;

  const top3 = leaderboard.slice(0, 3);
  const usePodium = leaderboard.length >= 3;
  const podium = usePodium ? ([top3[1], top3[0], top3[2]].filter(Boolean) as LeaderboardEntry[]) : [];
  const rest = usePodium ? leaderboard.slice(3) : leaderboard;

  const TABS: { key: Tab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { key: 'tasks', label: 'Civic Tasks', icon: Target, count: availableTasks },
    { key: 'redeem', label: 'Redeem Rewards', icon: Gift, count: affordableCount },
    { key: 'history', label: 'My Claims & Vouchers', icon: FileText, count: pendingClaims },
  ];

  const rewardPage = useLocalPagination(sortedRewards);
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
            backgroundImage: 'radial-gradient(rgba(6,95,70,0.18) 1px, transparent 1px)', backgroundSize: '24px 24px',
            maskImage: 'linear-gradient(to bottom, black 0%, rgba(0,0,0,0.35) 60%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 0%, rgba(0,0,0,0.35) 60%, transparent 100%)',
          }}
        />
      </div>

      {/* ===== HERO: ring with points inside + level, journey, stats ===== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#082f23] p-4 text-white shadow-[0_20px_50px_-24px_rgba(6,78,59,0.65)] sm:p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -bottom-28 left-10 h-56 w-56 rounded-full bg-[#b6f23a]/15 blur-3xl" />

        <div className="relative z-10 grid gap-5 lg:grid-cols-12 lg:items-center">
          {/* points ring */}
          <div className="flex justify-center lg:col-span-3">
            <Ring pct={goldPct}>
              <div className="flex flex-col items-center leading-none">
                <TierIcon className="mb-1 h-5 w-5 text-[#b6f23a]" />
                {loading && !summary ? (
                  <Skeleton className="h-10 w-16 !bg-white/10" />
                ) : (
                  <span className={`${D} text-5xl font-black tracking-tight text-[#b6f23a] tabular-nums sm:text-6xl`}>{shownPoints}</span>
                )}
                <span className="mt-1 text-[11px] font-semibold uppercase tracking-widest text-emerald-100/60">SAB-Points</span>
              </div>
            </Ring>
          </div>

          {/* level + journey + stats */}
          <div className="space-y-4 lg:col-span-9">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-50/70"><Sparkles className="h-3.5 w-3.5 text-[#b6f23a]" /> Current level</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <h1 className={`${D} text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl`}>{tier}</h1>
                  {me && <span className="rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-950">Rank #{me.rank}</span>}
                </div>
                <p className="mt-1 text-sm text-emerald-50/80">
                  {toGold > 0
                    ? <><strong className="text-[#d5fb8a]">{toGold} pts</strong> to Gold Barangay Champion. Keep going!</>
                    : <>You reached the top level. Thank you for leading Sabang!</>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <MarkAllReadButton
                  module="points"
                  className="h-10 border-white/25 bg-white/15 text-white hover:bg-[#b6f23a] hover:text-emerald-950"
                />
                <button
                  onClick={loadData} disabled={loading} title="Refresh" aria-label="Refresh"
                  className="grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/10 transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={handleOpenClaimModal}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full ${LIME} px-5 text-sm font-bold text-emerald-950 shadow-lg shadow-lime-400/20 transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white`}
                >
                  <Plus className="h-4 w-4" /> Claim participation
                </button>
              </div>
            </div>

            {/* journey */}
            <div className="rounded-2xl bg-black/15 px-5 pb-2.5 pt-3.5 ring-1 ring-white/10">
              <div className="relative flex items-start justify-between">
                <div className="absolute left-4 right-4 top-4 h-1.5 -translate-y-1/2 rounded-full bg-white/15" />
                <div className="absolute left-4 top-4 h-1.5 -translate-y-1/2 rounded-full bg-[#b6f23a] transition-all duration-1000" style={{ width: `calc((100% - 2rem) * ${trackFill})` }} />
                {TIERS.map((t, i) => {
                  const reached = i <= tierIdx;
                  const I = TIER_ICONS[t];
                  return (
                    <div key={t} className="relative z-10 flex w-16 flex-col items-center">
                      <span className={`grid h-8 w-8 place-items-center rounded-full ring-4 ring-[#0a5a3e] ${reached ? 'bg-[#b6f23a] text-emerald-950' : 'bg-[#0f4d39] text-white/40'}`}>
                        {reached ? <I className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3" />}
                      </span>
                      <span className={`mt-1 text-[11px] font-bold ${reached ? 'text-white' : 'text-white/50'}`}>{TIER_SHORT[i]}</span>
                      <span className="text-[10px] text-emerald-50/50">{TIER_AT[i]} pts</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* stats */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { icon: Trophy, label: 'Rank', value: me ? `#${me.rank}` : '—' },
                { icon: ShieldCheck, label: 'Verified actions', value: summary?.verified_activities_count ?? 0 },
                { icon: Target, label: 'Quests done', value: `${doneTasks}/${civicTasks.length}` },
                { icon: Clock, label: 'Pending claims', value: pendingClaims },
              ].map(({ icon: I, label, value }) => (
                <div key={label} className="flex items-center gap-3 rounded-xl bg-white/[0.07] px-3 py-2.5 ring-1 ring-white/10">
                  <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg bg-white/10"><I className="h-4 w-4 text-[#b6f23a]" /></span>
                  <div className="min-w-0">
                    <p className={`${D} text-lg font-extrabold leading-none tabular-nums`}>{value}</p>
                    <p className="mt-0.5 truncate text-[10px] font-medium text-emerald-50/65">{label}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {Object.keys(loadErrors).length > 0 && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            Could not load {Object.entries(loadErrors).map(([section, error]) => `${section}: ${error}`).join('; ')}.
          </span>
          <button onClick={loadData} className="flex-shrink-0 text-xs font-bold underline">Try again</button>
        </div>
      )}

      {/* ===== NEXT STEPS: next quest + next reward ===== */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${CARD} flex flex-col justify-between gap-3 p-4`}>
          <div className="flex items-start gap-4">
            <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><Flame className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Next quest</p>
              {nextTask ? (
                <>
                  <h3 className={`${D} mt-0.5 text-base font-extrabold leading-snug text-slate-900`}>{nextTask.title}</h3>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500">{nextTask.description}</p>
                </>
              ) : (
                <h3 className={`${D} mt-0.5 text-base font-extrabold text-slate-900`}>{civicTasks.length ? 'All quests cleared!' : 'Quests are loading…'}</h3>
              )}
            </div>
          </div>
          {nextTask && (
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#b6f23a]/30 px-3 py-1 text-sm font-black text-emerald-900"><Zap className="h-3.5 w-3.5" />+{nextTask.points_reward} pts</span>
              {nextTask.action_type === 'SUBMIT_REPORT' ? (
                <Link href="/resident/reports" className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5d3f] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0a6b48]">
                  File a report <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : nextTask.action_type === 'CLAIM_SEGREGATION' ? (
                <button onClick={() => handleSelectSegregationTask(nextTask)} className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5d3f] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0a6b48]">
                  Claim now <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button onClick={() => setActiveTab('tasks')} className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5d3f] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0a6b48]">
                  View quests <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className={`${CARD} flex flex-col justify-between gap-3 p-4`}>
          <div className="flex items-start gap-4">
            <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700"><Gift className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-violet-700">Next reward</p>
              {nextReward ? (
                <h3 className={`${D} mt-0.5 text-base font-extrabold leading-snug text-slate-900`}>{nextReward.name}</h3>
              ) : affordableCount > 0 ? (
                <h3 className={`${D} mt-0.5 text-base font-extrabold text-slate-900`}>You can redeem {affordableCount} reward{affordableCount > 1 ? 's' : ''} now!</h3>
              ) : (
                <h3 className={`${D} mt-0.5 text-base font-extrabold text-slate-900`}>Rewards are coming soon</h3>
              )}
              {nextReward && <p className="mt-0.5 text-xs text-slate-500"><strong className="text-violet-700">{(nextReward.points_required - totalPoints).toLocaleString()} pts</strong> to go</p>}
            </div>
          </div>
          {nextReward ? (
            <div className="space-y-1.5">
              <Bar pct={(totalPoints / nextReward.points_required) * 100} color="bg-violet-500" track="bg-violet-100" />
              <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                <span>{totalPoints} pts</span><span>{nextReward.points_required.toLocaleString()} pts</span>
              </div>
            </div>
          ) : affordableCount > 0 ? (
            <button onClick={() => setActiveTab('redeem')} className="inline-flex w-fit items-center gap-1.5 rounded-full bg-violet-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-violet-700">
              Redeem now <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </section>

      {/* ===== TABS ===== */}
      <div className={`${CARD} flex items-center gap-1.5 overflow-x-auto p-1.5`}>
        {TABS.map(({ key, label, icon: I, count }) => {
          const on = activeTab === key;
          return (
            <button
              key={key} onClick={() => handleTabChange(key)}
              aria-label={label}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${on ? 'bg-[#0b5d3f] text-white' : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'}`}
            >
              <I className="h-4 w-4" /> {label}
              {!!count && count > 0 && (
                <span className={`min-w-[1.25rem] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold ${on ? 'bg-[#b6f23a] text-[#082f23]' : 'bg-emerald-100 text-emerald-800'}`}>{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===== LEADERBOARD ===== */}
      {activeTab === 'leaderboard' && (
        <section className={`${CARD} space-y-4 p-4 sm:p-5`}>
          <SectionTitle icon={Trophy} tint="bg-yellow-100 text-yellow-700" title="Community leaderboard" right={`Top ${leaderboard.length} civic champions`} />

          {loading && leaderboard.length === 0 ? (
            <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>
          ) : leaderboard.length === 0 ? (
            <div className="rounded-2xl bg-slate-50/70 py-6 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-xs text-slate-500">No rankings yet. Be the first to earn SAB-Points!</p>
            </div>
          ) : (
            <>
              <div className={`grid items-end gap-3 ${podium.length === 0 ? 'hidden' : 'sm:grid-cols-3'}`}>
                {podium.map((e) => {
                  const first = e.rank === 1;
                  const RankIcon = first ? Crown : e.rank === 2 ? Medal : Star;
                  const tone = first
                    ? 'border-amber-300 bg-gradient-to-b from-amber-100 via-amber-50 to-white'
                    : e.rank === 2 ? 'border-slate-300 bg-gradient-to-b from-slate-100 to-white'
                    : 'border-orange-200 bg-gradient-to-b from-orange-100/70 to-white';
                  const iconTone = first ? 'bg-amber-400 text-white' : e.rank === 2 ? 'bg-slate-400 text-white' : 'bg-orange-400 text-white';
                  return (
                    <div
                      key={e.rank}
                      className={`relative rounded-3xl border p-4 text-center ${tone} ${first ? 'order-1 sm:order-2 sm:pb-7 sm:pt-5' : e.rank === 2 ? 'order-2 sm:order-1' : 'order-3'} ${e.is_current_user ? 'ring-2 ring-emerald-500' : ''}`}
                    >
                      <span className={`mx-auto grid h-9 w-9 place-items-center rounded-full shadow-md ${iconTone}`}><RankIcon className="h-5 w-5" /></span>
                      <div className="mx-auto mt-2.5 grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-base font-extrabold text-emerald-800">
                        {(e.display_name || '?').trim().charAt(0).toUpperCase()}
                      </div>
                      <p className="mt-2 truncate text-sm font-extrabold text-slate-900">{e.display_name}</p>
                      <p className={`${D} mt-1.5 text-2xl font-black tabular-nums text-slate-900`}>{e.total_points.toLocaleString()}<span className="ml-1 text-xs font-semibold text-slate-400">pts</span></p>
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                        <TierBadge tier={e.tier} />
                        {e.is_current_user && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">You</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {rest.length > 0 && (
                <ol className="space-y-2">
                  {rest.map((e) => (
                    <li key={e.rank} className={`flex items-center gap-4 rounded-2xl border p-3.5 transition ${e.is_current_user ? 'border-emerald-300 bg-emerald-50' : 'border-slate-100 bg-slate-50/70 hover:bg-white'}`}>
                      <span className={`grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl text-sm font-black ring-1 ${e.rank === 1 ? 'bg-amber-100 text-amber-700 ring-amber-200' : e.rank === 2 ? 'bg-slate-100 text-slate-600 ring-slate-200' : e.rank === 3 ? 'bg-orange-100 text-orange-700 ring-orange-200' : 'bg-white text-slate-500 ring-slate-200'}`}>
                        {e.rank === 1 ? <Crown className="h-4 w-4" /> : e.rank === 2 ? <Medal className="h-4 w-4" /> : e.rank === 3 ? <Star className="h-4 w-4" /> : `#${e.rank}`}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {e.display_name}
                          {e.is_current_user && <span className="ml-2 rounded-full bg-emerald-200/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">You</span>}
                        </p>
                      </div>
                      <div className="flex-shrink-0 text-right">
                        <p className="text-base font-black tabular-nums text-slate-900">{e.total_points.toLocaleString()} <span className="text-xs font-semibold text-slate-400">pts</span></p>
                        <TierBadge tier={e.tier} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              <div className="flex flex-col items-start justify-between gap-3 rounded-2xl bg-[#b6f23a]/25 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-extrabold text-emerald-950">Want to climb the ranks?</p>
                  <p className="text-xs text-emerald-900/75">Complete quests and join clean-up drives to earn more SAB-Points.</p>
                </div>
                <button onClick={() => setActiveTab('tasks')} className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5d3f] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#0a6b48]">
                  See quests <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* ===== QUESTS ===== */}
      {activeTab === 'tasks' && (
        <section className="space-y-4">
          <ModuleNotificationBanner module="points" title="SAB-Points & clean-up updates" />
          <div className={`${CARD} space-y-2.5 p-4`}>
            <SectionTitle icon={Target} title="Civic quests" right="Complete quests to earn SAB-Points" />
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-slate-600">
                <span>{doneTasks} of {civicTasks.length} quests completed</span>
                <span>{civicTasks.length ? Math.round((doneTasks / civicTasks.length) * 100) : 0}%</span>
              </div>
              <Bar pct={civicTasks.length ? (doneTasks / civicTasks.length) * 100 : 0} />
            </div>
          </div>

          {loading && civicTasks.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72" />)}</div>
          ) : loadErrors['civic tasks'] ? (
            <div role="alert" className={`${CARD} py-6 text-center text-xs text-rose-700`}>
              Civic quests could not be loaded. Try again.
            </div>
          ) : civicTasks.length === 0 ? (
            <div className={`${CARD} py-6 text-center text-xs text-slate-500`}>No quests available right now. Check back soon!</div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {sortedTasks.map((task) => {
                const isCompleted = task.status === 'COMPLETED';
                const isUnavailable = task.status === 'UNAVAILABLE';
                const canClaimAgain = isCompleted && task.is_repeatable && task.action_type === 'CLAIM_SEGREGATION';
                const catStyle = TASK_CATEGORY_STYLES[task.category] ?? 'bg-slate-50 text-slate-700 border-slate-200';
                const pct = task.progress_target > 0 ? Math.round((task.progress_current / task.progress_target) * 100) : 0;
                return (
                  <article
                    key={task.id} aria-labelledby={`task-${task.id}`}
                    className={`${CARD} flex flex-col overflow-hidden transition hover:-translate-y-0.5 sm:flex-row ${isUnavailable ? 'opacity-75' : ''}`}
                  >
                    <div className="relative h-28 w-full flex-shrink-0 overflow-hidden bg-emerald-100/60 sm:h-auto sm:w-36">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={task.image_url || DEFAULT_PLACEHOLDER_IMAGE} alt={task.title}
                        className={`h-full w-full object-cover ${isCompleted ? 'saturate-50' : ''}`}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = DEFAULT_PLACEHOLDER_IMAGE; }}
                      />
                      <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-xs font-black text-emerald-950 shadow-md">
                        <Zap className="h-3 w-3" />+{task.points_reward}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${catStyle}`}>{task.category.replace(/_/g, ' ')}</span>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            isCompleted ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : isUnavailable ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}>
                            {isCompleted ? <CheckCircle2 className="h-3 w-3" /> : isUnavailable ? <XCircle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                            {isCompleted ? 'Completed' : isUnavailable ? 'Unavailable' : task.status === 'IN_PROGRESS' ? 'In progress' : 'Available'}
                          </span>
                        </div>
                        <h3 id={`task-${task.id}`} className={`${D} text-sm font-extrabold leading-snug text-slate-900`}>{task.title}</h3>
                        <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">{task.description}</p>
                        <div className="space-y-1 pt-0.5">
                          <div className="flex justify-between text-[10px] font-semibold text-slate-500"><span>{task.progress_current} / {task.progress_target}</span><span>{pct}%</span></div>
                          <Bar pct={pct} color={isCompleted ? 'bg-emerald-500' : isUnavailable ? 'bg-slate-400' : 'bg-amber-400'} />
                        </div>
                      </div>
                      <div className="flex items-center justify-end">
                        {task.action_type === 'SUBMIT_REPORT' && !isCompleted && !isUnavailable && (
                          <Link href="/resident/reports" className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5d3f] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0a6b48]">
                            File a report <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        {task.action_type === 'CLAIM_SEGREGATION' && (!isCompleted || canClaimAgain) && !isUnavailable && (
                          <button onClick={() => handleSelectSegregationTask(task)} className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5d3f] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0a6b48]">
                            {canClaimAgain ? 'Claim again' : 'Claim'} +{task.points_reward} pts
                          </button>
                        )}
                        {isCompleted && !canClaimAgain && <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Done</span>}
                        {isUnavailable && <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><Lock className="h-3.5 w-3.5" /> Not available</span>}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ===== REWARDS ===== */}
      {activeTab === 'redeem' && (
        <section className="space-y-4">
          <div className={`${CARD} space-y-2.5 p-4`}>
            <SectionTitle icon={Gift} tint="bg-violet-100 text-violet-700" title="Rewards catalog" right={<>Your balance: <strong className="text-emerald-700">{totalPoints} pts</strong></>} />
            <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-800">
              Catalog items and vouchers are academic demonstration records only. No phone credit, procurement, or goods delivery is provided.
            </p>
          </div>

          {loading && rewards.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72" />)}</div>
          ) : loadErrors.rewards ? (
            <div role="alert" className={`${CARD} py-6 text-center text-xs text-rose-700`}>
              Rewards could not be loaded. Try again.
            </div>
          ) : rewards.length === 0 ? (
            <div className={`${CARD} py-6 text-center text-xs text-slate-500`}>No rewards available at the moment.</div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {rewardPage.items.map((reward) => {
                const canAfford = totalPoints >= reward.points_required;
                const unavailable = reward.stock_quantity <= 0 ? 'Out of Stock'
                  : reward.is_available === false ? 'Temporarily Unavailable' : null;
                const canRedeem = canAfford && !unavailable;
                const pct = Math.round((totalPoints / reward.points_required) * 100);
                return (
                  <article
                    key={reward.id}
                    className={`${CARD} flex flex-col overflow-hidden transition hover:-translate-y-0.5 ${canRedeem ? '!border-[#b6f23a] ring-2 ring-[#b6f23a]/60' : ''}`}
                  >
                    <div className="relative h-28 w-full overflow-hidden bg-emerald-100/60">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={reward.image_url || DEFAULT_PLACEHOLDER_IMAGE} alt={reward.name}
                        className={`h-full w-full object-cover ${canRedeem ? '' : 'saturate-50'}`}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = DEFAULT_PLACEHOLDER_IMAGE; }}
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-black text-emerald-800 shadow">{reward.points_required.toLocaleString()} pts</span>
                      {canRedeem && <span className="absolute right-3 top-3 rounded-full bg-[#b6f23a] px-2.5 py-1 text-[11px] font-extrabold text-emerald-950">Ready!</span>}
                      {unavailable && <span className="absolute right-3 top-3 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold text-slate-700">{unavailable}</span>}
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                      <div>
                        <h3 className={`${D} text-sm font-extrabold leading-snug text-slate-900`}>{reward.name}</h3>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{reward.description}</p>
                      </div>
                      <div className="space-y-2.5">
                        {!unavailable && !canAfford && (
                          <div className="space-y-1">
                            <Bar pct={pct} color="bg-violet-500" track="bg-violet-100" />
                            <p className="text-[11px] font-semibold text-slate-500">{totalPoints} / {reward.points_required.toLocaleString()} pts</p>
                          </div>
                        )}
                        <button
                          onClick={() => { setRedeemTarget(reward); setRedeemResult(null); }}
                          disabled={!canRedeem}
                          className={`w-full rounded-full py-2.5 text-xs font-bold transition ${canRedeem ? 'bg-[#0b5d3f] text-white hover:bg-[#0a6b48]' : 'cursor-not-allowed bg-slate-100 text-slate-400'}`}
                        >
                          {unavailable ? 'Redemption unavailable' : canAfford ? 'Redeem now' : `Earn ${(reward.points_required - totalPoints).toLocaleString()} more pts`}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <Pagination {...rewardPage.controls} total={sortedRewards.length} label="rewards" />
        </section>
      )}

      {/* ===== HISTORY ===== */}
      {activeTab === 'history' && (
        <section className="space-y-4">
          <div className={`${CARD} space-y-3 p-4 sm:p-5`}>
            <SectionTitle icon={Ticket} tint="bg-violet-100 text-violet-700" title="My reward vouchers" />
            {vouchers.error || (vouchers.loading && !vouchers.data) ? (
              <HistoryFeedback error={vouchers.error} retry={() => vouchers.refresh()} />
            ) : myRedemptions.length === 0 ? (
              <div className="rounded-2xl bg-slate-50/70 py-5 text-center text-xs text-slate-500">No vouchers yet. Earn points and redeem your first reward!</div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {myRedemptions.map((r) => {
                  const unread = isEntityUnread('redemption', r.id);
                  return (
                    <div
                      key={r.id}
                      onClick={() => unread && void markEntityRead('redemption', r.id)}
                      className={`flex items-stretch overflow-hidden rounded-2xl border bg-violet-50/50 ${
                        unread ? 'cursor-pointer border-[#84cc16] ring-2 ring-[#b6f23a]/60' : 'border-violet-200'
                      }`}
                    >
                      <div className="grid w-14 flex-shrink-0 place-items-center bg-violet-600 text-white"><Ticket className="h-6 w-6" /></div>
                      <div className="min-w-0 flex-1 border-l-2 border-dashed border-violet-300 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <p className="truncate text-sm font-extrabold text-slate-900">{r.reward_name}</p>
                            {unread && <UnreadDotPill label="Updated" />}
                          </div>
                          <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${REDEMPTION_STATUS_STYLES[r.status] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>{r.status}</span>
                        </div>
                        <code className="mt-2 inline-block rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-violet-800 ring-1 ring-violet-200">{r.claim_code}</code>
                        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <p><span className="font-bold text-rose-600">-{r.points_spent} pts</span> · {new Date(r.created_at).toLocaleDateString()}</p>
                          {unread && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void markEntityRead('redemption', r.id);
                              }}
                              className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/40"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <Pagination {...vouchers.controls} total={vouchers.data?.total ?? 0} label="vouchers" />
          </div>

          <div className={`${CARD} space-y-3 p-4 sm:p-5`}>
            <SectionTitle icon={FileText} title="Participation claims" />
            <div className="overflow-hidden rounded-2xl border border-slate-100">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-emerald-50 text-[11px] font-black uppercase tracking-wider text-emerald-900">
                    <tr><th className="px-4 py-3">Activity</th><th className="px-4 py-3">Points</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Remarks</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {claims.error || (claims.loading && !claims.data) ? (
                      <tr><td colSpan={5}><HistoryFeedback error={claims.error} retry={() => claims.refresh()} /></td></tr>
                    ) : !myClaims.length ? (
                      <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No claims yet. Tap “Claim participation” to submit your first one!</td></tr>
                    ) : (
                      myClaims.map((claim) => {
                        const unread = isEntityUnread('claim', claim.id);
                        return (
                          <tr
                            key={claim.id}
                            onClick={() => unread && void markEntityRead('claim', claim.id)}
                            className={`hover:bg-slate-50/80 ${unread ? 'bg-lime-50/60 cursor-pointer' : ''}`}
                          >
                            <td className="max-w-xs px-4 py-3 font-medium text-slate-900">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate">{claim.activity_title}</span>
                                {unread && <UnreadDotPill label="Updated" />}
                              </div>
                              <div className="truncate text-[11px] text-slate-500">{claim.description}</div>
                              {claim.evidence_url && (
                                <button type="button" className="mt-1 font-semibold text-emerald-700 hover:underline"
                                  onClick={() => setProof(claim)}>View Evidence Photo</button>
                              )}
                            </td>
                            <td className="px-4 py-3 font-bold text-emerald-800">+{claim.points_requested}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                claim.status === 'APPROVED' ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                : claim.status === 'REJECTED' ? 'border-rose-300 bg-rose-50 text-rose-800'
                                : 'border-amber-300 bg-amber-50 text-amber-800'
                              }`}>{claim.status}</span>
                            </td>
                            <td className="px-4 py-3 text-slate-500">{new Date(claim.created_at).toLocaleDateString()}</td>
                            <td className="px-4 py-3 italic text-slate-600">
                              <div className="flex items-center justify-between gap-2">
                                <span>{claim.review_notes || 'Pending barangay staff review'}</span>
                                {unread && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void markEntityRead('claim', claim.id);
                                    }}
                                    className="not-italic rounded-full border border-emerald-700/20 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/40"
                                  >
                                    Mark read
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
              </div>
            </div>
            <Pagination {...claims.controls} total={claims.data?.total ?? 0} label="claims" />
          </div>

          <div className={`${CARD} space-y-3 p-4 sm:p-5`}>
            <SectionTitle icon={Layers} tint="bg-slate-100 text-slate-600" title="Points history" right={`${ledger.data?.total ?? 0} entries`} />
            {ledger.error || (ledger.loading && !ledger.data) ? (
              <HistoryFeedback error={ledger.error} retry={() => ledger.refresh()} />
            ) : !ledgerEntries.length ? (
              <div className="rounded-2xl bg-slate-50/70 py-5 text-center text-xs text-slate-500">No points activity yet.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {ledgerEntries.map((entry) => {
                  const unread = isEntityUnread('points_ledger', entry.id);
                  const label = {
                    CLAIM_AWARD: 'Points Earned',
                    CIVIC_BONUS: 'Points Earned',
                    ARTICLE_READ_AWARD: 'Points Earned',
                    REWARD_REDEMPTION: 'Points Redeemed',
                    REWARD_REFUND: 'Points Refunded',
                    POINTS_ADJUSTMENT: 'Points Adjustment',
                    POINTS_REVOCATION: 'Points Revoked',
                  }[entry.transaction_type];
                  return (
                    <li
                      key={entry.id}
                      onClick={() => unread && void markEntityRead('points_ledger', entry.id)}
                      className={`flex items-center gap-3 py-3 ${unread ? 'rounded-xl bg-lime-50/60 px-2 cursor-pointer' : ''}`}
                    >
                      <span className={`grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl text-sm font-black ${entry.points >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'}`}>
                        {entry.points >= 0 ? '+' : '−'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold text-slate-900">{entry.description}</p>
                          {unread && <UnreadDotPill label="New" />}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {label} · {new Date(entry.created_at).toLocaleString()}
                          {entry.original_award_id && ` · Award #${entry.original_award_id}`}
                        </p>
                      </div>
                      <span className={`flex-shrink-0 text-sm font-black tabular-nums ${entry.points >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{entry.points >= 0 ? '+' : ''}{entry.points} pts</span>
                      {unread && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void markEntityRead('points_ledger', entry.id);
                          }}
                          className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/40"
                        >
                          Mark read
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <Pagination {...ledger.controls} total={ledger.data?.total ?? 0} label="point entries" />
          </div>
        </section>
      )}

      {/* ===== toast ===== */}
      {toast && (
        <div role="status" className={`fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-3 text-sm font-semibold shadow-xl ${toast.type === 'success' ? 'bg-emerald-700 text-white' : 'bg-rose-600 text-white'}`}>
          {toast.text}
        </div>
      )}

      {/* ===== CLAIM MODAL ===== */}
      {showClaimModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md space-y-5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className={`${D} flex items-center gap-2 text-lg font-extrabold text-slate-900`}>
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-100 text-emerald-700"><Award className="h-4 w-4" /></span>
                Claim SAB-Points
              </h3>
              <button onClick={() => setShowClaimModal(false)} disabled={uploadingProof || submitting} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSubmitClaim} className="space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Associated clean-up drive (optional)</label>
                <select
                  value={form.initiative_id || ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const selected = initiatives.find((i) => i.id === id);
                    setForm({ ...form, initiative_id: id, points_requested: selected ? selected.points_reward : 25 });
                    if (id !== null) {
                      void markEntityRead('initiative', id);
                    }
                  }}
                  className={inputClass}
                >
                  <option value="">Independent cleanliness action (25 pts)</option>
                  {initiatives.map((i) => <option key={i.id} value={i.id}>{i.title} (+{i.points_reward} pts)</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="claim-activity-title" className="mb-1 block font-bold text-slate-700">Activity title</label>
                <input id="claim-activity-title" type="text" value={form.activity_title} onChange={(e) => setForm({ ...form, activity_title: e.target.value })} placeholder="e.g. Cleaned street gutter and segregated recyclables" className={inputClass} required />
              </div>
              <div>
                <label htmlFor="claim-description" className="mb-1 block font-bold text-slate-700">Description of work done</label>
                <textarea id="claim-description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Detail your civic participation or segregation drop-off..." className={`${inputClass} resize-none`} required />
              </div>
              <div>
                <label className="mb-1 flex items-center font-bold text-slate-700"><Camera className="mr-1 h-3.5 w-3.5 text-slate-400" /> Photo proof (EXIF sanitized)</label>
                <ImageUpload value={form.evidence_url || ''} onChange={(url) => setForm((draft) => ({ ...draft, evidence_url: url }))}
                  onUploadingChange={setUploadingProof} disabled={submitting} />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setShowClaimModal(false)} disabled={uploadingProof || submitting} className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={submitting || uploadingProof} className="rounded-full bg-[#0b5d3f] px-5 py-2 text-xs font-bold text-white hover:bg-[#0a6b48] disabled:opacity-50">{submitting ? 'Submitting...' : 'Submit claim'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===== REDEEM CONFIRM ===== */}
      {proof && <ClaimEvidenceViewer claim={proof} close={() => setProof(null)} />}
      {redeemTarget && !redeemResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="redeem-confirm-title" className="w-full max-w-sm space-y-5 rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="redeem-confirm-title" className={`${D} text-lg font-extrabold text-slate-900`}>Confirm redemption</h3>
              <button onClick={() => setRedeemTarget(null)} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <p className="font-bold text-slate-900">{redeemTarget.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{redeemTarget.description}</p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-200 p-3"><p className="text-[11px] font-medium text-slate-500">Balance</p><p className="text-base font-black text-slate-900">{totalPoints}</p></div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3"><p className="text-[11px] font-medium text-rose-600">Cost</p><p className="text-base font-black text-rose-700">-{redeemTarget.points_required}</p></div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-[11px] font-medium text-emerald-600">Left</p><p className="text-base font-black text-emerald-700">{totalPoints - redeemTarget.points_required}</p></div>
              </div>
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-slate-600">Academic demonstration voucher only; it does not provide phone credit or represent goods delivered.</p>
              {!canConfirmReward && <p role="status" className="text-xs font-semibold text-rose-700">This reward changed or is unavailable. Close this dialog and check the catalog.</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button onClick={() => setRedeemTarget(null)} className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button onClick={handleRedeem} disabled={redeemLoading || !canConfirmReward || totalPoints < redeemTarget.points_required} className="rounded-full bg-[#0b5d3f] px-5 py-2 text-xs font-bold text-white hover:bg-[#0a6b48] disabled:opacity-50">
                {redeemLoading ? 'Processing...' : 'Confirm redemption'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== REDEEM SUCCESS ===== */}
      {redeemResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-sm space-y-5 overflow-hidden rounded-3xl bg-white p-7 text-center shadow-2xl">
            <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-[#b6f23a]/40 blur-3xl" />
            <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100"><CheckCircle2 className="h-9 w-9 text-emerald-600" /></div>
            <div className="relative">
              <h3 className={`${D} text-xl font-extrabold text-slate-900`}>Reward unlocked!</h3>
              <p className="mt-1 text-xs text-slate-500">This is an academic demonstration voucher only; it does not represent goods delivered or phone credit.</p>
            </div>
            <div className="relative rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50 px-6 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700">Voucher claim code</p>
              <p className="mt-1 font-mono text-2xl font-black tracking-widest text-emerald-900">{redeemResult.claim_code}</p>
              <p className="mt-2 text-xs font-semibold text-emerald-700">{redeemResult.reward_name}</p>
            </div>
            <button
              onClick={() => { setRedeemResult(null); setRedeemTarget(null); handleTabChange('history'); }}
              className="w-full py-3 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-2xl transition-all"
            >
              Done — View My Vouchers
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ResidentPointsPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton mode="content" label="Loading SAB-Points workspace..." />
      }
    >
      <ResidentPointsContent />
    </Suspense>
  );
}
