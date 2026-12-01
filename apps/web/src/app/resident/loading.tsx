import React from 'react';
import { PortalNavigationSkeleton } from '@/components/ui/SystemStates';

export default function ResidentPortalLoading() {
  return (
    <PortalNavigationSkeleton
      mode="content"
      label="Loading Resident Portal…"
    />
  );
}
