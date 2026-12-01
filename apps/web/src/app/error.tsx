'use client';

import React, { useEffect } from 'react';
import { SystemErrorState } from '@/components/ui/SystemStates';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled SABTRACK route error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center bg-[#f4f8f5] px-4 py-10">
      <SystemErrorState
        code="500"
        title="We ran into an unexpected page error"
        message="This screen encountered a temporary issue while loading. Your Barangay Sabang data remains safe — please retry or return home."
        onRetry={reset}
        homeHref="/"
        homeLabel="Back to Home"
      />
    </div>
  );
}
