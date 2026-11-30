'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Menu, X } from 'lucide-react';
import {
  Calendar,
  FileText,
  Award,
  Bell,
  User,
  LayoutDashboard,
  BookOpen,
  PhoneCall,
  Menu,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DashboardFooter } from '@/components/DashboardFooter';
import {
  RESIDENT_NAV,
  ResidentNavMenu,
  BarangayDeskCard,
} from '@/components/ResidentNavigation';

// Re-export resident portal navigation hierarchy for backwards compatibility and tests
export { RESIDENT_NAV };

// Layout shell providing hierarchical collapsible sidebar navigation and RBAC route protection
const HOTLINE_DISPLAY = '(043) 756-1234';
const HOTLINE_TEL = 'tel:+630437561234';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-900';

// Dashboard only matches exactly; other items stay active on nested pages (e.g. /resident/reports/123).
const isActivePath = (pathname: string, href: string) =>
  href === '/resident' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

// Shared nav list used by both the desktop sidebar and the mobile drawer.
function NavList({
  pathname,
  label,
  onNavigate,
}: {
  pathname: string;
  label: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="space-y-1" aria-label={label}>
      {RESIDENT_NAV.map((item) => {
        const active = isActivePath(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none',
              focusRing,
              active
                ? 'bg-white text-emerald-900 shadow-lg shadow-black/10'
                : 'text-emerald-50/80 hover:bg-white/10 hover:text-white'
            )}
          >
            <Icon
              className={cn(
                'h-[18px] w-[18px] flex-shrink-0 transition-colors',
                active ? 'text-emerald-700' : 'text-emerald-200 group-hover:text-lime-200'
              )}
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// Barangay hotline card, takes the place of the "Storage details" block in the reference.
function DeskCard() {
  return (
    <div className="space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg bg-lime-300 text-emerald-950">
          <PhoneCall className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-sm font-bold text-lime-200">Barangay desk</span>
      </div>
      <div>
        <p className="text-sm font-bold text-white">Hotline: {HOTLINE_DISPLAY}</p>
        <p className="mt-1 text-[11px] leading-snug text-emerald-100/80">
          Brgy. Sabang Solid Waste Management Office &bull; Lipa City
        </p>
      </div>
      <a
        href={HOTLINE_TEL}
        className={cn(
          'inline-flex items-center gap-1 rounded text-xs font-bold text-lime-200 transition-colors hover:text-white',
          focusRing
        )}
      >
        Call hotline
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}

// Layout shell providing sidebar navigation and RBAC route protection for resident portal views.
export default function ResidentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav =
    RESIDENT_NAV.find(
      (item) =>
        item.href === pathname ||
        (item.href !== '/resident' && pathname.startsWith(item.href))
    ) || RESIDENT_NAV[0];
    RESIDENT_NAV.find((item) => isActivePath(pathname, item.href)) || RESIDENT_NAV[0];

  return (
    <ProtectedRoute
      requiredRole="RESIDENT"
      moduleName="Resident Portal"
    >
      <div className="flex flex-col md:flex-row flex-1 min-h-[calc(100vh-4rem)] w-full">
        {/* Mobile Header Bar with Hamburger Menu (Visible only on mobile screens) */}
      {/* bg here lets the sidebar's rounded top-right corner reveal the page colour behind it */}
      <div className="flex flex-col md:flex-row flex-1 min-h-[calc(100vh-4rem)] w-full bg-[#f4f8f5]">
        {/* Mobile header bar (visible only on small screens) */}
        <div className="md:hidden sticky top-16 z-30 bg-white border-b border-slate-200/70 px-4 py-3 flex items-center justify-between shadow-neu-xs">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="neu-button p-2 rounded-xl text-slate-700 hover:text-civic-forest shadow-neu-xs flex items-center justify-center transition-all"
              aria-label="Toggle portal navigation"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-resident-menu"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 text-civic-forest" />
              ) : (
                <Menu className="w-5 h-5 text-civic-forest" />
              )}
            </button>
            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Portal:
              </span>
              <span className="text-xs font-black text-slate-900">
                {currentNav.label}
              </span>
            </div>
          </div>
          <span className="text-[10px] font-bold text-civic-forest bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 shadow-neu-xs">
            Resident Portal
          </span>
        </div>

        {/* Mobile Drawer (Collapsed by default, opens via hamburger toggle) */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-slate-200/70 p-4 space-y-4 shadow-neu-sm animate-fadeIn">
            <ResidentNavMenu
              onNavigate={() => setMobileMenuOpen(false)}
              ariaLabel="Mobile Resident Portal Navigation"
            />
            {/* Mobile Civic Assistance Card */}
            <BarangayDeskCard />
          </div>
        )}

        {/* Full-Height Sticky Neumorphic Sidebar for Desktop (Hidden on mobile) */}
        <aside className="hidden md:flex md:w-64 lg:w-72 flex-shrink-0 bg-white border-r border-slate-200/70 md:sticky md:top-16 md:h-[calc(100vh-4rem)] flex-col justify-between overflow-y-auto p-4 lg:p-5 shadow-neu-xs">
          <div className="space-y-4">
            <ResidentNavMenu ariaLabel="Resident Portal Navigation" />
          </div>

          {/* Neumorphic Civic Assistance Card with SABTRACK Visual Identity */}
          <BarangayDeskCard />
        {/* Mobile drawer, same green look as the desktop sidebar */}
        {mobileMenuOpen && (
          <div
            id="mobile-resident-menu"
            className="md:hidden relative overflow-hidden rounded-b-3xl bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#043327] p-4 space-y-4 text-white shadow-xl shadow-emerald-950/20 animate-fadeIn"
          >
            <NavList
              pathname={pathname}
              label="Mobile Resident Portal Navigation"
              onNavigate={() => setMobileMenuOpen(false)}
            />
            <DeskCard />
          </div>
        )}

        {/* Desktop sidebar: solid green, rounded top-right corner, pill action on top, desk card at the bottom */}
        <aside className="hidden md:flex md:w-64 lg:w-72 flex-shrink-0 md:sticky md:top-16 md:h-[calc(100vh-4rem)] flex-col justify-between overflow-hidden rounded-tr-[2.5rem] bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#043327] text-white shadow-xl shadow-emerald-950/20">
          {/* Soft glow + rings for depth (decorative only) */}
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

          <div className="relative z-10 flex-1 space-y-6 overflow-y-auto p-5 pt-7 lg:p-6 lg:pt-8">
            <NavList pathname={pathname} label="Resident Portal Navigation" />
          </div>

          <div className="relative z-10 p-5 pt-2 lg:p-6 lg:pt-2">
            <DeskCard />
          </div>
        </aside>

        {/* Main Content Area */}
        <section className="flex-1 min-w-0 bg-[#f4f8f5] overflow-y-auto flex flex-col justify-between">
          <div className="max-w-7xl mx-auto p-6 sm:p-8 lg:p-10 w-full flex-1">
            {children}
          </div>
          <DashboardFooter />
        </section>
      </div>
    </ProtectedRoute>
  );
}