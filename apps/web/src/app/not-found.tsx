'use client';

import { NotFoundState } from '@/components/ui/SystemStates';
import { useAuth } from '@/lib/auth-context';
import { getPortalBasePath } from '@/lib/portal-routes';

export default function GlobalNotFound() {
  const { user, loading, isLoggingOut } = useAuth();
  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center bg-[#f4f8f5] px-4 py-10">
      <NotFoundState page portalHref={user && !loading && !isLoggingOut ? getPortalBasePath(user.role) : undefined} />
    </div>
  );
}
