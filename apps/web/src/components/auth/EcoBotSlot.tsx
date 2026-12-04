'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

const Slot = createContext<HTMLDivElement | null>(null);
const SlotRef = createContext<((element: HTMLDivElement | null) => void) | undefined>(undefined);

export function EcoBotSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);

  return (
    <SlotRef.Provider value={setSlot}>
      <Slot.Provider value={slot}>{children}</Slot.Provider>
    </SlotRef.Provider>
  );
}

export function AuthEcoBotSlot({ className }: { className: string }) {
  const slotRef = useContext(SlotRef);
  return <div id="auth-ecobot" ref={slotRef} className={className} />;
}

export function useAuthEcoBotSlot() {
  return useContext(Slot);
}
