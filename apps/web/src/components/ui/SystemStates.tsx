'use client';

import React from 'react';
import Link from 'next/link';
import { Bricolage_Grotesque } from 'next/font/google';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  Compass,
  FileSearch,
  Home,
  Inbox,
  Leaf,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const displayFont = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['opsz'],
});

const DISPLAY_CLS = 'font-[family-name:var(--font-display)]';

const SURFACE_CARD =
  'rounded-3xl border border-emerald-900/10 bg-white/95 shadow-[0_16px_42px_-20px_rgba(6,78,59,0.24)]';

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('sab-skeleton rounded-2xl', className)}
    />
  );
}

export function SkeletonPageHeader() {
  return (
    <div
      aria-hidden="true"
      className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f]/90 via-[#0a6b48]/90 to-[#0f5a52]/90 p-5 sm:p-6 shadow-[0_20px_48px_-24px_rgba(6,78,59,0.5)]"
    >
      <div className="space-y-3">
        <div className="h-5 w-36 rounded-full bg-white/20 animate-pulse" />
        <div className="h-7 w-72 max-w-full rounded-xl bg-white/25 animate-pulse" />
        <div className="h-4 w-96 max-w-full rounded-lg bg-white/15 animate-pulse" />
      </div>
    </div>
  );
}

