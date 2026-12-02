'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth-context';
import { getPersonnelNav, AdminNavMenu } from '@/components/AdminNavigation';
import { DashboardShell } from '@/components/dashboard/DashboardShell';

export { STAFF_NAV } from '@/components/AdminNavigation';

export default function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const { user } = useAuth();
  const staffNav = getPersonnelNav('/staff');

  const currentNav =
    staffNav.find((item) => {
      if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') return false;
      if (item.href === pathname) return true;
      if (item.href !== '/staff' && pathname.startsWith(item.href)) return true;
      return false;
    }) || staffNav[0];

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_STAFF']}
      moduleName="Barangay Staff Operations Portal"
      loadingMode="portal"
    >
      <DashboardShell
        homeHref="/staff"
        currentPageLabel={currentNav.label}
        renderNav={({ collapsed, onNavigate, mobile }) => (
          <AdminNavMenu
            basePath="/staff"
            collapsed={collapsed}
            onNavigate={onNavigate}
            ariaLabel={
              mobile
                ? 'Mobile Staff Operations Navigation'
                : 'Staff Operations Navigation'
            }
          />
        )}
      >
        {children}
      </DashboardShell>
    </ProtectedRoute>
  );
}
