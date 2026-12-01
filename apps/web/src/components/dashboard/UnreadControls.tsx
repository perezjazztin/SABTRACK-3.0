'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Bell, Check, CheckCheck, Sparkles } from 'lucide-react';
import { getNotifications } from '@/lib/api-client';
import { useOptionalNotifications } from '@/lib/notification-context';
import { UserNotificationItem } from '@/types/notifications';
import { cn } from '@/lib/utils';

/**
 * Subtle lime-green pill indicating an unread notification or new update on content cards/rows.
 */
export function UnreadDotPill({
  label = 'New',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-[#b6f23a] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#082f23] shadow-sm',
        className
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#064e3b]" aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * Reusable "Mark all as read" control shown when the module (or global) has unread notifications.
 */
export function MarkAllReadButton({
  module,
  subKey,
  className,
  onMarked,
}: {
  module?: string;
  subKey?: string;
  className?: string;
  onMarked?: () => void;
}) {
  const { summary, getModuleUnread, getSubUnread, markAllModuleRead } =
    useOptionalNotifications();
  const [busy, setBusy] = useState(false);

  const count = module
    ? subKey
      ? getSubUnread(module, subKey)
      : getModuleUnread(module)
    : summary.total_unread;

  if (count <= 0) {
    return null;
  }

  const handleClick = async () => {
    setBusy(true);
    try {
      await markAllModuleRead(module, subKey);
      onMarked?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-900 transition-colors hover:bg-[#b6f23a]/35 disabled:opacity-50',
        className
      )}
    >
      <CheckCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
      <span>Mark all as read ({count})</span>
    </button>
  );
}

/**
 * Compact unread updates banner for modules whose updates appear across tables/lists
 * (e.g., Collection Schedules changes, Schedule Advisories, or Staff User notifications).
 */
export function ModuleNotificationBanner({
  module,
  title = 'Unread Updates',
  className,
}: {
  module: string;
  title?: string;
  className?: string;
}) {
  const { getModuleUnread, markOneRead, markAllModuleRead } = useOptionalNotifications();
  const unreadCount = getModuleUnread(module);
  const [items, setItems] = useState<UserNotificationItem[]>([]);

  const loadUnread = useCallback(async () => {
    if (unreadCount <= 0) {
      setItems([]);
      return;
    }
    try {
      const res = await getNotifications({ module, unreadOnly: true, limit: 10 });
      setItems(res.items || []);
    } catch {
      // Non-blocking fallback
    }
  }, [module, unreadCount]);

  useEffect(() => {
    loadUnread();
  }, [loadUnread]);

  if (unreadCount <= 0) {
    return null;
  }

  return (
    <section
      aria-label={title}
      className={cn(
        'rounded-2xl border border-[#b6f23a]/80 bg-emerald-50/75 p-4 shadow-sm space-y-2.5',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#b6f23a] text-[#082f23]">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-extrabold text-[#082f23]">
            {title}
          </span>
          <span className="rounded-full bg-[#b6f23a] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#082f23]">
            {unreadCount}
          </span>
        </div>

        <button
          type="button"
          onClick={() => markAllModuleRead(module)}
          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-emerald-900 ring-1 ring-emerald-900/15 transition hover:bg-emerald-100"
        >
          <CheckCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          Mark all as read
        </button>
      </div>

      {items.length > 0 && (
        <ul className="space-y-1.5">
          {items.map((n) => (
            <li
              key={n.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-white px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3 flex-shrink-0 text-emerald-700" aria-hidden="true" />
                  <span className="truncate font-bold text-slate-900">{n.title}</span>
                </div>
                {n.message && (
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{n.message}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => markOneRead(n.id)}
                className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 transition hover:bg-[#b6f23a]/50"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Mark as read
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
