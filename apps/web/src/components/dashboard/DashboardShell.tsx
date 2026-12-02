'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { NotificationProvider } from '@/lib/notification-context';
import { DashboardSidebar, DashboardSidebarProps } from './DashboardSidebar';

const COLLAPSE_STORAGE_KEY = 'sabtrack_sidebar_collapsed';

export interface DashboardShellProps {
  homeHref: string;
  currentPageLabel: string;
  renderNav: DashboardSidebarProps['renderNav'];
  children: React.ReactNode;
}

/**
 * Shared portal layout shell providing full-height collapsible sidebar navigation,
 * responsive mobile/tablet drawer, fluid main content region, and compact footer.
 */
export function DashboardShell({
  homeHref,
  currentPageLabel,
  renderNav,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Restore sidebar preference from localStorage after mount to avoid hydration mismatches.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
      if (saved === 'true') {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Automatically close mobile drawer on route change.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleToggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  return (
    <NotificationProvider>
      <div className="flex min-h-screen w-full flex-col bg-[#f4f8f5] lg:flex-row print:block print:min-h-0 print:bg-white">
        <DashboardSidebar
          homeHref={homeHref}
          currentPageLabel={currentPageLabel}
          collapsed={collapsed}
          onToggleCollapse={handleToggleCollapse}
          mobileOpen={mobileOpen}
          onOpenMobile={() => setMobileOpen(true)}
          onCloseMobile={() => setMobileOpen(false)}
          renderNav={renderNav}
        />

        {/* Main Content Area: automatically expands/contracts beside the sidebar */}
        <section className="relative flex min-h-screen min-w-0 flex-1 flex-col bg-[#f4f8f5] print:block print:min-h-0 print:bg-white">
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden print:hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-emerald-50/80 via-[#f4f8f5] to-lime-50/40" />
            <div className="absolute -right-24 top-0 h-80 w-80 rounded-full bg-[#b6f23a]/15 blur-3xl" />
            <div className="absolute left-1/4 bottom-0 h-80 w-80 rounded-full bg-emerald-300/15 blur-3xl" />
          </div>
          <div
            key={pathname || 'dashboard'}
            className="sab-page-enter mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7 print:max-w-none print:p-0 print:animate-none"
          >
            {children}
          </div>
        </section>
      </div>
    </NotificationProvider>
  );
}
