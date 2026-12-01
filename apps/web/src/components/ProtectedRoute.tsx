'use client';

import React, { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { UserRole } from '@/types/auth';
import { AuthStateCard, PortalNavigationSkeleton } from '@/components/ui/SystemStates';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: UserRole | UserRole[];
  requiredPermission?: string;
  moduleName?: string;
  loadingMode?: 'portal' | 'content' | 'card';
}

// Route guard wrapper enforcing authentication, role matching, or granular permission checks.
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requiredRole,
  requiredPermission,
  moduleName = 'Protected Module',
  loadingMode = 'content',
}) => {
  const {
    user,
    loading,
    isLoggingOut,
    sessionExpired,
    isAuthenticated,
    hasRole,
    hasPermission,
    logout,
  } = useAuth();
  const [switching, setSwitching] = useState(false);

  const handleSwitchAccount = async () => {
    setSwitching(true);
    try {
      await logout();
    } catch (err) {
      console.warn('Logout error during account switch:', err);
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/register';
    }
  };

  if (isLoggingOut) {
    return <AuthStateCard variant="signing_out" />;
  }

  if (loading) {
    return (
      <PortalNavigationSkeleton
        mode={loadingMode}
        label={`Loading ${moduleName}...`}
      />
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <AuthStateCard
        variant={sessionExpired ? 'session_expired' : 'unauthenticated'}
        moduleName={moduleName}
      />
    );
  }

  const portalHref = user.role === 'RESIDENT' ? '/resident' : '/admin';

  if (requiredRole && !hasRole(requiredRole)) {
    const rolesStr = Array.isArray(requiredRole) ? requiredRole.join(' or ') : requiredRole;
    return (
      <AuthStateCard
        variant="forbidden_role"
        moduleName={moduleName}
        userEmail={user.email}
        userRole={user.role}
        requiredRoleText={rolesStr}
        portalHref={portalHref}
        onSwitchAccount={handleSwitchAccount}
        switching={switching}
      />
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <AuthStateCard
        variant="forbidden_permission"
        moduleName={moduleName}
        requiredPermission={requiredPermission}
        portalHref={portalHref}
        onSwitchAccount={handleSwitchAccount}
        switching={switching}
      />
    );
  }

  return <>{children}</>;
};
