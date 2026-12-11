'use client';

import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import { SkeletonCardList } from '@/components/ui/SystemStates';

export const publicHeading = 'font-[family-name:var(--font-display)] font-extrabold tracking-tight text-emerald-950';
export const publicCard = 'rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm sm:p-6';
export const publicFocus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700';
export const publicInput = `min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 ${publicFocus}`;
export const publicLink = `inline-flex min-h-11 items-center gap-2 rounded-full font-bold text-emerald-800 underline decoration-emerald-800/40 underline-offset-4 hover:text-emerald-950 ${publicFocus}`;

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div id="home" className="flex-1 bg-gradient-to-b from-emerald-50 to-civic-sand">
      <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-28 sm:px-6 sm:pt-32 lg:px-8">
        {children}
      </div>
    </div>
  );
}

export function PublicIntro({ icon: Icon, title, description }: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <header className="mb-8 space-y-3 border-b border-emerald-900/10 pb-7">
      <span className="grid h-12 w-12 place-items-center rounded-2xl rounded-tr-md bg-emerald-100 text-emerald-800">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <h1 className={`${publicHeading} text-4xl sm:text-5xl`}>{title}</h1>
      <p className="max-w-2xl text-base leading-relaxed text-slate-700 sm:text-lg">{description}</p>
    </header>
  );
}

type PublicState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export function PublicData<T>({ load, children }: {
  load: (signal: AbortSignal) => Promise<T>;
  children: (data: T) => ReactNode;
}) {
  const [state, setState] = useState<PublicState<T>>({ status: 'loading' });
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const data = await load(controller.signal);
      if (inFlight.current === controller) setState({ status: 'ready', data });
    } catch (error) {
      if (inFlight.current === controller) {
        const status = error instanceof ApiClientError ? error.statusCode : undefined;
        if (status === 404) {
          setState({ status: 'missing' });
        } else {
          setState({
            status: 'error',
            message: status === 0
              ? 'Could not reach SABTRACK. Check your connection and try again.'
              : 'Public information is temporarily unavailable. Try again in a moment.',
          });
        }
      }
    } finally {
      clearTimeout(timeout);
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [load]);

  useEffect(() => {
    void refresh();
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [refresh]);

  useRealtimeSync(refresh, { intervalMs: 30000, websocket: false });

  if (state.status === 'loading') {
    return <SkeletonCardList />;
  }
  if (state.status === 'missing') {
    return <p role="status" className={publicCard}>This announcement is no longer available or could not be found.</p>;
  }
  if (state.status === 'error') {
    return (
      <div className={publicCard}>
        <p role="alert">{state.message}</p>
        <button
          type="button"
          className={`mt-3 rounded-full bg-emerald-800 px-4 py-2.5 font-bold text-white hover:bg-emerald-950 ${publicFocus}`}
          onClick={() => {
            setState({ status: 'loading' });
            void refresh();
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  return children(state.data);
}
