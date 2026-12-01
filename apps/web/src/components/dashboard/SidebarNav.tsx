'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Layers, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SidebarSubNavItem {
  id: string;
  label: string;
  href: string;
  icon?: React.ElementType;
  badgeKey?: string;
  paramName?: string;
  paramValue?: string;
}

export interface SidebarNavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ElementType;
  badgeKey?: string;
  viewOnly?: boolean;
  isPermitted?: boolean;
  toggleAriaLabel?: string;
  submenuRegionLabel?: string;
  children?: SidebarSubNavItem[];
}

export interface SidebarNavProps {
  items: SidebarNavItem[];
  counts: Record<string, number>;
  collapsed?: boolean;
  onNavigate?: () => void;
  ariaLabel: string;
  isParentActive: (item: SidebarNavItem) => boolean;
  isSubActive: (sub: SidebarSubNavItem, parent: SidebarNavItem) => boolean;
  activeParentHref?: string | null;
  className?: string;
}

interface FlyoutState {
  item: SidebarNavItem;
  top: number;
  left: number;
  pinned: boolean;
}

/**
 * Shared dark-emerald sidebar navigation supporting expanded accordion trees
 * and compact collapsed icon rails with accessible tooltips and submenu flyouts.
 */
export function SidebarNav({
  items,
  counts,
  collapsed = false,
  onNavigate,
  ariaLabel,
  isParentActive,
  isSubActive,
  activeParentHref = null,
  className,
}: SidebarNavProps) {
  const [expandedHref, setExpandedHref] = useState<string | null>(activeParentHref);
  const [flyout, setFlyout] = useState<FlyoutState | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);

  // Automatically expand the active parent module when the active route changes.
  useEffect(() => {
    if (activeParentHref) {
      setExpandedHref(activeParentHref);
    }
  }, [activeParentHref]);

  // Clear collapsed flyout whenever switching back to expanded mode or navigating.
  useEffect(() => {
    if (!collapsed) {
      setFlyout(null);
    }
  }, [collapsed]);

  // Dismiss floating flyout on Escape key or outside click.
  useEffect(() => {
    if (!flyout) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFlyout(null);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        flyoutRef.current &&
        !flyoutRef.current.contains(target) &&
        !target.closest('[data-collapsed-nav-trigger]')
      ) {
        setFlyout(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [flyout]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setFlyout((prev) => (prev && !prev.pinned ? null : prev));
    }, 130);
  };

  const computeFlyoutPosition = (el: HTMLElement, childCount: number) => {
    const rect = el.getBoundingClientRect();
    const estimatedHeight = childCount > 0 ? Math.min(360, 68 + childCount * 38) : 44;
    const maxTop =
      typeof window !== 'undefined'
        ? Math.max(12, window.innerHeight - estimatedHeight - 16)
        : rect.top;
    return {
      top: Math.min(rect.top, maxTop),
      left: rect.right + 12,
    };
  };

  const openFlyout = (item: SidebarNavItem, el: HTMLElement, pinned: boolean) => {
    clearCloseTimer();
    const pos = computeFlyoutPosition(el, item.children?.length ?? 0);
    setFlyout({ item, top: pos.top, left: pos.left, pinned });
  };

  const toggleExpand = (href: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setExpandedHref((prev) => (prev === href ? null : href));
  };

  if (collapsed) {
    return (
      <>
        <nav className={cn('space-y-2 flex flex-col items-center', className)} aria-label={ariaLabel}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = isParentActive(item);
            const hasChildren = Boolean(item.children && item.children.length > 0);
            const permitted = item.isPermitted !== false;
            const parentBadgeCount = item.badgeKey ? counts[item.badgeKey] : undefined;
            const hasBadge = typeof parentBadgeCount === 'number' && parentBadgeCount > 0;
            const isFlyoutOpen = flyout?.item.href === item.href;

            const iconButtonClasses = cn(
              'relative grid h-11 w-11 place-items-center rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]',
              active
                ? 'bg-white text-[#064e3b] shadow-md'
                : permitted
                ? 'text-white/85 hover:bg-white/12 hover:text-white'
                : 'text-white/45 opacity-65 cursor-not-allowed'
            );

            const innerIconContent = (
              <>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-3 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#b6f23a]"
                  />
                )}
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                {hasBadge && (
                  <span
                    className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#b6f23a] px-1 font-mono text-[10px] font-extrabold leading-none text-emerald-950 shadow-sm ring-1 ring-emerald-950/15"
                  >
                    {parentBadgeCount > 99 ? '99+' : parentBadgeCount}
                  </span>
                )}
                {hasChildren && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full',
                      active ? 'bg-emerald-700' : 'bg-[#b6f23a]/85'
                    )}
                  />
                )}
              </>
            );

            if (hasChildren) {
              return (
                <button
                  key={item.href}
                  type="button"
                  data-collapsed-nav-trigger
                  aria-label={item.label}
                  aria-haspopup="menu"
                  aria-expanded={isFlyoutOpen}
                  title={item.label}
                  onClick={(e) => {
                    if (isFlyoutOpen && flyout?.pinned) {
                      setFlyout(null);
                    } else {
                      openFlyout(item, e.currentTarget, true);
                    }
                  }}
                  onMouseEnter={(e) => openFlyout(item, e.currentTarget, false)}
                  onMouseLeave={scheduleClose}
                  onFocus={(e) => openFlyout(item, e.currentTarget, false)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      openFlyout(item, e.currentTarget, true);
                    }
                  }}
                  className={iconButtonClasses}
                >
                  {innerIconContent}
                </button>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                data-collapsed-nav-trigger
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                title={item.label}
                onClick={() => {
                  setFlyout(null);
                  onNavigate?.();
                }}
                onMouseEnter={(e) => openFlyout(item, e.currentTarget, false)}
                onMouseLeave={scheduleClose}
                onFocus={(e) => openFlyout(item, e.currentTarget, false)}
                onBlur={scheduleClose}
                className={iconButtonClasses}
              >
                {innerIconContent}
              </Link>
            );
          })}
        </nav>

        {/* Floating tooltip or submenu flyout outside overflow container */}
        {flyout && (
          <div
            ref={flyoutRef}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            style={{ top: flyout.top, left: flyout.left }}
            role={flyout.item.children?.length ? 'menu' : 'tooltip'}
            aria-label={flyout.item.label}
            className={cn(
              'fixed z-50 rounded-2xl border border-white/15 bg-[#043327] text-white shadow-2xl',
              flyout.item.children?.length ? 'min-w-[232px] max-w-[270px] p-2' : 'px-3 py-2'
            )}
          >
            {flyout.item.children && flyout.item.children.length > 0 ? (
              <div className="space-y-1">
                <Link
                  href={flyout.item.href}
                  role="menuitem"
                  onClick={() => {
                    setFlyout(null);
                    onNavigate?.();
                  }}
                  className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-white transition-colors hover:bg-white/10"
                >
                  <span className="truncate">{flyout.item.label}</span>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {flyout.item.viewOnly && (
                      <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-100">
                        View Only
                      </span>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 text-[#b6f23a]" aria-hidden="true" />
                  </div>
                </Link>
                <div className="border-t border-white/10 pt-1 space-y-0.5">
                  {flyout.item.children.map((sub) => {
                    const SubIcon = sub.icon || Layers;
                    const subActive = isSubActive(sub, flyout.item);
                    const subCount = sub.badgeKey ? counts[sub.badgeKey] : undefined;

                    return (
                      <Link
                        key={sub.id}
                        href={sub.href}
                        role="menuitem"
                        onClick={() => {
                          setFlyout(null);
                          onNavigate?.();
                        }}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors',
                          subActive
                            ? 'bg-white text-[#064e3b] font-bold'
                            : 'text-white/85 hover:bg-white/10 hover:text-white font-medium'
                        )}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <SubIcon
                            className={cn(
                              'h-3.5 w-3.5 flex-shrink-0',
                              subActive ? 'text-[#064e3b]' : 'text-white/70'
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{sub.label}</span>
                        </span>
                        {typeof subCount === 'number' && subCount > 0 && (
                          <span
                            className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[#b6f23a] px-1 font-mono text-[10px] font-extrabold text-emerald-950 shadow-sm"
                          >
                            {subCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 whitespace-nowrap text-xs font-semibold">
                <span>{flyout.item.label}</span>
                {flyout.item.viewOnly && (
                  <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-100">
                    View Only
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <nav className={cn('space-y-1.5', className)} aria-label={ariaLabel}>
      {items.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isExpanded = expandedHref === item.href;
        const parentActive = isParentActive(item);
        const Icon = item.icon;
        const permitted = item.isPermitted !== false;
        const parentBadgeCount = item.badgeKey ? counts[item.badgeKey] : undefined;
        const submenuId = `submenu-${item.id}`;

        return (
          <div key={item.href} className="space-y-1">
            {/* Parent Navigation Item */}
            <div
              className={cn(
                'group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-all duration-150',
                parentActive
                  ? 'bg-white text-[#064e3b] font-bold shadow-md'
                  : permitted
                  ? 'text-white/95 hover:bg-white/10 font-medium'
                  : 'text-white/45 opacity-65 cursor-not-allowed'
              )}
            >
              <Link
                href={item.href}
                aria-current={parentActive ? 'page' : undefined}
                onClick={() => {
                  if (hasChildren) {
                    setExpandedHref(item.href);
                  }
                  onNavigate?.();
                }}
                className="flex items-center space-x-3 flex-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a] rounded-lg"
              >
                <Icon
                  className={cn(
                    'w-[18px] h-[18px] flex-shrink-0 transition-colors',
                    parentActive ? 'text-[#064e3b]' : 'text-white/90 group-hover:text-white'
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>

              <div className="flex items-center space-x-1.5 flex-shrink-0 ml-2">
                {item.viewOnly && (
                  <span
                    className={cn(
                      'inline-flex items-center text-[10px] px-1.5 py-0.5 rounded font-mono border',
                      parentActive
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-200'
                        : 'bg-white/15 text-emerald-100 border-white/20'
                    )}
                  >
                    View Only
                  </span>
                )}

                {!permitted && (
                  <span className="inline-flex items-center text-[10px] text-rose-100 bg-rose-500/20 px-1.5 py-0.5 rounded font-mono border border-rose-300/30">
                    <Lock className="w-2.5 h-2.5 mr-0.5" aria-hidden="true" />
                    Admin
                  </span>
                )}

                {typeof parentBadgeCount === 'number' && parentBadgeCount > 0 && (
                  <span
                    className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#b6f23a] text-emerald-950 text-[11px] font-extrabold font-mono shadow-sm ring-1 ring-emerald-950/10"
                  >
                    {parentBadgeCount}
                  </span>
                )}

                {hasChildren && (
                  <button
                    type="button"
                    onClick={(e) => toggleExpand(item.href, e)}
                    aria-label={item.toggleAriaLabel || `Toggle ${item.label} submenu`}
                    aria-expanded={isExpanded}
                    aria-controls={submenuId}
                    className={cn(
                      'p-1 rounded-lg transition-transform duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]',
                      parentActive ? 'hover:bg-black/5' : 'hover:bg-white/10',
                      isExpanded ? 'rotate-180' : 'rotate-0'
                    )}
                  >
                    <ChevronDown
                      className={cn(
                        'w-4 h-4 transition-colors',
                        parentActive ? 'text-[#064e3b]' : 'text-white/75'
                      )}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Submenu */}
            {hasChildren && isExpanded && (
              <div
                id={submenuId}
                role="region"
                aria-label={item.submenuRegionLabel || `${item.label} submodules`}
                className="relative ml-5 pl-4 my-1 space-y-0.5 border-l border-white/25 animate-fadeIn"
              >
                {item.children?.map((sub) => {
                  const subActive = isSubActive(sub, item);
                  const SubIcon = sub.icon || Layers;
                  const subBadgeCount = sub.badgeKey ? counts[sub.badgeKey] : undefined;

                  return (
                    <div key={sub.id} className="relative">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute -left-[18.5px] top-1/2 -translate-y-1/2 w-1 h-1 rounded-full',
                          subActive ? 'bg-[#b6f23a]' : 'bg-white/75'
                        )}
                      />
                      <Link
                        href={sub.href}
                        onClick={() => onNavigate?.()}
                        aria-current={subActive ? 'page' : undefined}
                        className={cn(
                          'group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6f23a]',
                          subActive
                            ? 'bg-black/25 text-white font-semibold border border-white/15'
                            : 'text-white/85 hover:bg-white/10 hover:text-white font-medium border border-transparent'
                        )}
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          <SubIcon
                            className={cn(
                              'w-3.5 h-3.5 flex-shrink-0 transition-colors',
                              subActive ? 'text-[#b6f23a]' : 'text-white/70 group-hover:text-white'
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{sub.label}</span>
                        </div>

                        {typeof subBadgeCount === 'number' && subBadgeCount > 0 && (
                          <span
                            className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#b6f23a] text-emerald-950 text-[10px] font-extrabold font-mono flex-shrink-0 ml-1.5 shadow-sm"
                          >
                            {subBadgeCount}
                          </span>
                        )}
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
