'use client';

import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  page: number;
  pageSize: number;
  total: number;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  loading?: boolean;
  label: string;
}

function visiblePages(page: number, last: number) {
  if (last <= 5) return Array.from({ length: last }, (_, i) => i + 1);
  const start = Math.max(2, Math.min(page - 1, last - 3));
  const result = [1, start, start + 1, start + 2, last];
  return result.flatMap<number | string>((number, index) => index && number - result[index - 1] > 1
    ? [`gap-${number}`, number] : [number]);
}

const buttonClass = 'inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-emerald-900/10 bg-white px-2 text-sm font-bold text-emerald-900 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50 disabled:cursor-default';

export function Pagination({ page, pageSize, total, setPage, setPageSize, loading, label }: Props) {
  if (!total) return null;
  const last = Math.ceil(total / pageSize);
  const current = Math.min(page, last);
  const controls = [
    { title: 'First page', icon: ChevronFirst, to: 1, disabled: current === 1 },
    { title: 'Previous page', icon: ChevronLeft, to: current - 1, disabled: current === 1 },
    { title: 'Next page', icon: ChevronRight, to: current + 1, disabled: current === last },
    { title: 'Last page', icon: ChevronLast, to: last, disabled: current === last },
  ];
  const direction = ({ title, icon: Icon, to, disabled }: typeof controls[number]) => (
    <button key={title} type="button" aria-label={title} disabled={loading || disabled} onClick={() => setPage(to)} className={buttonClass}>
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );

  return (
    <nav aria-label={`${label} pagination`} aria-busy={loading} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/10 bg-white p-3 text-slate-700">
      <p className="text-sm" aria-live="polite">
        Showing {(current - 1) * pageSize + 1}–{Math.min(current * pageSize, total)} of {total.toLocaleString()} {label}
        {last > 1 && <span className="block text-xs">Page {current} of {last}</span>}
      </p>
      {last > 1 && (
        <div className="flex max-w-full flex-wrap items-center gap-1">
          {controls.slice(0, 2).map(direction)}
          {visiblePages(current, last).map((entry) => typeof entry === 'string'
            ? <span key={entry} aria-hidden="true" className="px-1">…</span>
            : <button
                type="button" key={entry} aria-label={`Page ${entry}`} aria-current={entry === current ? 'page' : undefined}
                disabled={loading} onClick={() => entry !== current && setPage(entry)}
                className={`${buttonClass} ${entry === current ? 'border-emerald-800 !bg-emerald-800 !text-white' : ''}`}
              >{entry}</button>
          )}
          {controls.slice(2).map(direction)}
        </div>
      )}
      {total > 10 && (
        <label className="flex items-center gap-2 text-sm font-semibold">
          Per page
          <select value={pageSize} disabled={loading} onChange={(event) => setPageSize(Number(event.target.value))} className={buttonClass}>
            {[10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      )}
    </nav>
  );
}
