'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Menu, X } from 'lucide-react';
import { DashboardFooter } from '@/components/DashboardFooter';
import {
  RESIDENT_NAV,
  ResidentNavMenu,
  BarangayDeskCard,
} from '@/components/ResidentNavigation';

// Re-export resident portal navigation hierarchy for backwards compatibility and tests
export { RESIDENT_NAV };

// Layout shell providing hierarchical collapsible sidebar navigation and RBAC route protection
export default function ResidentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav =
    RESIDENT_NAV.find(
      (item) =>
        item.href === pathname ||
        (item.href !== '/resident' && pathname.startsWith(item.href))
    ) || RESIDENT_NAV[0];

  return (
    <ProtectedRoute
      requiredRole="RESIDENT"
      moduleName="Resident Portal"
    >
      <div className="flex flex-col md:flex-row flex-1 min-h-[calc(100vh-4rem)] w-full">
        {/* Mobile Header Bar with Hamburger Menu (Visible only on mobile screens) */}
        <div className="md:hidden sticky top-16 z-30 bg-white border-b border-slate-200/70 px-4 py-3 flex items-center justify-between shadow-neu-xs">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="neu-button p-2 rounded-xl text-slate-700 hover:text-civic-forest shadow-neu-xs flex items-center justify-center transition-all"
              aria-label="Toggle portal navigation"
              aria-expanded={mobileMenuOpen}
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
