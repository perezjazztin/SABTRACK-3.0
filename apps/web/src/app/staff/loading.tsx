import React from 'react';
import { PortalNavigationSkeleton } from '@/components/ui/SystemStates';

export default function StaffPortalLoading() {
  return (
    <PortalNavigationSkeleton
      mode="content"
      label="Loading Barangay Staff Portal…"
    />
  );
}
