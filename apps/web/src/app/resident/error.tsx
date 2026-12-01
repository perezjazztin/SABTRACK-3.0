'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function ResidentPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Resident portal route error:', error);
  }, [error]);

  return (
    <SystemErrorState
      code="500"
      title="Resident workspace could not load"
      message="We hit a snag while loading this resident view. Try again or return to your collection dashboard."
      onRetry={reset}
      homeHref="/resident"
      homeLabel="Return to Dashboard"
    />
  );
}
