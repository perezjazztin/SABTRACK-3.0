'use client';

import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Bricolage_Grotesque } from 'next/font/google';
import { CheckCircle2, Eye, AlertCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const adminDisplayFont = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['opsz'],
});

export const ADMIN_DISPLAY = 'font-[family-name:var(--font-display)]';

export const ADMIN_SURFACE =
  'rounded-3xl border border-white bg-white/95 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.26)] ring-1 ring-emerald-900/5';

export const ADMIN_SURFACE_INTERACTIVE =
  'rounded-3xl border border-white bg-white/95 shadow-[0_12px_32px_-16px_rgba(6,78,59,0.26)] ring-1 ring-emerald-900/5 transition-all duration-200 hover:-translate-y-0.5 hover:ring-emerald-700/20 hover:shadow-[0_18px_38px_-14px_rgba(6,78,59,0.34)] motion-reduce:transform-none motion-reduce:transition-none';

export const ADMIN_INPUT =
  'w-full rounded-xl border border-slate-200 bg-[#f6faf7] px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-emerald-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

export const ADMIN_SELECT =
  'rounded-xl border border-slate-200 bg-[#f6faf7] px-3 py-2 text-xs font-semibold text-slate-800 transition-colors focus:border-emerald-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

export const ADMIN_BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0b5d3f] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#084c33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5d3f] disabled:cursor-not-allowed disabled:opacity-50';

export const ADMIN_BTN_LIME =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#b6f23a] px-4 py-2.5 text-xs font-extrabold text-emerald-950 shadow-sm transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50';

export const ADMIN_BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-emerald-700/30 hover:bg-emerald-50/40 hover:text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50';

export const ADMIN_BTN_GHOST_LIGHT =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a] disabled:cursor-not-allowed disabled:opacity-50';

export const ADMIN_TH =
  'px-4 py-3.5 text-left text-[11px] font-extrabold uppercase tracking-wider text-emerald-950/75';

/**
 * Compact dark-emerald operational header aligned with SABTRACK's visual identity.
 */
