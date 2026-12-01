import React from 'react';
import { PortalNavigationSkeleton } from '@/components/ui/SystemStates';

export default function RootLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f8f5] px-4">
      <PortalNavigationSkeleton mode="card" label="Preparing SABTRACK…" />
    </div>
  );
}
