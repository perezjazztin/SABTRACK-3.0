'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bricolage_Grotesque } from 'next/font/google';
import { LogOut, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['opsz'],
});
const D = 'font-[family-name:var(--font-display)]';

const ROLE_LABELS: Record<string, string> = {
  RESIDENT: 'Resident',
  BARANGAY_STAFF: 'Barangay Staff',
  BARANGAY_ADMIN: 'Barangay Administrator',
};

export interface SidebarUserSectionProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

/**
 * Anchored bottom sidebar account section showing the authenticated user's
 * avatar, full name, role, optional profile link (for residents), and sign-out action.
 */
export function SidebarUserSection({
  collapsed = false,
  onNavigate,
}: SidebarUserSectionProps) {
  const { user, logout, loading } = useAuth();
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutStep, setSignOutStep] = useState<'closing' | 'done'>('closing');
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);

  const roleLabel = ROLE_LABELS[user?.role ?? ''] ?? 'Account';
  const userObj = user as unknown as Record<string, unknown> | null;
  const rawName =
    (typeof userObj?.full_name === 'string' && userObj.full_name) ||
    (typeof userObj?.fullName === 'string' && userObj.fullName) ||
    (typeof userObj?.name === 'string' && userObj.name) ||
    (typeof userObj?.username === 'string' && userObj.username) ||
    (typeof userObj?.email === 'string' ? userObj.email.split('@')[0] : '') ||
    roleLabel;

  const displayName =
    rawName.replace(/\s*\(\s*fictional\s*\)/gi, '').trim() || roleLabel;
  const initial = displayName.trim().charAt(0).toUpperCase() || 'U';
  const isResident = user?.role === 'RESIDENT';

  const handleLogout = async () => {
    setIsSigningOut(true);
    setSignOutStep('closing');
    const isTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

    try {
      await logout();
    } catch (err) {
      console.warn('Logout error:', err);
    }

    if (!isTest) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    setSignOutStep('done');
    router.push('/');
    if (typeof router.refresh === 'function') {
      router.refresh();
    }

    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }

    if (!isTest) {
      await new Promise((resolve) => setTimeout(resolve, 180));
    }

    setIsSigningOut(false);
    setSignOutStep('closing');
  };

  const showFloatingTooltip = (e: React.SyntheticEvent<HTMLElement>, label: string) => {
    if (!collapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const hideFloatingTooltip = () => setTooltip(null);

  const avatarElement = (
    <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-sm font-extrabold text-emerald-950 shadow-sm shadow-black/20 ring-2 ring-white/25">
      {initial}
    </span>
  );

  return (
    <>
      <div
        className={cn(
          'border-t border-white/15 pt-3',
          collapsed ? 'flex flex-col items-center gap-2' : 'space-y-2.5'
        )}
        data-testid="sidebar-user-section"
      >
        {loading && !user ? (
          collapsed ? (
            <div aria-hidden="true" className="flex flex-col items-center gap-2 py-1">
              <div className="h-9 w-9 rounded-xl bg-white/20 animate-pulse" />
              <div className="h-10 w-10 rounded-xl bg-white/15 animate-pulse" />
            </div>
          ) : (
            <div
              role="status"
              aria-label="Loading account summary"
              className="rounded-2xl border border-white/15 bg-white/[0.08] p-3 space-y-2.5"
            >
              <span className="sr-only">Loading user profile...</span>
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-white/20 animate-pulse" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-24 rounded bg-white/25 animate-pulse" />
                  <div className="h-2.5 w-16 rounded bg-white/15 animate-pulse" />
                </div>
              </div>
              <div className="h-8 w-full rounded-xl bg-white/15 animate-pulse" />
            </div>
          )
        ) : collapsed ? (
          <>
            {isResident ? (
              <Link
                href="/resident/profile"
                onClick={onNavigate}
                aria-label={`Open profile for ${displayName}`}
                title={`${displayName} (${roleLabel})`}
                onMouseEnter={(e) => showFloatingTooltip(e, `${displayName} · ${roleLabel}`)}
                onMouseLeave={hideFloatingTooltip}
                onFocus={(e) => showFloatingTooltip(e, `${displayName} · ${roleLabel}`)}
                onBlur={hideFloatingTooltip}
                className="rounded-xl p-0.5 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]"
              >
                {avatarElement}
              </Link>
            ) : (
              <div
                tabIndex={0}
                aria-label={`${displayName}, ${roleLabel}`}
                title={`${displayName} (${roleLabel})`}
                onMouseEnter={(e) => showFloatingTooltip(e, `${displayName} · ${roleLabel}`)}
                onMouseLeave={hideFloatingTooltip}
                onFocus={(e) => showFloatingTooltip(e, `${displayName} · ${roleLabel}`)}
                onBlur={hideFloatingTooltip}
                className="rounded-xl p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]"
              >
                {avatarElement}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={loading || isSigningOut}
              aria-label="Sign out of SABTRACK"
              title="Sign out"
              onMouseEnter={(e) => showFloatingTooltip(e, 'Sign out')}
              onMouseLeave={hideFloatingTooltip}
              onFocus={(e) => showFloatingTooltip(e, 'Sign out')}
              onBlur={hideFloatingTooltip}
              className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/[0.07] text-white/85 transition-colors hover:border-rose-300/40 hover:bg-rose-500/20 hover:text-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a] disabled:opacity-50"
            >
              {isSigningOut ? (
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                  aria-hidden="true"
                />
              ) : (
                <LogOut className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </>
        ) : (
          <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3 backdrop-blur-sm space-y-2.5">
            {isResident ? (
              <Link
                href="/resident/profile"
                onClick={onNavigate}
                aria-label={`Open profile for ${displayName}`}
                className="group flex items-center gap-3 rounded-xl p-1 -m-1 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]"
              >
                {avatarElement}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white group-hover:text-[#b6f23a] transition-colors">
                    {displayName}
                  </p>
                  <p className="truncate text-[11px] font-medium text-emerald-100/75">
                    {roleLabel}
                  </p>
                </div>
              </Link>
            ) : (
              <div className="flex items-center gap-3">
                {avatarElement}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{displayName}</p>
                  <p className="truncate text-[11px] font-medium text-emerald-100/75">
                    {roleLabel}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={loading || isSigningOut}
              aria-label="Sign out of SABTRACK"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2 text-xs font-bold text-white/95 transition-colors hover:border-rose-300/40 hover:bg-rose-500/20 hover:text-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a] disabled:opacity-50"
            >
              {isSigningOut ? (
                <>
                  <span
                    className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
                    aria-hidden="true"
                  />
                  <span>Signing out…</span>
                </>
              ) : (
                <>
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Collapsed mode floating tooltip */}
      {collapsed && tooltip && (
        <div
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left, transform: 'translateY(-50%)' }}
          className="pointer-events-none fixed z-50 whitespace-nowrap rounded-xl border border-white/15 bg-[#043327] px-3 py-1.5 text-xs font-semibold text-white shadow-xl"
        >
          {tooltip.label}
        </div>
      )}

      {/* Full-screen opaque white sign-out transition overlay */}
      {isSigningOut && (
        <div
          role="status"
          aria-live="polite"
          className={`${display.variable} fixed inset-0 z-[100] flex select-none flex-col items-center justify-center bg-white p-6`}
        >
          <div className="flex max-w-xs animate-in fade-in flex-col items-center justify-center space-y-4 text-center duration-100">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-emerald-950 shadow-lg shadow-emerald-900/20">
              {signOutStep === 'done' ? (
                <CheckCircle2 className="h-7 w-7 animate-in zoom-in-75 duration-100" />
              ) : (
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-950 border-t-transparent" />
              )}
            </div>
            <div className="space-y-1">
              <h3 className={`${D} text-base font-extrabold tracking-tight text-slate-900`}>
                {signOutStep === 'done' ? 'Signed out' : 'Signing out…'}
              </h3>
              <p className="text-xs text-slate-400">Barangay Sabang Civic Portal</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