export function AdminPageHeader({
  badge,
  subtitleTag,
  title,
  description,
  icon: Icon,
  summaryPills,
  actions,
  children,
}: {
  badge: string;
  subtitleTag?: string;
  title: string;
  description: string;
  icon?: React.ElementType;
  summaryPills?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        adminDisplayFont.variable,
        'relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-[0_20px_48px_-24px_rgba(6,78,59,0.65)] sm:p-6'
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full border border-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full border border-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-[#b6f23a]/10 blur-3xl"
      />

      <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#b6f23a] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-950">
              {badge}
            </span>
            {subtitleTag && (
              <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-50/90 ring-1 ring-white/15">
                {subtitleTag}
              </span>
            )}
          </div>

          <h1
            className={cn(
              ADMIN_DISPLAY,
              'flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl'
            )}
          >
            {Icon && (
              <span className="hidden h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-white/12 text-[#b6f23a] ring-1 ring-white/15 sm:grid">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            )}
            <span>{title}</span>
          </h1>

          <p className="max-w-2xl text-xs leading-relaxed text-emerald-50/80 sm:text-sm">
            {description}
          </p>

          {summaryPills && (
            <div className="flex flex-wrap items-center gap-2 pt-1.5 text-xs font-semibold">
              {summaryPills}
            </div>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto flex-shrink-0">
            {actions}
          </div>
        )}
      </div>

      {children && <div className="relative z-10 mt-4">{children}</div>}
    </section>
  );
}

const TONE_MAP = {
  emerald: {
    tile: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-900/10',
    value: 'text-emerald-900',
    dot: 'bg-emerald-500',
  },
  rose: {
    tile: 'bg-rose-50 text-rose-600 ring-1 ring-rose-900/10',
    value: 'text-slate-900',
    dot: 'bg-rose-500',
  },
  amber: {
    tile: 'bg-amber-50 text-amber-600 ring-1 ring-amber-900/10',
    value: 'text-slate-900',
    dot: 'bg-amber-500',
  },
  sky: {
    tile: 'bg-sky-50 text-sky-600 ring-1 ring-sky-900/10',
    value: 'text-slate-900',
    dot: 'bg-sky-500',
  },
  slate: {
    tile: 'bg-slate-100 text-slate-600 ring-1 ring-slate-900/5',
    value: 'text-slate-900',
    dot: 'bg-slate-400',
  },
};

export function AdminKpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'emerald',
  href,
  pulseDot = false,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon: React.ElementType;
  tone?: keyof typeof TONE_MAP;
  href?: string;
  pulseDot?: boolean;
}) {
  const t = TONE_MAP[tone];
  const inner = (
    <div className="flex h-full flex-col justify-between gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        <span className={cn('grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl', t.tile)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <div>
        <div className={cn(ADMIN_DISPLAY, 'text-2xl font-black tabular-nums sm:text-3xl', t.value)}>
          {value}
        </div>
        {hint && (
          <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            {pulseDot && (
              <span
                className={cn(
                  'inline-block h-2 w-2 rounded-full',
                  t.dot,
                  'animate-pulse motion-reduce:animate-none'
                )}
                aria-hidden="true"
              />
            )}
            <span>{hint}</span>
          </div>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className={cn(ADMIN_SURFACE_INTERACTIVE, 'block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700')}>
        {inner}
      </Link>
    );
  }

  return <div className={ADMIN_SURFACE}>{inner}</div>;
}

export function StaffReadOnlyBanner({
  description,
}: {
  description: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-sky-200/80 bg-sky-50/80 p-4 text-xs text-sky-950 shadow-xs">
      <div className="flex-shrink-0 rounded-xl bg-sky-100 p-2 text-sky-700">
        <Eye className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold">Staff View-Only Access Mode</p>
        <p className="mt-0.5 text-[11px] text-sky-800/90">{description}</p>
      </div>
      <span className="inline-flex flex-shrink-0 items-center rounded-md border border-sky-200 bg-sky-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-800">
        Read-Only
      </span>
    </div>
  );
}

export function AdminFeedbackBanner({
  type,
  text,
  onDismiss,
}: {
  type: 'success' | 'error';
  text: string;
  onDismiss?: () => void;
}) {
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium shadow-xs',
        type === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : 'border-rose-200 bg-rose-50 text-rose-800'
      )}
    >
      <div className="flex items-start gap-2 min-w-0 flex-1">
        {type === 'success' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" aria-hidden="true" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-600" aria-hidden="true" />
        )}
        <span className="min-w-0 break-words">{text}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="flex-shrink-0 text-xs font-bold underline hover:opacity-80"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function AdminModal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon: Icon,
  maxWidthClass = 'max-w-lg',
  titleId,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ElementType;
  maxWidthClass?: string;
  titleId?: string;
  children: React.ReactNode;
}) {
  const generatedTitleId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const headingId = titleId || generatedTitleId;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={cn(
          adminDisplayFont.variable,
          'flex max-h-[90vh] w-full flex-col rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-2xl',
          maxWidthClass
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && (
              <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800 ring-1 ring-emerald-900/10">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h3 id={headingId} className={cn(ADMIN_DISPLAY, 'text-base font-bold text-slate-900')}>
                {title}
              </h3>
              {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 overflow-y-auto pr-0.5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export function AdminConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AdminModal isOpen={isOpen} onClose={onCancel} title={title} maxWidthClass="max-w-md">
      <div className="space-y-4 text-xs">
        <p className="leading-relaxed text-slate-600">{message}</p>
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
          <button type="button" onClick={onCancel} disabled={busy} className={ADMIN_BTN_SECONDARY}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              'inline-flex items-center justify-center rounded-xl px-4 py-2 text-xs font-bold text-white transition-colors disabled:opacity-50',
              tone === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#0b5d3f] hover:bg-[#084c33]'
            )}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </AdminModal>
  );
}
