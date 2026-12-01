'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function AdminPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Admin portal route error:', error);
  }, [error]);

  return (
    <SystemErrorState
      code="500"
      title="Operations module could not load"
      message="An unexpected error occurred while rendering this Barangay Operations view. Try refreshing the module or return to Overview."
      onRetry={reset}
      homeHref="/admin"
      homeLabel="Return to Overview"
    />
  );
}
