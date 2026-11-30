'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth-context';
import { Menu, X } from 'lucide-react';
import { DashboardFooter } from '@/components/DashboardFooter';
import { ADMIN_NAV, AdminNavMenu } from '@/components/AdminNavigation';

export { ADMIN_NAV } from '@/components/AdminNavigation';
export type { AdminNavItem, AdminSubNavItem } from '@/components/AdminNavigation';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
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

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
      moduleName="Barangay Administrative Portal"
    >
      <div className="flex flex-col md:flex-row flex-1 min-h-[calc(100vh-4rem)] w-full bg-[#f4f8f5]">
        {/* Mobile Header Bar with Three Horizontal Lines (Visible only when minimized / mobile screens) */}
        <div className="md:hidden sticky top-16 z-30 bg-white border-b border-slate-200/70 px-4 py-3 flex items-center justify-between shadow-neu-xs">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="neu-button p-2 rounded-xl text-slate-700 hover:text-emerald-800 shadow-neu-xs flex items-center justify-center transition-all"
              aria-label="Toggle admin navigation"
              aria-expanded={mobileMenuOpen}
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

        {/* Mobile Drawer (Collapsed by default, opens via the three horizontal lines) */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-slate-200/70 p-4 space-y-3 shadow-neu-sm animate-fadeIn">
            <AdminNavMenu onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Full-Height Sticky Sidebar Flush to Left for Desktop (Hidden on mobile) */}
        <aside className="hidden md:flex md:w-64 lg:w-72 flex-shrink-0 bg-white border-r border-slate-200/70 md:sticky md:top-16 md:h-[calc(100vh-4rem)] flex-col justify-between overflow-y-auto p-4 lg:p-5 shadow-neu-xs">
          <div className="space-y-4">
            <AdminNavMenu />
          </div>

          {/* Sidebar Footer Attribution */}
          <div className="pt-4 border-t border-slate-200/60 mt-6 text-center">
            <p className="text-[10px] text-slate-400 font-mono">
              SABTRACK v3.0 &bull; Barangay Sabang
            </p>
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
