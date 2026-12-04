'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function AdminPortalError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') console.error('Admin portal route error:', error);
  }, [error]);

  return (
    <SystemErrorState
      code="500"
      title="Operations module could not load"
      message="This administrator view could not load. Try again or return to Overview."
      onRetry={retry ?? reset}
      homeHref="/admin"
      homeLabel="Return to Overview"
    />
  );
}
