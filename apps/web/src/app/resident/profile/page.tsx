'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Bricolage_Grotesque } from 'next/font/google';
import { useAuth } from '@/lib/auth-context';
import {
  Shield,
  Mail,
  Calendar,
  MapPin,
  Phone,
  Home,
  Users,
  Award,
  Bell,
  CheckCircle2,
  Clock,
  Sparkles,
  FileText,
  ShieldCheck,
  Edit3,
  Save,
  X,
  RefreshCw,
  Layers,
  HeartHandshake,
  Lock,
  Leaf,
} from 'lucide-react';
import {
  ApiClientError,
  getMyPointsSummary,
  getMyReports,
  updateDisplayName,
  updateResidentialLocation,
} from '@/lib/api-client';
import {
  SABANG_SECTOR_OPTIONS,
  SECTOR_CARDS,
  findSabangLocation,
  formatResidentLocationSummary,
  getLocationsForSector,
  isLocationInSector,
} from '@/lib/sabang-locations';
import { ResidentPointsSummary } from '@/types/gamification';
import { ReportListResponse } from '@/types/reports';
import { SkeletonBlock } from '@/components/ui/SystemStates';
import FaceEnrollment from '@/components/verification/FaceEnrollment';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';

// Structure representing editable household contact details and notification channel preferences.
interface ResidentPreferences {
  phone: string;
  householdMembers: number;
  streetAddress: string;
  wasteCategory: string;
  emailBulletins: boolean;
  reportNotifications: boolean;
}

const DEFAULT_PREFERENCES: ResidentPreferences = {
  phone: '+63 917 890 1234',
  householdMembers: 4,
  streetAddress: 'Block 3, Lot 14, Riverside Subd., Sabang',
  wasteCategory: 'Residential Standard (Segregated: Bio / Recyclable / Residual)',
  emailBulletins: true,
  reportNotifications: true,
};

const BADGES = [
  {
    icon: Sparkles,
    box: 'bg-amber-100 text-amber-600',
    chip: 'bg-emerald-50 text-emerald-800',
    title: 'Model Segregator 2026',
    desc: 'Maintained 100% proper segregation of compostable and recyclable wastes.',
    tag: 'Earned Jan 2026',
  },
  {
    icon: ShieldCheck,
    box: 'bg-sky-100 text-sky-600',
    chip: 'bg-sky-50 text-sky-800',
    title: 'Vigilant Citizen',
    desc: 'Reported open illegal dump sites that were verified and resolved by barangay staff.',
    tag: 'Verified LGU report',
  },
  {
    icon: Layers,
    box: 'bg-emerald-100 text-emerald-600',
    chip: 'bg-emerald-50 text-emerald-800',
    title: 'Organic Composter',
    desc: 'Diverted over 30kg of kitchen biodegradable waste into backyard soil composting.',
    tag: 'Earned Feb 2026',
  },
  {
    icon: HeartHandshake,
    box: 'bg-teal-100 text-teal-600',
    chip: 'bg-teal-50 text-teal-800',
    title: 'Bayanihan Volunteer',
    desc: 'Active participant in the Sabang Lingap Kalinisan community clean-up drive.',
    tag: 'Community service',
  },
];

const cleanName = (n?: string | null) => (n ?? '').replace(/\s*\(\s*fictional\s*\)/gi, '').trim();

