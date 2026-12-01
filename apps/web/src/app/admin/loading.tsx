import React from 'react';
import { PortalNavigationSkeleton } from '@/components/ui/SystemStates';

export default function AdminPortalLoading() {
  return (
    <PortalNavigationSkeleton
      mode="content"
      label="Loading Barangay Operations Portal…"
    />
  );
}
