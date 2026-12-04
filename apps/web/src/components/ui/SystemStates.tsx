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
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { SabtrackLogo } from '@/components/SabtrackLogo';
import styles from './SystemStates.module.css';

const displayFont = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['opsz'],
});

const DISPLAY_CLS = 'font-[family-name:var(--font-display)]';

const SURFACE_CARD =
  'rounded-3xl border border-emerald-900/10 bg-white/95 shadow-[0_16px_42px_-20px_rgba(6,78,59,0.24)]';

const ACTION_CLS = 'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60';
const PRIMARY_ACTION_CLS = cn(ACTION_CLS, 'bg-emerald-800 text-white hover:bg-emerald-950');

const SECONDARY_ACTION_CLS = cn(ACTION_CLS, 'border border-emerald-800/30 bg-white text-emerald-900 hover:bg-emerald-50');

type StatusTone = 'emerald' | 'amber' | 'rose';

const STATUS_TONE_STYLES: Record<StatusTone, { icon: string; badge: string }> = {
  emerald: {
    icon: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    badge: 'bg-[#b6f23a] text-emerald-950 ring-[#9fd827]',
  },
  amber: {
    icon: 'bg-amber-50 text-amber-700 ring-amber-200',
    badge: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
  rose: {
    icon: 'bg-rose-50 text-rose-600 ring-rose-200',
    badge: 'bg-rose-50 text-rose-700 ring-rose-200',
  },
};

function StatusStateCard({
  icon: Icon,
  tone,
  badge,
  title,
  message,
  details,
  actions,
  role,
  ariaLive,
  code,
  page = false,
  recovery = true,
}: {
  icon: React.ElementType;
  tone: StatusTone;
  badge: string;
  title: string;
  message: React.ReactNode;
  details?: React.ReactNode;
  actions?: React.ReactNode;
  role?: 'alert' | 'status';
  ariaLive?: 'polite' | 'assertive';
  code?: string;
  page?: boolean;
  recovery?: boolean;
}) {
  const colors = STATUS_TONE_STYLES[tone];

  return (
    <div
      data-system-recovery={recovery ? '' : undefined}
      className={cn(
        displayFont.variable,
        SURFACE_CARD,
        'mx-auto my-6 w-full sab-page-enter',
        page ? styles.page : 'max-w-xl'
      )}
    >
      {page && (
        <div className={styles.art} aria-hidden="true">
          <Icon className="h-10 w-10 rounded-xl border border-lime-100/40 bg-lime-100/10 p-2" />
          {code && <span className={cn(DISPLAY_CLS, 'text-5xl font-extrabold leading-none tracking-tight md:text-7xl')}>{code}</span>}
        </div>
      )}
      <div className={cn('space-y-4 p-5 sm:p-8', page ? 'self-center text-left md:p-10' : 'text-center')}>
        {!page && (
          <div className={cn('mx-auto grid h-12 w-12 place-items-center rounded-2xl ring-1', colors.icon)}>
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        <div className="space-y-2" role={role} aria-live={ariaLive}>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ring-1',
              colors.badge
            )}
          >
            {badge}
          </span>
          <h1 className={cn(DISPLAY_CLS, 'text-[clamp(1.5rem,4vw,2.125rem)] font-extrabold leading-tight tracking-tight text-emerald-950')}>
            {title}
          </h1>
          <p className="text-sm leading-relaxed text-slate-700 sm:text-base">{message}</p>
        </div>
        {details}
        {actions && (
          <div className={cn('flex flex-wrap items-center gap-2.5 pt-1', !page && 'justify-center')}>
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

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
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white ring-1 ring-emerald-100">
            <SabtrackLogo className="motion-safe:animate-pulse" />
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
  portalHref = '/',
  onSwitchAccount,
  switching = false,
  switchError,
  page = false,
}: {
  variant:
    | 'signing_out'
    | 'session_expired'
    | 'unauthenticated'
    | 'forbidden_role'
    | 'forbidden_permission';
  moduleName?: string;
  portalHref?: string;
  onSwitchAccount?: () => void;
  switching?: boolean;
  switchError?: string | null;
  page?: boolean;
}) {
  if (variant === 'signing_out') {
    return (
      <StatusStateCard
        role="status"
        ariaLive="polite"
        icon={LogOut}
        tone="emerald"
        badge="Closing Session"
        title="Signing out securely…"
        message="Closing your active SABTRACK session and clearing portal credentials."
        recovery={false}
      />
    );
  }

  if (variant === 'session_expired' || variant === 'unauthenticated') {
    const isExpired = variant === 'session_expired';
    return (
      <StatusStateCard
        icon={isExpired ? Clock : Lock}
        tone={isExpired ? 'amber' : 'emerald'}
        code="401"
        page={page}
        badge={isExpired ? '401 • Session Expired' : '401 • Sign In Required'}
        title={isExpired ? 'Your session has expired' : 'Authentication Required'}
        message={
          isExpired
            ? 'For your account security, your previous sign-in session ended. Please sign in again to continue.'
            : `Please sign in to your Barangay Sabang account to access ${moduleName}.`
        }
        actions={
          <>
            <Link
              href={isExpired ? '/login?expired=1' : '/login'}
              className={PRIMARY_ACTION_CLS}
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Sign in to Your Account
            </Link>
            <Link href="/" className={SECONDARY_ACTION_CLS}>
              <Home className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Home
            </Link>
          </>
        }
      />
    );
  }

  const isRoleDeny = variant === 'forbidden_role';

  return (
    <StatusStateCard
      role="alert"
      icon={ShieldAlert}
      tone={isRoleDeny ? 'rose' : 'amber'}
      code="403"
      page={page}
      badge={isRoleDeny ? '403 — Access Forbidden' : '403 — Missing Permission'}
      title={
        isRoleDeny
          ? 'Access to this workspace is restricted'
          : 'Additional permission required'
      }
      message={
        isRoleDeny ? (
          'Your current account role cannot open this workspace.'
        ) : (
          <>
            Your role does not hold the required authorization to access{' '}
            <span className="font-semibold text-slate-800">{moduleName}</span>.
          </>
        )
      }
      details={switchError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{switchError}</p>}
      actions={
        <>
          {onSwitchAccount && (
            <button
              type="button"
              onClick={onSwitchAccount}
              disabled={switching}
              className={PRIMARY_ACTION_CLS}
            >
              {switching ? 'Signing out...' : 'Switch Account'}
            </button>
          )}
          <Link href={portalHref} className={SECONDARY_ACTION_CLS}>
            {portalHref === '/' ? 'Go to Home' : isRoleDeny ? 'Return to Authorized Portal' : 'Return to Authorized Dashboard'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </>
      }
    />
  );
}

export function SystemErrorState({
  code = '500',
  title = 'Something went wrong on our end',
  message = 'This view could not load. Try again or return to a working page.',
  kind = 'server',
  onRetry,
  homeHref = '/',
  homeLabel = 'Back to Home',
  page = false,
  hardNavigation = false,
}: {
  code?: string;
  title?: string;
  message?: string;
  kind?: 'server' | 'network' | 'analytics';
  onRetry?: () => void | Promise<void>;
  homeHref?: string;
  homeLabel?: string;
  page?: boolean;
  hardNavigation?: boolean;
}) {
  const Icon =
    kind === 'network' ? WifiOff : kind === 'analytics' ? BarChart3 : AlertTriangle;
  const [retrying, startRetry] = React.useTransition();

  return (
    <StatusStateCard
      role="alert"
      icon={Icon}
      tone="rose"
      badge={code ? `Status ${code}` : 'Connection issue'}
      code={code}
      page={page}
      title={title}
      message={message}
      actions={
        <>
          {onRetry && (
            <button type="button" disabled={retrying} aria-busy={retrying} onClick={() => startRetry(async () => { await onRetry(); })} className={PRIMARY_ACTION_CLS}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {retrying ? 'Trying again…' : 'Try Again'}
            </button>
          )}
          {hardNavigation ? (
            <a href={homeHref} className={SECONDARY_ACTION_CLS}>{homeLabel}</a>
          ) : (
            <Link href={homeHref} className={SECONDARY_ACTION_CLS} prefetch={false}>
              <Home className="h-4 w-4" aria-hidden="true" />
              {homeLabel}
            </Link>
          )}
        </>
      }
    />
  );
}

export function NotFoundState({
  homeHref = '/',
  portalHref,
  page = false,
}: {
  homeHref?: string;
  portalHref?: string;
  page?: boolean;
}) {
  return (
    <StatusStateCard
      icon={FileSearch}
      tone="emerald"
      code="404"
      page={page}
      badge="404 • Page Not Found"
      title="We couldn't find that page"
      message="The address may be wrong, or the page may have moved. Use the links below to get back to SABTRACK."
      actions={
        <>
          {!portalHref && (
            <Link href={homeHref} className={PRIMARY_ACTION_CLS}>
              <Home className="h-4 w-4" aria-hidden="true" />
              Go to Home
            </Link>
          )}
          {portalHref ? (
            <Link href={portalHref} className={PRIMARY_ACTION_CLS}>
              <Compass className="h-4 w-4" aria-hidden="true" />
              Return to Portal
            </Link>
          ) : (
            <Link href="/login" className={SECONDARY_ACTION_CLS}>
              <LogIn className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Sign In
            </Link>
          )}
          {portalHref && (
            <Link href={homeHref} className={SECONDARY_ACTION_CLS}>
              <Home className="h-4 w-4" aria-hidden="true" />
              Go to Home
            </Link>
          )}
        </>
      }
    />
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
        'space-y-3 rounded-3xl border border-dashed border-emerald-900/20 bg-emerald-50/40 p-5 text-center sm:p-8'
      )}
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h3 className={cn(DISPLAY_CLS, 'text-base font-bold text-emerald-950')}>{title}</h3>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-700">
          {description}
        </p>
      </div>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function InlineSystemNotice({ children, action, tone = 'error' }: {
  children: React.ReactNode;
  action?: React.ReactNode;
  tone?: 'error' | 'warning';
}) {
  const warning = tone === 'warning';
  return (
    <div className={cn(
      'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-sm leading-relaxed',
      warning ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-rose-200 bg-rose-50 text-rose-950'
    )}>
      <div role={warning ? 'status' : 'alert'} className="flex min-w-0 flex-1 items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 break-words">{children}</div>
      </div>
      {action}
    </div>
  );
}
