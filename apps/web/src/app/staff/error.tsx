'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function StaffPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Staff portal route error:', error);
  }, [error]);

  return (
    <SystemErrorState
      code="500"
      title="Operations module could not load"
      message="An unexpected error occurred while rendering this Barangay Staff view. Try refreshing the module or return to Overview."
      onRetry={reset}
      homeHref="/staff"
      homeLabel="Return to Overview"
    />
  );
}
