'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function ResidentPortalError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') console.error('Resident portal route error:', error);
  }, [error]);

  return (
    <SystemErrorState
      code="500"
      title="Resident workspace could not load"
      message="This view could not load. Try again or return to your resident dashboard."
      onRetry={retry ?? reset}
      homeHref="/resident"
      homeLabel="Return to Dashboard"
    />
  );
}
