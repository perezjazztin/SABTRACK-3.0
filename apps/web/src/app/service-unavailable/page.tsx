'use client';

import { SystemErrorState } from '@/components/ui/SystemStates';

export default function ServiceUnavailablePage() {
  return (
    <div className="grid min-h-[65vh] place-items-center bg-civic-sand px-4 py-8">
      <SystemErrorState
        page
        code="503"
        kind="network"
        title="Service temporarily unavailable"
        message="SABTRACK could not verify access to this workspace. Check your connection and try again."
        onRetry={() => window.location.reload()}
      />
    </div>
  );
}
