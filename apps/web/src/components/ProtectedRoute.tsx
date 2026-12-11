'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { UserRole } from '@/types/auth';
import { AuthStateCard, PortalNavigationSkeleton, SystemErrorState } from '@/components/ui/SystemStates';
import { getPortalBasePath } from '@/lib/portal-routes';
import { useAccountSwitch } from '@/lib/use-account-switch';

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
    authStatus,
    refreshSession,
  } = useAuth();
  const router = useRouter();
  const { switchAccount, switching, switchError } = useAccountSwitch(logout);

  // Redirect unauthenticated users (including after logout + browser Back or pasted protected URLs) to /login.
  useEffect(() => {
    if (!loading && !isLoggingOut && authStatus !== 'unavailable' && (!isAuthenticated || !user)) {
      if (typeof router?.replace === 'function') {
        router.replace(sessionExpired ? '/login?expired=1' : '/login');
      }
    }
  }, [loading, isLoggingOut, isAuthenticated, user, sessionExpired, authStatus, router]);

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

  if (authStatus === 'unavailable') {
    return <SystemErrorState
      code=""
      page={loadingMode !== 'content'}
      kind="network"
      title="We could not verify your session"
      message="Check your connection, then try again to open your workspace."
      onRetry={refreshSession}
    />;
  }

  if (!isAuthenticated || !user) {
    return (
      <AuthStateCard
        variant={sessionExpired ? 'session_expired' : 'unauthenticated'}
        moduleName={moduleName}
        page={loadingMode !== 'content'}
      />
    );
  }

  const portalHref = getPortalBasePath(user.role);

  if (requiredRole && !hasRole(requiredRole)) {
    return (
      <AuthStateCard
        variant="forbidden_role"
        moduleName={moduleName}
        portalHref={portalHref}
        onSwitchAccount={switchAccount}
        switching={switching}
        switchError={switchError}
        page={loadingMode !== 'content'}
      />
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <AuthStateCard
        variant="forbidden_permission"
        moduleName={moduleName}
        portalHref={portalHref}
        onSwitchAccount={switchAccount}
        switching={switching}
        switchError={switchError}
      />
    );
  }

  return <React.Fragment key={`${user.id}:${user.role}`}>{children}</React.Fragment>;
};
