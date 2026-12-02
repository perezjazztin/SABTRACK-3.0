'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth-context';
import { ADMIN_NAV, AdminNavMenu } from '@/components/AdminNavigation';
import { DashboardShell } from '@/components/dashboard/DashboardShell';

export { ADMIN_NAV } from '@/components/AdminNavigation';
export type { AdminNavItem, AdminSubNavItem } from '@/components/AdminNavigation';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const { user } = useAuth();

  const currentNav =
    ADMIN_NAV.find((item) => {
      if (item.staffOnly && user?.role === 'BARANGAY_ADMIN') return false;
      if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') return false;
      if (item.href === pathname) return true;
      if (item.href !== '/admin' && pathname.startsWith(item.href)) return true;
      return false;
    }) || ADMIN_NAV[0];

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_ADMIN']}
      moduleName="Barangay Administrative Portal"
      loadingMode="portal"
    >
      <DashboardShell
        homeHref="/admin"
        currentPageLabel={currentNav.label}
        renderNav={({ collapsed, onNavigate, mobile }) => (
          <AdminNavMenu
            basePath="/admin"
            collapsed={collapsed}
            onNavigate={onNavigate}
            ariaLabel={
              mobile
                ? 'Mobile Administrative Portal Navigation'
                : 'Administrative Portal Navigation'
            }
          />
        )}
      >
        {children}
      </DashboardShell>
    </ProtectedRoute>
  );
}