export function SkeletonKpiGrid({
  columns = 4,
}: {
  columns?: 2 | 3 | 4 | 5;
}) {
  const gridCols =
    columns === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : columns === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : columns === 5
      ? 'grid-cols-2 sm:grid-cols-5'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <div aria-hidden="true" className={cn('grid gap-4', gridCols)}>
      {Array.from({ length: columns }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-3xl border border-white bg-white/95 p-5 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.18)] ring-1 ring-emerald-900/5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-3.5 w-24 rounded-lg" />
            <SkeletonBlock className="h-9 w-9 rounded-xl" />
          </div>
          <SkeletonBlock className="h-8 w-16 rounded-xl" />
          <SkeletonBlock className="h-3 w-32 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonCardList({
  count = 3,
  columns = 1,
}: {
  count?: number;
  columns?: 1 | 2 | 3;
}) {
  const gridCls =
    columns === 3
      ? 'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3'
      : columns === 2
      ? 'grid grid-cols-1 gap-4 lg:grid-cols-2'
      : 'space-y-4';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading records"
      className={gridCls}
    >
      <span className="sr-only">Loading content...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-3xl border border-white bg-white/95 p-5 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.18)] ring-1 ring-emerald-900/5 space-y-3.5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-5 w-24 rounded-full" />
                <SkeletonBlock className="h-4 w-28 rounded-lg" />
              </div>
              <SkeletonBlock className="h-5 w-2/3 rounded-xl" />
            </div>
            <SkeletonBlock className="h-8 w-24 rounded-xl flex-shrink-0" />
          </div>
          <SkeletonBlock className="h-12 w-full rounded-2xl" />
          <div className="flex items-center gap-4 pt-1">
            <SkeletonBlock className="h-3.5 w-32 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-28 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonTableRows({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading table rows"
      className="divide-y divide-slate-100 bg-white"
    >
      <span className="sr-only">Loading records...</span>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div
          key={rowIdx}
          className="grid items-center gap-4 px-5 py-4"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((__, colIdx) => (
            <SkeletonBlock
              key={colIdx}
              className={cn(
                'h-4 rounded-lg',
                colIdx === 0 ? 'w-4/5 h-5' : colIdx === columns - 1 ? 'w-20 ml-auto' : 'w-3/4'
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkeletonSchedulesWorkspace() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading collection schedule timetable"
      className="space-y-3 p-2"
    >
      <span className="sr-only">Loading collection schedules...</span>
      {Array.from({ length: 4 }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-4"
        >
          <div className="flex items-center gap-3">
            <SkeletonBlock className="h-9 w-24 rounded-xl" />
            <div className="space-y-1.5">
              <SkeletonBlock className="h-4 w-36 rounded-lg" />
              <SkeletonBlock className="h-3 w-48 rounded-lg" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-7 w-28 rounded-full" />
            <SkeletonBlock className="h-8 w-20 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonAnalyticsWorkspace() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Business Analytics workspace"
      className="space-y-6"
    >
      <span className="sr-only">Loading analytics visualizations and forecasts...</span>
      <SkeletonKpiGrid columns={4} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-white bg-white/95 p-6 shadow-sm ring-1 ring-emerald-900/5 space-y-4">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-5 w-48 rounded-lg" />
            <SkeletonBlock className="h-5 w-24 rounded-full" />
          </div>
          <SkeletonBlock className="h-56 w-full rounded-2xl" />
        </div>
        <div className="rounded-3xl border border-white bg-white/95 p-6 shadow-sm ring-1 ring-emerald-900/5 space-y-4">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-5 w-52 rounded-lg" />
            <SkeletonBlock className="h-5 w-20 rounded-full" />
          </div>
          <SkeletonBlock className="h-56 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export function SkeletonProfileWorkspace() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading citizen profile"
      className="space-y-6"
    >
      <span className="sr-only">Loading profile details...</span>
      <SkeletonPageHeader />
      <SkeletonKpiGrid columns={4} />
      <SkeletonCardList count={2} columns={2} />
    </div>
  );
}

export function PortalNavigationSkeleton({
  mode = 'portal',
  label = 'Loading SABTRACK workspace...',
}: {
  mode?: 'portal' | 'content' | 'card';
  label?: string;
}) {
  if (mode === 'content') {
    return (
      <div role="status" aria-live="polite" className="space-y-6 sab-page-enter">
        <span className="sr-only">{label}</span>
        <SkeletonPageHeader />
        <SkeletonKpiGrid columns={4} />
        <SkeletonCardList count={3} />
      </div>
    );
  }

  if (mode === 'card') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mx-auto my-12 w-full max-w-md rounded-3xl border border-emerald-900/10 bg-white/95 p-8 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Leaf className="h-5 w-5 animate-pulse" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 flex-1">
            <p className="text-sm font-bold text-slate-800">{label}</p>
            <SkeletonBlock className="h-3 w-44 rounded-lg" />
          </div>
        </div>
        <div className="space-y-2.5">
          <SkeletonBlock className="h-10 w-full rounded-xl" />
          <SkeletonBlock className="h-10 w-5/6 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="flex min-h-screen w-full flex-col bg-[#f4f8f5] lg:flex-row"
    >
      <span className="sr-only">{label}</span>
      {/* Compact desktop sidebar skeleton matching DashboardSidebar width */}
      <aside
        aria-hidden="true"
        className="hidden lg:flex w-[268px] shrink-0 flex-col justify-between bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#043327] p-5 text-white"
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-white/15 animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-4 w-24 rounded bg-white/25 animate-pulse" />
              <div className="h-3 w-32 rounded bg-white/15 animate-pulse" />
            </div>
          </div>
          <div className="space-y-2.5 pt-2">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div
                key={item}
                className="h-10 w-full rounded-xl bg-white/10 animate-pulse"
              />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
          <div className="h-9 w-9 rounded-full bg-white/20 animate-pulse" />
          <div className="space-y-1.5 flex-1">
            <div className="h-3.5 w-24 rounded bg-white/25 animate-pulse" />
            <div className="h-2.5 w-16 rounded bg-white/15 animate-pulse" />
          </div>
        </div>
      </aside>

      {/* Main Content Area Skeleton */}
      <div className="flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-[1440px] space-y-6">
          <SkeletonPageHeader />
          <SkeletonKpiGrid columns={4} />
          <SkeletonCardList count={2} columns={2} />
        </div>
      </div>
    </div>
  );
}

export function AuthStateCard({
  variant,
  moduleName = 'Protected Module',
  userEmail,
  userRole,
  requiredRoleText,
  requiredPermission,
  portalHref = '/',
  onSwitchAccount,
  switching = false,
}: {
  variant:
    | 'signing_out'
    | 'session_expired'
    | 'unauthenticated'
    | 'forbidden_role'
    | 'forbidden_permission';
  moduleName?: string;
  userEmail?: string;
  userRole?: string;
  requiredRoleText?: string;
  requiredPermission?: string;
  portalHref?: string;
  onSwitchAccount?: () => void;
  switching?: boolean;
}) {
  if (variant === 'signing_out') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          displayFont.variable,
          SURFACE_CARD,
          'mx-auto my-16 max-w-md p-8 text-center space-y-4 sab-page-enter'
        )}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-900/10">
          <LogOut className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className={cn(DISPLAY_CLS, 'text-lg font-extrabold text-emerald-950')}>
          Signing out securely…
        </h3>
        <p className="text-xs leading-relaxed text-slate-600">
          Closing your active SABTRACK session and clearing portal credentials.
        </p>
      </div>
    );
  }

  if (variant === 'session_expired' || variant === 'unauthenticated') {
    const isExpired = variant === 'session_expired';
    return (
      <div
        className={cn(
          displayFont.variable,
          SURFACE_CARD,
          'mx-auto my-14 max-w-md p-8 text-center space-y-5 sab-page-enter'
        )}
      >
        <div
          className={cn(
            'mx-auto flex h-13 w-13 items-center justify-center rounded-2xl ring-1',
            isExpired
              ? 'bg-amber-50 text-amber-700 ring-amber-200'
              : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
          )}
        >
          {isExpired ? (
            <Clock className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Lock className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <div className="space-y-1.5">
          <h3 className={cn(DISPLAY_CLS, 'text-lg font-extrabold text-slate-900')}>
            {isExpired ? 'Your session has expired' : 'Authentication Required'}
          </h3>
          <p className="text-xs leading-relaxed text-slate-600">
            {isExpired
              ? 'For your account security, your previous sign-in session ended. Please sign in again to continue.'
              : `Please sign in to your Barangay Sabang account to access ${moduleName}.`}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <Link
            href={isExpired ? '/login?expired=1' : '/login'}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#0b5d3f] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#084c33]"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Sign in to Your Account
          </Link>
          <Link
            href="/"
            className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Home
          </Link>
        </div>
      </div>
    );
  }

  const isRoleDeny = variant === 'forbidden_role';

  return (
    <div
      className={cn(
        displayFont.variable,
        'mx-auto my-12 max-w-lg rounded-3xl border bg-white/95 p-7 sm:p-8 shadow-[0_18px_42px_-20px_rgba(15,23,42,0.2)] space-y-5 sab-page-enter',
        isRoleDeny ? 'border-rose-200' : 'border-amber-200'
      )}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={cn(
            'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl',
            isRoleDeny ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'
          )}
        >
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <h3
            className={cn(
              DISPLAY_CLS,
              'text-base font-extrabold',
              isRoleDeny ? 'text-rose-950' : 'text-amber-950'
            )}
          >
            {isRoleDeny ? '403 — Access Forbidden' : '403 — Missing Permission'}
          </h3>
          <p className={cn('text-xs mt-0.5', isRoleDeny ? 'text-rose-700' : 'text-amber-800')}>
            {isRoleDeny ? (
              'Your current account role cannot open this workspace.'
            ) : (
              <>
                Required capability: <code className="font-mono">{requiredPermission}</code>
              </>
            )}
          </p>
        </div>
      </div>

      {isRoleDeny ? (
        <div className="rounded-2xl border border-rose-100 bg-rose-50/70 p-4 text-xs text-rose-900 space-y-1.5">
          <p>
            Signed in as <span className="font-mono font-semibold">{userEmail}</span> (
            <span className="font-mono font-semibold">{userRole}</span>).
          </p>
          <p>
            Viewing <span className="font-semibold">{moduleName}</span> is limited to{' '}
            <span className="font-mono font-semibold">{requiredRoleText}</span> accounts.
          </p>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-slate-600">
          Your role does not hold the required authorization to access{' '}
          <span className="font-semibold text-slate-800">{moduleName}</span>.
        </p>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
        <Link
          href={portalHref}
          className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          {isRoleDeny ? 'Return to Authorized Portal' : 'Return to Authorized Dashboard'}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        {onSwitchAccount && (
          <button
            type="button"
            onClick={onSwitchAccount}
            disabled={switching}
            className="inline-flex w-full sm:w-auto items-center justify-center rounded-2xl bg-[#0b5d3f] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#084c33] disabled:opacity-50"
          >
            {switching ? 'Signing out...' : 'Switch Account'}
          </button>
        )}
      </div>
    </div>
  );
}

export function SystemErrorState({
  code = '500',
  title = 'Something went wrong on our end',
  message = 'We ran into an unexpected hiccup loading this view. Your data is safe — please try again.',
  kind = 'server',
  onRetry,
  homeHref = '/',
  homeLabel = 'Back to Home',
}: {
  code?: string;
  title?: string;
  message?: string;
  kind?: 'server' | 'network' | 'analytics';
  onRetry?: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  const Icon =
    kind === 'network' ? WifiOff : kind === 'analytics' ? BarChart3 : AlertTriangle;

  return (
    <div
      role="alert"
      className={cn(
        displayFont.variable,
        SURFACE_CARD,
        'mx-auto my-8 max-w-lg p-7 sm:p-8 text-center space-y-5 sab-page-enter'
      )}
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">
          Status {code}
        </span>
        <h2 className={cn(DISPLAY_CLS, 'text-lg font-extrabold text-slate-900')}>
          {title}
        </h2>
        <p className="text-xs leading-relaxed text-slate-600">{message}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#0b5d3f] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#084c33]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Try Again
          </button>
        )}
        <Link
          href={homeHref}
          className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Home className="h-3.5 w-3.5" aria-hidden="true" />
          {homeLabel}
        </Link>
      </div>
    </div>
  );
}

export function NotFoundState({
  homeHref = '/',
  portalHref,
}: {
  homeHref?: string;
  portalHref?: string;
}) {
  return (
    <div
      className={cn(
        displayFont.variable,
        SURFACE_CARD,
        'mx-auto my-14 max-w-lg p-8 sm:p-10 text-center space-y-5 sab-page-enter'
      )}
    >
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
        <FileSearch className="h-7 w-7" aria-hidden="true" />
      </div>
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#b6f23a] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-950">
          404 &bull; Page Not Found
        </span>
        <h1 className={cn(DISPLAY_CLS, 'text-2xl font-extrabold text-emerald-950')}>
          We couldn&apos;t find that page
        </h1>
        <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
          The link may have moved or been mistyped. Choose a verified Barangay Sabang destination below.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        <Link
          href={homeHref}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-[#0b5d3f] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#084c33]"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Go to Home
        </Link>
        {portalHref ? (
          <Link
            href={portalHref}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Compass className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Return to Portal
          </Link>
        ) : (
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <LogIn className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Sign In
          </Link>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: React.ElementType;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        displayFont.variable,
        'rounded-3xl border border-dashed border-emerald-900/20 bg-white/80 p-10 text-center space-y-3'
      )}
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h3 className={cn(DISPLAY_CLS, 'text-base font-bold text-emerald-950')}>{title}</h3>
        <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500">
          {description}
        </p>
      </div>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
