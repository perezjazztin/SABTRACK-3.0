'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Fatal SABTRACK application error:', error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4f8f5] text-slate-900 antialiased flex items-center justify-center px-4 py-12">
        <div
          role="alert"
          className="w-full max-w-lg rounded-3xl border border-emerald-900/10 bg-white p-8 text-center shadow-[0_18px_42px_-20px_rgba(6,78,59,0.28)] space-y-5"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">
              Status 500
            </span>
            <h1 className="text-xl font-extrabold text-slate-900">
              Unexpected System Error
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              SABTRACK encountered an unexpected error at the application shell. Reload the page or return to the home screen.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#0b5d3f] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#084c33]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try Again
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Back to Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
