'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Bricolage_Grotesque } from 'next/font/google';
import { Leaf, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SidebarUserSection } from './SidebarUserSection';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['opsz'],
});
const D = 'font-[family-name:var(--font-display)]';

export interface DashboardSidebarProps {
  homeHref: string;
  currentPageLabel: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
  renderNav: (options: { collapsed: boolean; onNavigate?: () => void; mobile?: boolean }) => React.ReactNode;
}

function SidebarBackdropDecorations() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -left-20 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl"
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -bottom-28 -right-24 h-72 w-72 text-white/10"
        fill="none"
        stroke="currentColor"
      >
        {[90, 70, 50, 30].map((r) => (
          <circle key={r} cx="100" cy="100" r={r} strokeWidth="1.5" />
        ))}
      </svg>
    </>
  );
}

function BrandBlock({ homeHref, compact = false }: { homeHref: string; compact?: boolean }) {
  return (
    <Link
      href={homeHref}
      aria-label="SABTRACK home"
      className={cn(
        'group flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]',
        compact && 'justify-center'
      )}
    >
      <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-emerald-950 shadow-md shadow-black/20 ring-2 ring-white/20 transition-transform group-hover:-rotate-6 motion-reduce:transition-none">
        <Leaf className="h-5 w-5" aria-hidden="true" />
      </span>
      {!compact && (
        <span className="min-w-0 leading-none">
          <span className="flex items-center gap-1.5">
            <span className={`${D} text-lg font-extrabold tracking-tight text-white`}>
              SABTRACK
            </span>
            <span className="rounded-full bg-[#b6f23a] px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-950">
              3.0
            </span>
          </span>
          <span className="mt-1 block truncate text-[11px] font-medium text-emerald-100/75">
            Barangay Sabang &middot; Lipa City
          </span>
        </span>
      )}
    </Link>
  );
}

/**
 * Unified collapsible desktop sidebar + responsive mobile/tablet slide-over drawer.
 * Houses SABTRACK branding, role-based navigation, and anchored user profile/sign-out.
 */
export function DashboardSidebar({
  homeHref,
  currentPageLabel,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
  renderNav,
}: DashboardSidebarProps) {
  // Close mobile drawer on Escape and prevent background scroll while open.
  useEffect(() => {
    if (!mobileOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Mobile & tablet compact top trigger bar (drawer trigger only, no global clock/header) */}
      <div
        className={`${display.variable} lg:hidden print:hidden sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-emerald-900/10 bg-[#f4f8f5]/95 px-4 py-2.5 backdrop-blur-xl`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={mobileOpen ? onCloseMobile : onOpenMobile}
            className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-xl border border-emerald-900/10 bg-white text-[#064e3b] shadow-sm transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b]"
            aria-label="Toggle portal navigation"
            aria-expanded={mobileOpen}
            aria-controls="mobile-portal-drawer"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={homeHref}
              aria-label="SABTRACK home"
              className="flex items-center gap-2 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] rounded-lg"
            >
              <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-xl rounded-tr-md bg-gradient-to-br from-lime-300 to-emerald-500 text-emerald-950 shadow-sm">
                <Leaf className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={`${D} text-sm font-extrabold tracking-tight text-[#064e3b]`}>
                SABTRACK
              </span>
            </Link>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="truncate text-xs font-bold text-slate-600">
              {currentPageLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile & tablet slide-over drawer */}
      {mobileOpen && (
        <div className={`${display.variable} lg:hidden print:hidden fixed inset-0 z-50 flex`}>
          {/* Backdrop */}
          <div
            aria-hidden="true"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm transition-opacity"
          />

          {/* Drawer panel */}
          <aside
            id="mobile-portal-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Portal navigation drawer"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between overflow-hidden rounded-r-[2rem] bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#043327] text-white shadow-2xl"
          >
            <SidebarBackdropDecorations />

            {/* Top Brand + Close */}
            <div className="relative z-10 flex items-center justify-between gap-2 border-b border-white/10 px-4 py-4">
              <BrandBlock homeHref={homeHref} />
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation drawer"
                className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl text-white/85 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Navigation */}
            <div className="relative z-10 flex-1 overflow-y-auto px-4 py-4">
              {renderNav({ collapsed: false, onNavigate: onCloseMobile, mobile: true })}
            </div>

            {/* Bottom Account Section */}
            <div className="relative z-10 px-4 pb-4">
              <SidebarUserSection onNavigate={onCloseMobile} />
            </div>
          </aside>
        </div>
      )}

      {/* Desktop full-height collapsible sidebar */}
      <aside
        data-testid="dashboard-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={cn(
          display.variable,
          'hidden lg:flex print:hidden lg:sticky lg:top-0 lg:h-screen flex-shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#043327] text-white shadow-xl shadow-emerald-950/20 transition-[width] duration-200 ease-in-out motion-reduce:transition-none',
          collapsed ? 'w-20 rounded-tr-3xl' : 'w-64 xl:w-72 rounded-tr-[2.25rem]'
        )}
      >
        <SidebarBackdropDecorations />

        {/* Top Section: Branding + Hamburger Toggle */}
        <div
          className={cn(
            'relative z-10 border-b border-white/10',
            collapsed
              ? 'flex flex-col items-center gap-2.5 px-3 py-4'
              : 'flex items-center justify-between gap-2 px-4 py-4 xl:px-5'
          )}
        >
          <BrandBlock homeHref={homeHref} compact={collapsed} />

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl text-white/85 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Middle Section: Independent Scrollable Role Navigation */}
        <div
          className={cn(
            'relative z-10 flex-1 overflow-y-auto overflow-x-hidden',
            collapsed ? 'px-2.5 py-4' : 'px-4 py-4 xl:px-5'
          )}
        >
          {renderNav({ collapsed, mobile: false })}
        </div>

        {/* Bottom Section: Anchored User Profile + Sign Out */}
        <div className={cn('relative z-10', collapsed ? 'px-2.5 pb-4' : 'px-4 pb-4 xl:px-5')}>
          <SidebarUserSection collapsed={collapsed} />
        </div>
      </aside>
    </>
  );
}
