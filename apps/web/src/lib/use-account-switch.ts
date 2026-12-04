'use client';

import { useRef, useState } from 'react';

export function useAccountSwitch(logout: (requireConfirmation?: boolean) => Promise<void>) {
  const inFlight = useRef(false);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  async function switchAccount() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSwitching(true);
    setSwitchError(null);
    try {
      await logout(true);
      window.location.href = '/login';
    } catch {
      setSwitchError('We could not sign you out. Check your connection and try switching accounts again.');
      inFlight.current = false;
      setSwitching(false);
    }
  }

  return { switchAccount, switching, switchError };
}
