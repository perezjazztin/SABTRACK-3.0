'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { RESIDENT_NAV, ResidentNavMenu } from '@/components/ResidentNavigation';
import { DashboardShell } from '@/components/dashboard/DashboardShell';

// Re-export resident portal navigation hierarchy for backwards compatibility and tests
export { RESIDENT_NAV };

// Layout shell providing sidebar navigation and RBAC route protection for resident portal views.
export default function ResidentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';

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
      loadingMode="portal"
    >
      <DashboardShell
        homeHref="/resident"
        currentPageLabel={currentNav.label}
        renderNav={({ collapsed, onNavigate, mobile }) => (
          <ResidentNavMenu
            collapsed={collapsed}
            onNavigate={onNavigate}
            ariaLabel={
              mobile
                ? 'Mobile Resident Portal Navigation'
                : 'Resident Portal Navigation'
            }
          />
        )}
      >
        {children}
      </DashboardShell>
    </ProtectedRoute>
  );
}
