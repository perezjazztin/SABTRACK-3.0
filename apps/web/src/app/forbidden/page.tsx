'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AuthStateCard } from '@/components/ui/SystemStates';
import { getPortalBasePath } from '@/lib/portal-routes';

function ForbiddenContent() {
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();
  const [switching, setSwitching] = useState(false);

  const currentRole = user?.role || searchParams?.get('role') || 'UNKNOWN';
  const requiredRoleText = searchParams?.get('required') || 'authorized';
  const moduleName = searchParams?.get('module') || 'Protected Workspace';
  const portalHref = getPortalBasePath(currentRole);

  const handleSwitchAccount = async () => {
    setSwitching(true);
    try {
      await logout();
    } catch {
      // Proceed to registration/login switch even if session is already cleared
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
  };

  return (
    <AuthStateCard
      variant="forbidden_role"
      moduleName={moduleName}
      userEmail={user?.email || 'active account'}
      userRole={currentRole}
      requiredRoleText={requiredRoleText}
      portalHref={portalHref}
      onSwitchAccount={handleSwitchAccount}
      switching={switching}
    />
  );
}

export default function ForbiddenPage() {
  return (
    <Suspense
      fallback={
        <AuthStateCard
          variant="forbidden_role"
          moduleName="Protected Workspace"
          userEmail="active account"
          userRole="UNKNOWN"
          requiredRoleText="authorized"
          portalHref="/"
        />
      }
    >
      <ForbiddenContent />
    </Suspense>
  );
}
