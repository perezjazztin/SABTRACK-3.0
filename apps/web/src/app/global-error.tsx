'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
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
          className="w-full max-w-lg rounded-3xl border border-emerald-900/10 bg-white/95 p-8 sm:p-10 text-center shadow-[0_16px_42px_-20px_rgba(6,78,59,0.24)] space-y-5"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-rose-50 text-rose-600 ring-1 ring-rose-200">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-700 ring-1 ring-rose-200">
              Status 500
            </span>
            <h1 className="text-2xl font-extrabold text-emerald-950">
              Unexpected System Error
            </h1>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              SABTRACK encountered an unexpected error at the application shell. Reload the page or return to the home screen.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#0b5d3f] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#084c33]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try Again
            </button>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Back to Home
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
