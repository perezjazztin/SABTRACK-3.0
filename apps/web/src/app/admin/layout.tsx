'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth-context';
import { Menu, X } from 'lucide-react';
import {
  LayoutDashboard,
  FileCheck2,
  CalendarDays,
  Award,
  BarChart3,
  Megaphone,
  Users,
  Lock,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DashboardFooter } from '@/components/DashboardFooter';
import { ADMIN_NAV, AdminNavMenu } from '@/components/AdminNavigation';

export { ADMIN_NAV } from '@/components/AdminNavigation';
export type { AdminNavItem, AdminSubNavItem } from '@/components/AdminNavigation';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-900';

// Overview only matches exactly; other items stay active on nested pages (e.g. /admin/reports/123).
const isActivePath = (pathname: string, href: string) =>
  href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

// Shared nav list used by both the desktop sidebar and the mobile drawer.
function NavList({
  pathname,
  role,
  label,
  onNavigate,
}: {
  pathname: string;
  role?: string;
  label: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="space-y-1" aria-label={label}>
      {ADMIN_NAV.map((item) => {
        const active = isActivePath(pathname, item.href);
        const Icon = item.icon;
        const requiresAdmin = item.minRole === 'BARANGAY_ADMIN';
        const isPermitted = role === 'BARANGAY_ADMIN' || !requiresAdmin;
        const isViewOnly = role === 'BARANGAY_STAFF' && (item as any).viewOnlyForStaff;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            aria-disabled={!isPermitted || undefined}
            className={cn(
              'group flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none',
              focusRing,
              active
                ? 'bg-white text-emerald-900 shadow-lg shadow-black/10'
                : isPermitted
                ? 'text-emerald-50/80 hover:bg-white/10 hover:text-white'
                : 'cursor-not-allowed text-emerald-100/40'
            )}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Icon
                className={cn(
                  'h-[18px] w-[18px] flex-shrink-0 transition-colors',
                  active ? 'text-emerald-700' : 'text-emerald-200 group-hover:text-lime-200'
                )}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </span>

            {isViewOnly && !active && (
              <span className="flex-shrink-0 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-100">
                View only
              </span>
            )}

            {!isPermitted && (
              <span className="inline-flex flex-shrink-0 items-center rounded-md border border-rose-300/30 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                <Lock className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
                Admin
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

// Signed-in role card, takes the place of the plain version footer.
function RoleCard({ role }: { role?: string }) {
  const isStaff = role === 'BARANGAY_STAFF';
  return (
    <div className="space-y-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg bg-lime-300 text-emerald-950">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-sm font-bold text-lime-200">
          {isStaff ? 'Staff console' : 'Admin console'}
        </span>
      </div>
      <div>
        <p className="text-sm font-bold text-white">Barangay Sabang</p>
        <p className="mt-1 text-[11px] leading-snug text-emerald-100/80">
          {isStaff
            ? 'Some sections are view only for staff accounts.'
            : 'Full access to every section of the console.'}
        </p>
      </div>
      <p className="text-[11px] font-medium text-emerald-100/70">SABTRACK v3.0</p>
    </div>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav =
    ADMIN_NAV.find((item) => {
      if (item.staffOnly && user?.role === 'BARANGAY_ADMIN') return false;
      if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') return false;
      if (item.href === pathname) return true;
      if (item.href !== '/admin' && pathname?.startsWith(item.href)) return true;
      return false;
    }) || ADMIN_NAV[0];
    ADMIN_NAV.find((item) => isActivePath(pathname, item.href)) || ADMIN_NAV[0];

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      moduleName="Barangay Administrative Portal"
    >
      {/* bg here lets the sidebar's rounded top-right corner reveal the page colour behind it */}
      <div className="flex flex-col md:flex-row flex-1 min-h-[calc(100vh-4rem)] w-full bg-[#f4f8f5]">
        {/* Mobile header bar (visible only on small screens) */}
        <div className="md:hidden sticky top-16 z-30 bg-white border-b border-slate-200/70 px-4 py-3 flex items-center justify-between shadow-neu-xs">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="neu-button p-2 rounded-xl text-slate-700 hover:text-emerald-800 shadow-neu-xs flex items-center justify-center transition-all"
              aria-label="Toggle admin navigation"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-admin-menu"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 text-emerald-800" />
              ) : (
                <Menu className="w-5 h-5 text-emerald-800" />
              )}
            </button>
            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                {user?.role === 'BARANGAY_STAFF' ? 'Staff Console:' : 'Admin:'}
              </span>
              <span className="text-xs font-black text-slate-900">
                {currentNav.label}
              </span>
            </div>
          </div>
        </div>

        {/* Mobile drawer, same green look as the desktop sidebar */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-slate-200/70 p-4 space-y-3 shadow-neu-sm animate-fadeIn">
            <AdminNavMenu onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Full-Height Sticky Sidebar Flush to Left for Desktop (Hidden on mobile) */}
        <aside className="hidden md:flex md:w-64 lg:w-72 flex-shrink-0 bg-white border-r border-slate-200/70 md:sticky md:top-16 md:h-[calc(100vh-4rem)] flex-col justify-between overflow-y-auto p-4 lg:p-5 shadow-neu-xs">
          <div className="space-y-4">
            <AdminNavMenu />
          <div
            id="mobile-admin-menu"
            className="md:hidden relative overflow-hidden rounded-b-3xl bg-gradient-to-b from-[#065f46] via-[#064e3b] to-[#043327] p-4 space-y-4 text-white shadow-xl shadow-emerald-950/20 animate-fadeIn"
          >
            <NavList
              pathname={pathname}
              role={user?.role}
              label="Mobile Administrative Portal Navigation"
              onNavigate={() => setMobileMenuOpen(false)}
            />
            <RoleCard role={user?.role} />
          </div>
        )}

        {/* Desktop sidebar: solid green, rounded top-right corner, role card at the bottom */}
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

          <div className="relative z-10 flex-1 overflow-y-auto p-5 pt-7 lg:p-6 lg:pt-8">
            <NavList
              pathname={pathname}
              role={user?.role}
              label="Administrative Portal Navigation"
            />
          </div>

          <div className="relative z-10 p-5 pt-2 lg:p-6 lg:pt-2">
            <RoleCard role={user?.role} />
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