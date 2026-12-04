'use client';

import { useAuth } from '@/lib/auth-context';
import { AuthStateCard, PortalNavigationSkeleton } from '@/components/ui/SystemStates';
import { getPortalBasePath } from '@/lib/portal-routes';
import { useAccountSwitch } from '@/lib/use-account-switch';

export default function ForbiddenPage() {
  const { user, loading, isLoggingOut, logout } = useAuth();
  const { switchAccount, switching, switchError } = useAccountSwitch(logout);

  return (
    <div className="grid min-h-[65vh] place-items-center bg-civic-sand px-4 py-8">
      {loading && !isLoggingOut ? (
        <PortalNavigationSkeleton mode="card" label="Checking your session…" />
      ) : (
        <AuthStateCard
          page
          variant={isLoggingOut ? 'signing_out' : 'forbidden_role'}
          portalHref={user ? getPortalBasePath(user.role) : '/'}
          onSwitchAccount={user ? switchAccount : undefined}
          switching={switching}
          switchError={switchError}
        />
      )}
    </div>
  );
}