// One labelled fact in a details list.
function InfoRow({
  icon: Icon,
  label,
  hint,
  tone = 'bg-emerald-50 text-emerald-700',
  children,
}: {
  icon: React.ElementType;
  label: string;
  hint?: React.ReactNode;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3.5 py-3.5 first:pt-0 last:pb-0">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <div className="mt-0.5 text-[15px] font-semibold leading-snug text-slate-900">{children}</div>
        {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

// Tappable on/off switch for a notification channel.
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 py-1.5 text-left"
    >
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-[#0b5d3f]' : 'bg-slate-300'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            on ? 'left-[1.375rem]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';
const disabledClass =
  'w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-medium text-slate-500';

// Resident profile component displaying citizen ID credentials, contact preferences, and data privacy safeguards.
export default function ResidentProfilePage() {
  const { user, refreshSession } = useAuth();
  const preferencesKey = user ? `sabtrack_resident_profile_prefs:${user.id}` : null;

  // Dynamic civic stats
  const [pointsSummary, setPointsSummary] = useState<ResidentPointsSummary | null>(null);
  const [reportsData, setReportsData] = useState<ReportListResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);

  // Profile preferences (persisted in localStorage for demo responsiveness)
  const [savedPreferences, setSavedPreferences] = useState<{
    key: string | null;
    value: ResidentPreferences;
  }>({ key: null, value: DEFAULT_PREFERENCES });
  const preferences = savedPreferences.key === preferencesKey ? savedPreferences.value : DEFAULT_PREFERENCES;
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<ResidentPreferences>(DEFAULT_PREFERENCES);
  const [displayName, setDisplayName] = useState('');
  const [displayNameError, setDisplayNameError] = useState('');
  const [editAreaId, setEditAreaId] = useState<number | ''>('');
  const [editResidentialLocation, setEditResidentialLocation] = useState('');
  const [locationTouched, setLocationTouched] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState(false);

  // Read household preferences only from the active resident's browser storage key.
  useEffect(() => {
    let loaded = DEFAULT_PREFERENCES;
    try {
      const saved = preferencesKey && localStorage.getItem(preferencesKey);
      if (saved) loaded = { ...DEFAULT_PREFERENCES, ...JSON.parse(saved) };
    } catch {
      // Browser storage can be unavailable or contain an invalid value.
    }
    setSavedPreferences({ key: preferencesKey, value: loaded });
  }, [preferencesKey]);

  // Fetch real summary & reports data
  // Retrieves civic stats including awarded SAB-Points balance and report filing history.
  const loadCivicData = useCallback(async () => {
    setLoadingStats(true);
    try {
      const [pts, rep] = await Promise.allSettled([getMyPointsSummary(), getMyReports({ page: 1, pageSize: 1 })]);

      if (pts.status === 'fulfilled') {
        setPointsSummary(pts.value);
      }
      if (rep.status === 'fulfilled') {
        setReportsData(rep.value);
      }
    } catch {
      // Graceful fallback for demo/offline
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadCivicData();
  }, [loadCivicData]);

  const handleOpenEditModal = () => {
    if (!user) return;
    setEditForm(preferences);
    setDisplayName(user.display_name ?? '');
    setDisplayNameError('');
    const validSector = findSabangLocation(user.residential_location ?? '')?.sectorId ?? (SABANG_SECTOR_OPTIONS.some((opt) => opt.sectorId === user.area_id)
      ? (user.area_id as number)
      : '');
    const validStreet =
      validSector && user.residential_location && isLocationInSector(user.residential_location, validSector)
        ? user.residential_location
        : validSector === 1
        ? 'General Luna St.'
        : '';
    setEditAreaId(validSector);
    setEditResidentialLocation(validStreet);
    setLocationTouched(false);
    setLocationError('');
    setEditingUserId(user.id);
  };

  const persistPreferences = (value: ResidentPreferences) => {
    if (!preferencesKey) return;
    setSavedPreferences({ key: preferencesKey, value });
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(value));
    } catch {
      // Ignore localStorage quota errors.
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.id !== editingUserId || !preferencesKey || savingProfile) return;

    const normalized = displayName.normalize('NFC').trim().replace(/ +/g, ' ');
    if (displayName !== '' && !/^(?=.*[A-Za-zÀ-ÖØ-öø-ÿ])[A-Za-zÀ-ÖØ-öø-ÿ0-9 '’-]{2,32}$/.test(normalized)) {
      setDisplayNameError('Use 2 to 32 characters with letters, numbers, spaces, apostrophes, or hyphens.');
      return;
    }

    const nextName = normalized || null;
    setDisplayNameError('');
    setLocationError('');

    const hasExistingStdLocation = Boolean(
      user.area_id && user.residential_location && isLocationInSector(user.residential_location, user.area_id)
    );
    const shouldValidateLocation =
      hasExistingStdLocation || locationTouched || editResidentialLocation !== '';

    if (shouldValidateLocation) {
      if (!editAreaId) {
        setLocationError('Please select your residential area.');
        return;
      }
      if (!editResidentialLocation) {
        setLocationError('Please select your street or subdivision.');
        return;
      }
      if (!isLocationInSector(editResidentialLocation, Number(editAreaId))) {
        setLocationError('The selected street or subdivision does not belong to the selected area.');
        return;
      }
    }

    const locationChanged =
      shouldValidateLocation &&
      (Number(editAreaId) !== (findSabangLocation(user.residential_location ?? '')?.sectorId ?? user.area_id) ||
        editResidentialLocation !== (user.residential_location ?? ''));
    const displayNameChanged = nextName !== (user.display_name ?? null);

    if (displayNameChanged || locationChanged) {
      setSavingProfile(true);
      try {
        if (displayNameChanged) {
          await updateDisplayName(user.id, nextName);
        }
        if (locationChanged) {
          await updateResidentialLocation(user.id, Number(editAreaId), editResidentialLocation);
        }
        await refreshSession(false);
      } catch (error) {
        const msg = error instanceof ApiClientError ? error.message : 'Could not save your details. Try again.';
        if (locationChanged && !displayNameChanged) setLocationError(msg);
        else setDisplayNameError(msg);
        return;
      } finally {
        setSavingProfile(false);
      }
    }

    persistPreferences(editForm);
    setEditingUserId(null);
    setSaveSuccessNotice(true);
    setTimeout(() => setSaveSuccessNotice(false), 4000);
  };

  // Flips one notification channel straight from the page and saves it.
  const updateChannel = (key: 'emailBulletins' | 'reportNotifications', value: boolean) => {
    const next = { ...preferences, [key]: value };
    persistPreferences(next);
    setEditForm(next);
    setSaveSuccessNotice(true);
    setTimeout(() => setSaveSuccessNotice(false), 4000);
  };

  // Formatted Resident ID for the authenticated profile
  const residentId =
    user?.resident_id_num ||
    (user?.id ? `SAB-2026-${String(user.id).padStart(4, '0')}` : 'SAB-2026-0001');
  const pointsBalance = pointsSummary?.total_points ?? '—';
  const ecoTier = pointsSummary?.tier ?? 'Tier unavailable';
  const totalReportsCount = reportsData?.total;
  const counts = reportsData?.status_counts;
  const complete = reportsData && reportsData.items.length === reportsData.total;
  const resolvedReportsCount = counts ? counts.RESOLVED ?? 0
    : complete ? reportsData.items.filter(r => r.status === 'RESOLVED').length : 0;
  const activeReportsCount = counts
    ? (counts.SUBMITTED ?? 0) + (counts.UNDER_REVIEW ?? 0) + (counts.IN_PROGRESS ?? 0)
    : complete ? reportsData.items.filter(r => ['SUBMITTED', 'UNDER_REVIEW', 'IN_PROGRESS'].includes(r.status)).length : 0;
  const fullName = cleanName(user?.full_name);
  const residentialLocationSummary = formatResidentLocationSummary(user);
  const residentLocationMeta = findSabangLocation(user?.residential_location);
  const residentSectorCard = SECTOR_CARDS.find(c => c.id === (residentLocationMeta?.sectorId ?? user?.area_id)) ?? null;

  const channelRows: { key: 'emailBulletins' | 'reportNotifications'; text: string }[] = [
    { key: 'emailBulletins', text: 'Weekly email collection bulletins' },
    { key: 'reportNotifications', text: 'Live updates on your submitted reports' },
  ];

  return (
    <div className={`${display.variable} space-y-4`}>
      {/* Saved notice */}
      {saveSuccessNotice && (
        <div
          role="status"
          className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <p className="text-sm font-semibold">Your details and notification settings were saved.</p>
          </div>
          <button
            onClick={() => setSaveSuccessNotice(false)}
            className="rounded-lg p-1 text-emerald-700 hover:text-emerald-950"
            aria-label="Close alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ============ Identity header ============ */}
      <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-[0_24px_60px_-28px_rgba(6,78,59,0.65)] sm:p-7">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[26rem] w-[26rem] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-10 -top-10 h-[17rem] w-[17rem] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -bottom-28 left-1/4 h-60 w-60 rounded-full bg-[#b6f23a]/10 blur-3xl" />

        <div className="relative z-10 grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 lg:col-span-7">
            <div className="flex items-center gap-4 sm:gap-5">
              <span
                className={`${D} flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#b6f23a] text-3xl font-extrabold text-[#082f23] sm:h-20 sm:w-20 sm:text-4xl`}
                aria-hidden="true"
              >
                {fullName.charAt(0).toUpperCase() || 'R'}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-emerald-50/75">Your resident profile</p>
                <h1 className={`${D} text-2xl font-extrabold leading-tight tracking-tight sm:text-[2rem]`}>
                  {fullName || 'Resident Citizen'}
                </h1>
                <p className="mt-0.5 truncate text-sm text-emerald-50/80">{user?.email}</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-[#d5fb8a]" />
                Verified citizen
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold">
                <MapPin className="h-3.5 w-3.5 text-[#d5fb8a]" />
                Barangay Sabang, Lipa City
              </span>
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                onClick={handleOpenEditModal}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#b6f23a] px-5 text-sm font-bold text-[#082f23] transition-colors hover:bg-[#c6f75c]"
              >
                <Edit3 className="h-4 w-4" />
                Edit details
              </button>
              <button
                onClick={loadCivicData}
                disabled={loadingStats}
                title="Refresh profile stats"
                aria-label="Refresh stats"
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${loadingStats ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Digital resident ID card */}
          <div className="w-full max-w-md lg:col-span-5 lg:justify-self-end">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white/20 to-white/5 p-5 ring-1 ring-white/25 backdrop-blur-sm lg:-rotate-1">
              <div className="pointer-events-none absolute -bottom-10 -right-8 h-36 w-36 rounded-full border border-white/15" />
              <div className="pointer-events-none absolute -bottom-4 -right-2 h-24 w-24 rounded-full border border-white/15" />
              <div className="relative flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-bold">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#b6f23a] text-[#082f23]">
                    <Leaf className="h-4 w-4" />
                  </span>
                  SABTRACK Citizen ID
                </span>
                <span className="rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-xs font-bold text-[#082f23]">
                  Valid 2026
                </span>
              </div>

              <p className="relative mt-5 text-xs font-medium text-emerald-50/70">Resident ID</p>
              <p className={`${D} relative text-2xl font-extrabold tracking-wide tabular-nums sm:text-3xl`}>
                {residentId}
              </p>

              <dl className="relative mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3 text-sm">
                <div>
                  <dt className="text-xs text-emerald-50/70">Residential Area</dt>
                  <dd className="font-semibold">{residentialLocationSummary ?? 'Not set yet'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-emerald-50/70">Enrolled</dt>
                  <dd className="font-semibold">
                    {user?.created_at
                      ? new Date(user.created_at).toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })
                      : '2026'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* ============ Stats ============ */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">SAB-Points</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <div className={`${D} mt-2 text-3xl font-extrabold leading-none text-[#082f23] tabular-nums`}>
            {loadingStats && !pointsSummary ? (
              <SkeletonBlock className="inline-block h-8 w-20 rounded-xl align-middle" />
            ) : (
              <>
                {pointsBalance}
                <span className="ml-1 text-sm font-semibold text-slate-400">pts</span>
              </>
            )}
          </div>
          <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#b6f23a]/30 px-2.5 py-1 text-sm font-bold text-[#082f23]">
            <Sparkles className="h-3.5 w-3.5" />
            {ecoTier}
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Reports filed</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <FileText className="h-4 w-4" />
            </span>
          </div>
          <div className={`${D} mt-2 text-3xl font-extrabold leading-none text-[#082f23] tabular-nums`}>
            {loadingStats && !reportsData ? (
              <SkeletonBlock className="inline-block h-8 w-12 rounded-xl align-middle" />
            ) : (
              totalReportsCount ?? '—'
            )}
          </div>
          {counts || complete ? <>
            <div
              className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100"
              role="img"
              aria-label={`${resolvedReportsCount} resolved, ${activeReportsCount} active`}
            >
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${totalReportsCount ? (resolvedReportsCount / totalReportsCount) * 100 : 0}%` }}
              />
              <div
                className="h-full bg-amber-400"
                style={{
                  width: `${totalReportsCount ? (activeReportsCount / totalReportsCount) * 100 : 0}%`,
                }}
              />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-600">
              {resolvedReportsCount} resolved · {activeReportsCount} active
            </p>
          </> : <p className="mt-2 text-sm">{loadingStats ? "Loading reports…" : "Report breakdown unavailable"}</p>}
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Segregation rate</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className={`${D} mt-2 text-3xl font-extrabold leading-none text-emerald-700 tabular-nums`}>98.5%</p>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-valuenow={98.5}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Segregation rate"
          >
            <div className="h-full rounded-full bg-emerald-500" style={{ width: '98.5%' }} />
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-600">No violations on record</p>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Civic standing</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <Shield className="h-4 w-4" />
            </span>
          </div>
          <p className={`${D} mt-2 flex items-center gap-2 text-3xl font-extrabold leading-none text-[#082f23]`}>
            Active
            <span className="h-2.5 w-2.5 rounded-full bg-[#b6f23a] ring-4 ring-[#b6f23a]/30" aria-hidden="true" />
          </p>
          <p className="mt-3 text-sm font-semibold text-slate-600">Clearance valid for 2026</p>
        </div>
      </div>

      {/* ============ Household and contact ============ */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className={`${D} flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#082f23]`}>
              <Home className="h-5 w-5 text-emerald-600" />
              Household
            </h2>
            <span className="text-xs font-medium text-slate-400">Sabang Census 2026</span>
          </div>

          <div className="divide-y divide-slate-100">
            <InfoRow
              icon={MapPin}
              label="Residential location"
              hint={preferences.streetAddress || 'Used as your default area for schedules and reports'}
            >
              {residentialLocationSummary ?? 'Not set yet — update in Edit details'}
            </InfoRow>
            <InfoRow
              icon={Users}
              label="Household members"
              hint={
                <>
                  Account head: <span className="font-semibold text-slate-700">{fullName}</span>
                </>
              }
            >
              {preferences.householdMembers} registered family members
            </InfoRow>
            <InfoRow icon={Layers} label="Waste classification" hint="Level 1 segregation is required (RA 9003)">
              {preferences.wasteCategory}
            </InfoRow>
            <InfoRow
              icon={Clock}
              label="Collection route"
              hint={
                residentLocationMeta
                  ? `${residentLocationMeta.sectorName} (${residentLocationMeta.days})`
                  : residentSectorCard
                  ? `${residentSectorCard.title} (${residentSectorCard.scheduleSummary})`
                  : 'Complete your residential location to match your route'
              }
            >
              {residentLocationMeta
                ? `${residentLocationMeta.name} · ${residentLocationMeta.timeWindow} (${residentLocationMeta.days})`
                : residentSectorCard
                ? `${residentSectorCard.title} · ${residentSectorCard.timeWindow}`
                : 'Select your residential location in Edit details'}
            </InfoRow>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className={`${D} flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#082f23]`}>
              <Phone className="h-5 w-5 text-emerald-600" />
              Contact and alerts
            </h2>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              Barangay desk connected
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            <InfoRow
              icon={Mail}
              label="Email address"
              hint={
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Used for sign-in and notices
                </span>
              }
            >
              <span className="break-all">{user?.email}</span>
            </InfoRow>
            <InfoRow icon={Phone} label="Mobile number">
              {preferences.phone}
            </InfoRow>
            <InfoRow icon={Bell} label="Notifications" hint="Changes save automatically">
              <span className="mt-1 block divide-y divide-slate-100">
                <Switch label="Email bulletins" on={preferences.emailBulletins} onChange={(v) => updateChannel('emailBulletins', v)} />
                <Switch label="Report updates" on={preferences.reportNotifications} onChange={(v) => updateChannel('reportNotifications', v)} />
              </span>
            </InfoRow>
            <InfoRow icon={HeartHandshake} label="Barangay hotlines" tone="bg-rose-50 text-rose-600">
              <ul className="mt-1 space-y-1 text-sm font-medium text-slate-700">
                <li className="flex justify-between gap-3">
                  <span>Barangay Hall</span>
                  <a href="tel:0437561234" className="font-bold text-emerald-800 hover:underline">
                    (043) 756-1234
                  </a>
                </li>
                <li className="flex justify-between gap-3">
                  <span>Solid Waste Office</span>
                  <a href="tel:0437561235" className="font-bold text-emerald-800 hover:underline">
                    (043) 756-1235
                  </a>
                </li>
                <li className="flex justify-between gap-3">
                  <span>Lipa CDRRMO emergency</span>
                  <span className="font-bold text-slate-800">911 / (043) 756-2000</span>
                </li>
              </ul>
            </InfoRow>
          </div>
        </section>
      </div>

      {/* ============ Badges ============ */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className={`${D} flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#082f23]`}>
              <Award className="h-5 w-5 text-emerald-600" />
              Eco-badges and recognitions
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Awarded by the Barangay Sabang Solid Waste Management Committee for civic cooperation.
            </p>
          </div>
          <span className="self-start rounded-full bg-[#b6f23a] px-3 py-1 text-xs font-bold text-[#082f23] sm:self-auto">
            {BADGES.length} badges earned
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {BADGES.map(({ icon: Icon, box, chip, title, desc, tag }) => (
            <div key={title} className="flex flex-col rounded-2xl border border-slate-200/80 bg-[#f9fbf9] p-4">
              <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${box}`}>
                <Icon className="h-5 w-5" />
              </span>
              <h3 className={`${D} mt-3 text-base font-bold leading-snug text-[#082f23]`}>{title}</h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-600">{desc}</p>
              <span className={`mt-3 inline-flex self-start rounded-full px-2.5 py-1 text-xs font-semibold ${chip}`}>
                {tag}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* ============ Privacy and security ============ */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className={`${D} flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#082f23]`}>
            <Lock className="h-5 w-5 text-emerald-600" />
            Data privacy and account security
          </h2>
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <Calendar className="h-4 w-4 text-emerald-600" />
            Enrolled {user?.created_at ? new Date(user.created_at).toLocaleDateString() : '2026'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              icon: ShieldCheck,
              title: 'RA 10173 compliance',
              body: 'Your household information and identity documents are stored in authenticated, encrypted storage. Personal data is never shared with third parties.',
            },
            {
              icon: Lock,
              title: 'Photo location scrubbing',
              body: 'Incident photos have their EXIF and GPS data removed on upload, so your location stays private.',
            },
            {
              icon: CheckCircle2,
              title: 'Session and CSRF defense',
              body: 'Your session uses SHA-256 token hashing, HttpOnly browser isolation, and double-submit CSRF defense on actions that change data.',
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl bg-[#f4f8f5] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#082f23]">
                <Icon className="h-4 w-4 text-emerald-600" />
                {title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>

        <FaceEnrollment />

        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            To change your data or delete your account, email the Barangay Sabang Data Protection Officer at{' '}
            <a href="mailto:dpo@sabang-lipa.gov.ph" className="font-semibold text-emerald-800 hover:underline">
              dpo@sabang-lipa.gov.ph
            </a>
            .
          </p>
          <span className="text-xs text-slate-400">SABTRACK v3.0 · BatStateU NEU Lipa · RA 9003</span>
        </div>
      </section>

      {/* ============ Edit dialog ============ */}
      {user && editingUserId === user.id && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#082f23]/50 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div className="flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-7">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Edit3 className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="edit-title" className={`${D} text-lg font-extrabold leading-tight text-[#082f23]`}>
                    Edit your details
                  </h2>
                  <p className="text-sm text-slate-500">Update your display name, household details, and alert channels</p>
                </div>
              </div>
              <button
                onClick={() => setEditingUserId(null)}
                disabled={savingProfile}
                className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePreferences} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-7">
                <div>
                  <label htmlFor="edit-full-name" className="mb-1 block text-sm font-semibold text-slate-700">Verified legal name</label>
                  <input id="edit-full-name" type="text" value={fullName} disabled className={disabledClass} />
                  <p className="mt-1 text-xs text-slate-500">Your verified name is used for your private profile and official records. Name changes need verification at the Barangay Hall.</p>
                </div>

                <div>
                  <label htmlFor="edit-display-name" className="mb-1 block text-sm font-semibold text-slate-700">Display Name (optional)</label>
                  <input
                    id="edit-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setDisplayNameError('');
                    }}
                    autoComplete="off"
                    placeholder="Civic Resident (default)"
                    disabled={savingProfile}
                    aria-invalid={Boolean(displayNameError)}
                    aria-describedby={displayNameError ? 'display-name-help display-name-error' : 'display-name-help'}
                    className={inputClass}
                  />
                  <p id="display-name-help" className="mt-1 text-xs text-slate-500">This is the name other residents will see on the SAB-Points leaderboard. Leave it blank to use a default alias.</p>
                  {displayNameError && <p id="display-name-error" role="alert" className="mt-1 text-xs text-red-700">{displayNameError}</p>}
                </div>

                <div>
                  <label htmlFor="edit-phone" className="mb-1 block text-sm font-semibold text-slate-700">
                    Mobile number
                  </label>
                  <input
                    id="edit-phone"
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="+63 9XX XXX XXXX"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-area-sector" className="mb-1 block text-sm font-semibold text-slate-700">
                      Purok / Sector *
                    </label>
                    <select
                      id="edit-area-sector"
                      value={editAreaId}
                      disabled={savingProfile}
                      onChange={(e) => {
                        const nextId = e.target.value ? Number(e.target.value) : '';
                        setEditAreaId(nextId);
                        setLocationTouched(true);
                        setLocationError('');
                        if (!nextId) {
                          setEditResidentialLocation('');
                        } else if (nextId === 1) {
                          setEditResidentialLocation('General Luna St.');
                        } else if (!isLocationInSector(editResidentialLocation, nextId)) {
                          setEditResidentialLocation('');
                        }
                      }}
                      className={inputClass}
                    >
                      <option value="">Select your Purok / Sector</option>
                      {SABANG_SECTOR_OPTIONS.map((opt) => (
                        <option key={opt.sectorId} value={opt.sectorId}>{opt.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="edit-residential-location" className="mb-1 block text-sm font-semibold text-slate-700">
                      Street or subdivision *
                    </label>
                    <select
                      id="edit-residential-location"
                      value={editResidentialLocation}
                      disabled={savingProfile || !editAreaId}
                      onChange={(e) => {
                        setEditResidentialLocation(e.target.value);
                        setLocationTouched(true);
                        setLocationError('');
                      }}
                      className={inputClass}
                    >
                      <option value="">
                        {editAreaId ? 'Select your street or subdivision' : 'Select Purok / Sector first'}
                      </option>
                      {getLocationsForSector(editAreaId ? Number(editAreaId) : null).map((loc) => (
                        <option key={loc.name} value={loc.name}>{loc.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="-mt-2 text-xs text-slate-500">
                  Updating your residential location will also update your default collection schedule and the preselected area for new waste reports.
                </p>
                {locationError && (
                  <p role="alert" className="-mt-2 text-xs font-medium text-red-700">
                    {locationError}
                  </p>
                )}

                <div>
                  <label htmlFor="edit-address" className="mb-1 block text-sm font-semibold text-slate-700">
                    Specific street or house reference <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id="edit-address"
                    type="text"
                    value={editForm.streetAddress}
                    onChange={(e) => setEditForm({ ...editForm, streetAddress: e.target.value })}
                    placeholder="Optional house, block, or lot notes"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="edit-members" className="mb-1 block text-sm font-semibold text-slate-700">
                    Household members
                  </label>
                  <input
                    id="edit-members"
                    type="number"
                    min={1}
                    max={20}
                    value={editForm.householdMembers}
                    onChange={(e) =>
                      setEditForm({ ...editForm, householdMembers: parseInt(e.target.value) || 1 })
                    }
                    className={inputClass}
                  />
                </div>

                <fieldset className="space-y-2 pt-1">
                  <legend className="mb-1 text-sm font-semibold text-slate-700">Notification channels</legend>
                  {channelRows.map(({ key, text }) => (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 transition-colors hover:bg-emerald-50/50 has-[:checked]:border-emerald-300 has-[:checked]:bg-emerald-50/60"
                    >
                      <input
                        type="checkbox"
                        checked={editForm[key]}
                        onChange={(e) => setEditForm({ ...editForm, [key]: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 accent-[#0b5d3f]"
                      />
                      <span className="text-sm font-medium text-slate-700">{text}</span>
                    </label>
                  ))}
                </fieldset>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-100 px-5 py-3.5 sm:px-7">
                <button
                  type="button"
                  onClick={() => setEditingUserId(null)}
                  disabled={savingProfile}
                  className="h-10 rounded-xl px-4 text-sm font-semibold text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0b5d3f] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0a6b48] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {savingProfile ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
