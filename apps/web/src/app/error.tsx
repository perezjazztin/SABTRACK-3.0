'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function RootError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') console.error('Unhandled SABTRACK route error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center bg-[#f4f8f5] px-4 py-10">
      <SystemErrorState
        code="500"
        page
        title="We ran into an unexpected page error"
        message="This page could not load. Try again or return home."
        onRetry={retry ?? reset}
        homeHref="/"
        homeLabel="Back to Home"
      />
    </div>
  );
}
