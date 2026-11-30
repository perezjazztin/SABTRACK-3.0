'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Calendar,
  FileText,
  Award,
  Bell,
  User,
  LayoutDashboard,
  BookOpen,
  PhoneCall,
  ChevronDown,
  Clock,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  Layers,
  Trophy,
  Target,
  Gift,
  Ticket,
  Sparkles,
  AlertTriangle,
  Globe,
  Video,
  Recycle,
  Leaf,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getMyReports, getAnnouncements } from '@/lib/api-client';
import { useRealtimeSync } from '@/lib/use-realtime-sync';

export interface ResidentSubNavItem {
  id: string;
  label: string;
  href: string;
  icon?: React.ElementType;
  badgeKey?: string;
  paramName?: string;
  paramValue?: string;
}

export interface ResidentNavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ElementType;
  badgeKey?: string;
  children?: ResidentSubNavItem[];
}

// Full resident portal navigation hierarchy
export const RESIDENT_NAV: ResidentNavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    href: '/resident',
    icon: LayoutDashboard,
  },
  {
    id: 'schedules',
    label: 'Collection Schedules',
    href: '/resident/schedules',
    icon: Calendar,
  },
  {
    id: 'reports',
    label: 'My Reports',
    href: '/resident/reports',
    icon: FileText,
    badgeKey: 'reports_total',
    children: [
      {
        id: 'reports-all',
        label: 'All Reports',
        href: '/resident/reports',
        icon: Layers,
        paramName: 'status',
        paramValue: 'ALL',
        badgeKey: 'reports_total',
      },
      {
        id: 'reports-submitted',
        label: 'Submitted',
        href: '/resident/reports?status=SUBMITTED',
        icon: Clock,
        paramName: 'status',
        paramValue: 'SUBMITTED',
        badgeKey: 'reports_submitted',
      },
      {
        id: 'reports-under-review',
        label: 'Under Review',
        href: '/resident/reports?status=UNDER_REVIEW',
        icon: AlertCircle,
        paramName: 'status',
        paramValue: 'UNDER_REVIEW',
        badgeKey: 'reports_under_review',
      },
      {
        id: 'reports-in-progress',
        label: 'In Progress',
        href: '/resident/reports?status=IN_PROGRESS',
        icon: RefreshCw,
        paramName: 'status',
        paramValue: 'IN_PROGRESS',
        badgeKey: 'reports_in_progress',
      },
      {
        id: 'reports-resolved',
        label: 'Resolved',
        href: '/resident/reports?status=RESOLVED',
        icon: CheckCircle2,
        paramName: 'status',
        paramValue: 'RESOLVED',
        badgeKey: 'reports_resolved',
      },
      {
        id: 'reports-rejected',
        label: 'Rejected',
        href: '/resident/reports?status=REJECTED',
        icon: ShieldAlert,
        paramName: 'status',
        paramValue: 'REJECTED',
        badgeKey: 'reports_rejected',
      },
    ],
  },
  {
    id: 'points',
    label: 'SAB-Points',
    href: '/resident/points',
    icon: Award,
    children: [
      {
        id: 'points-leaderboard',
        label: 'Leaderboard',
        href: '/resident/points?tab=leaderboard',
        icon: Trophy,
        paramName: 'tab',
        paramValue: 'leaderboard',
      },
      {
        id: 'points-quests',
        label: 'Quests',
        href: '/resident/points?tab=tasks',
        icon: Target,
        paramName: 'tab',
        paramValue: 'tasks',
      },
      {
        id: 'points-rewards',
        label: 'Rewards',
        href: '/resident/points?tab=redeem',
        icon: Gift,
        paramName: 'tab',
        paramValue: 'redeem',
      },
      {
        id: 'points-history',
        label: 'My Claims & Vouchers',
        href: '/resident/points?tab=history',
        icon: Ticket,
        paramName: 'tab',
        paramValue: 'history',
      },
    ],
  },
  {
    id: 'announcements',
    label: 'Announcements',
    href: '/resident/announcements',
    icon: Bell,
    badgeKey: 'announcements_total',
    children: [
      {
        id: 'announcements-all',
        label: 'All Notices',
        href: '/resident/announcements',
        icon: Bell,
        paramName: 'category',
        paramValue: 'ALL',
        badgeKey: 'announcements_total',
      },
      {
        id: 'announcements-cleanup',
        label: 'Clean-up Drives',
        href: '/resident/announcements?category=CLEANUP_DRIVE',
        icon: Sparkles,
        paramName: 'category',
        paramValue: 'CLEANUP_DRIVE',
        badgeKey: 'announcements_cleanup',
      },
      {
        id: 'announcements-holiday',
        label: 'Holiday Shifts',
        href: '/resident/announcements?category=HOLIDAY_SCHEDULE',
        icon: Calendar,
        paramName: 'category',
        paramValue: 'HOLIDAY_SCHEDULE',
        badgeKey: 'announcements_holiday',
      },
      {
        id: 'announcements-emergency',
        label: 'Emergency',
        href: '/resident/announcements?category=EMERGENCY',
        icon: AlertTriangle,
        paramName: 'category',
        paramValue: 'EMERGENCY',
        badgeKey: 'announcements_emergency',
      },
      {
        id: 'announcements-policy',
        label: 'RA 9003 Policies',
        href: '/resident/announcements?category=POLICY_UPDATE',
        icon: ShieldAlert,
        paramName: 'category',
        paramValue: 'POLICY_UPDATE',
        badgeKey: 'announcements_policy',
      },
      {
        id: 'announcements-general',
        label: 'General',
        href: '/resident/announcements?category=GENERAL',
        icon: FileText,
        paramName: 'category',
        paramValue: 'GENERAL',
        badgeKey: 'announcements_general',
      },
    ],
  },
  {
    id: 'awareness',
    label: 'Awareness Hub',
    href: '/resident/awareness',
    icon: BookOpen,
    children: [
      {
        id: 'awareness-all',
        label: 'All Topics',
        href: '/resident/awareness',
        icon: Globe,
        paramName: 'topic',
        paramValue: 'ALL',
      },
      {
        id: 'awareness-videos',
        label: 'Watch & Learn',
        href: '/resident/awareness?topic=VIDEOS',
        icon: Video,
        paramName: 'topic',
        paramValue: 'VIDEOS',
      },
      {
        id: 'awareness-segregation',
        label: 'Waste Segregation',
        href: '/resident/awareness?topic=SEGREGATION',
        icon: Recycle,
        paramName: 'topic',
        paramValue: 'SEGREGATION',
      },
      {
        id: 'awareness-sdgs',
        label: 'SDGs & RA 9003',
        href: '/resident/awareness?topic=SUSTAINABLE_DEV',
        icon: Sparkles,
        paramName: 'topic',
        paramValue: 'SUSTAINABLE_DEV',
      },
      {
        id: 'awareness-composting',
        label: 'Home Composting',
        href: '/resident/awareness?topic=COMPOSTING',
        icon: Leaf,
        paramName: 'topic',
        paramValue: 'COMPOSTING',
      },
    ],
  },
  {
    id: 'profile',
    label: 'Profile',
    href: '/resident/profile',
    icon: User,
  },
];

interface NavCounts {
  [key: string]: number;
}

/**
 * Helper to determine whether a given submodule is active based on pathname and searchParams
 */
function isSubItemActive(
  sub: ResidentSubNavItem,
  pathname: string,
  searchParams: URLSearchParams | null
): boolean {
  const [targetPath, targetQuery] = sub.href.split('?');
  if (pathname !== targetPath) return false;

  if (!targetQuery) {
    if (sub.paramName) {
      const currentVal = searchParams?.get(sub.paramName);
      return !currentVal || currentVal === 'ALL';
    }
    return !searchParams || Array.from(searchParams.keys()).length === 0;
  }

  const targetParams = new URLSearchParams(targetQuery);
  for (const [key, val] of targetParams.entries()) {
    const currentVal = searchParams?.get(key);
    if (val === 'ALL') {
      if (currentVal && currentVal !== 'ALL') return false;
    } else {
      // Alias matching (e.g. tasks/quests, history/vouchers, redeem/rewards)
      if (key === 'tab') {
        if (val === 'tasks' && (currentVal === 'tasks' || currentVal === 'quests')) return true;
        if (val === 'redeem' && (currentVal === 'redeem' || currentVal === 'rewards')) return true;
        if (val === 'history' && (currentVal === 'history' || currentVal === 'vouchers')) return true;
        if (val === 'leaderboard' && (!currentVal || currentVal === 'leaderboard')) return true;
      }
      if (currentVal !== val) return false;
    }
  }
  return true;
}

/**
 * Concentric decorative rings SVG matching SABTRACK visual identity
 */
export function DecorativeRings({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className={cn('pointer-events-none absolute stroke-white/10 fill-none', className)}
    >
      <circle cx="50" cy="50" r="45" strokeWidth="1.2" />
      <circle cx="50" cy="50" r="32" strokeWidth="1.2" />
      <circle cx="50" cy="50" r="19" strokeWidth="1.2" />
    </svg>
  );
}

/**
 * Barangay Desk hotline card with dark emerald gradient, ambient glow, concentric rings, and lime accents
 */
export function BarangayDeskCard({ className = '' }: { className?: string }) {
  return (
    <div className={cn('pt-4 border-t border-slate-200/60 mt-4 space-y-3', className)}>
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#064e3b] via-[#065f46] to-[#043327] p-4 text-white shadow-neu-sm border border-emerald-500/25">
        {/* Concentric rings decoration */}
        <DecorativeRings className="-right-6 -top-6 h-28 w-28" />

        {/* Ambient glow accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full bg-[#b6f23a]/15 blur-2xl"
        />

        <div className="relative z-10 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-7 h-7 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 flex items-center justify-center text-[#b6f23a] shadow-sm">
                <PhoneCall className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] font-bold text-white uppercase tracking-wider">
                Barangay Desk
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#b6f23a] bg-white/10 px-2 py-0.5 rounded-full border border-[#b6f23a]/30">
              <span className="w-1.5 h-1.5 rounded-full bg-[#b6f23a] animate-pulse" />
              Assistance
            </span>
          </div>

          <div className="pt-1">
            <div className="text-xs font-black tracking-wide text-white">
              Hotline: (043) 756-1234
            </div>
            <p className="text-[10px] text-emerald-100/75 leading-tight mt-1 font-medium">
              Brgy. Sabang Solid Waste Management Office &bull; Lipa City
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Inner navigation component that reads searchParams and renders hierarchical menu
 */
function ResidentNavMenuInner({
  onNavigate,
  className = '',
  ariaLabel = 'Resident Portal Navigation',
}: {
  onNavigate?: () => void;
  className?: string;
  ariaLabel?: string;
}) {
  const pathname = usePathname();
  let searchParams: URLSearchParams | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    searchParams = useSearchParams();
  } catch {
    searchParams = null;
  }

  // Accordion state: map of parent ID -> expanded boolean
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  // Dynamic count badges for reports and announcements
  const [counts, setCounts] = useState<NavCounts>({});

  // Auto-expand active parent menu on route change (accordion behavior)
  useEffect(() => {
    const matchingParent = RESIDENT_NAV.find((item) => {
      if (pathname === item.href) return true;
      if (item.href !== '/resident' && pathname.startsWith(item.href)) return true;
      return false;
    });

    if (matchingParent && matchingParent.children?.length) {
      setExpandedParents({ [matchingParent.id]: true });
    }
  }, [pathname]);

  // Fetch dynamic badge counts (real-time sync)
  const fetchCounts = useCallback(async () => {
    try {
      const [reportsData, announcementsData] = await Promise.allSettled([
        getMyReports(),
        getAnnouncements(),
      ]);

      const newCounts: NavCounts = {};

      if (reportsData.status === 'fulfilled' && reportsData.value?.items) {
        const reps = reportsData.value.items;
        newCounts.reports_total = reps.length;
        newCounts.reports_submitted = reps.filter((r) => r.status === 'SUBMITTED').length;
        newCounts.reports_under_review = reps.filter((r) => r.status === 'UNDER_REVIEW').length;
        newCounts.reports_in_progress = reps.filter((r) => r.status === 'IN_PROGRESS').length;
        newCounts.reports_resolved = reps.filter((r) => r.status === 'RESOLVED').length;
        newCounts.reports_rejected = reps.filter((r) => r.status === 'REJECTED').length;
      }

      if (announcementsData.status === 'fulfilled' && announcementsData.value?.items) {
        const anns = announcementsData.value.items;
        newCounts.announcements_total = anns.length;
        newCounts.announcements_cleanup = anns.filter((a) => a.category === 'CLEANUP_DRIVE').length;
        newCounts.announcements_holiday = anns.filter((a) => a.category === 'HOLIDAY_SCHEDULE').length;
        newCounts.announcements_emergency = anns.filter((a) => a.category === 'EMERGENCY').length;
        newCounts.announcements_policy = anns.filter((a) => a.category === 'POLICY_UPDATE').length;
        newCounts.announcements_general = anns.filter((a) => a.category === 'GENERAL').length;
      }

      setCounts(newCounts);
    } catch {
      // Graceful fallback if offline
    }
  }, []);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  useRealtimeSync(fetchCounts, { entity: '*' });

  const toggleParent = (parentId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setExpandedParents((prev) => {
      const willOpen = !prev[parentId];
      if (willOpen) {
        // Accordion behavior: close other parent menus
        return { [parentId]: true };
      }
      return { ...prev, [parentId]: false };
    });
  };

  return (
    <nav className={cn('space-y-1.5', className)} aria-label={ariaLabel}>
      {RESIDENT_NAV.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isParentActive =
          pathname === item.href ||
          (item.href !== '/resident' && pathname.startsWith(item.href));
        const isExpanded = Boolean(expandedParents[item.id]);
        const Icon = item.icon;

        // Parent badge count
        const parentBadgeCount = item.badgeKey ? counts[item.badgeKey] : 0;

        // Check if any child of this parent is active
        const hasActiveChild =
          hasChildren &&
          item.children?.some((sub) => isSubItemActive(sub, pathname, searchParams));

        return (
          <div key={item.id} className="space-y-1">
            {/* Parent Item Row */}
            <div
              className={cn(
                'group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all duration-150',
                isParentActive && !hasActiveChild
                  ? 'bg-civic-forest text-white font-bold shadow-neu-xs'
                  : isParentActive && hasActiveChild
                  ? 'bg-emerald-50/80 text-civic-forest font-bold border border-emerald-200/70 shadow-neu-xs'
                  : 'text-slate-600 hover:text-civic-forest hover:bg-emerald-50/60 font-medium'
              )}
            >
              <Link
                href={item.href}
                onClick={onNavigate}
                className="flex items-center space-x-3 flex-1 min-w-0"
              >
                <Icon
                  className={cn(
                    'w-4 h-4 flex-shrink-0 transition-colors',
                    isParentActive && !hasActiveChild
                      ? 'text-white'
                      : isParentActive && hasActiveChild
                      ? 'text-civic-forest'
                      : 'text-slate-500 group-hover:text-emerald-700'
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>

              <div className="flex items-center space-x-1.5 flex-shrink-0">
                {/* Dynamic Count Badge on Parent (when > 0) */}
                {parentBadgeCount > 0 && (
                  <span
                    className={cn(
                      'text-[10px] font-bold px-2 py-0.5 rounded-full font-mono transition-colors',
                      isParentActive && !hasActiveChild
                        ? 'bg-emerald-800 text-white'
                        : 'bg-emerald-100 text-civic-forest border border-emerald-200/60'
                    )}
                  >
                    {parentBadgeCount}
                  </span>
                )}

                {/* Collapsible Chevron Toggle Indicator */}
                {hasChildren && (
                  <button
                    type="button"
                    onClick={(e) => toggleParent(item.id, e)}
                    aria-label={`Toggle ${item.label} submenu`}
                    aria-expanded={isExpanded}
                    aria-controls={`submenu-${item.id}`}
                    className={cn(
                      'p-1 rounded-lg transition-transform duration-200 hover:bg-black/5 active:scale-95',
                      isExpanded ? 'rotate-180' : 'rotate-0'
                    )}
                  >
                    <ChevronDown
                      className={cn(
                        'w-3.5 h-3.5 transition-colors',
                        isParentActive && !hasActiveChild
                          ? 'text-white/80'
                          : 'text-slate-400 group-hover:text-civic-forest'
                      )}
                    />
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Submenu with subtle vertical connector line */}
            {hasChildren && isExpanded && (
              <div
                id={`submenu-${item.id}`}
                role="region"
                aria-label={`${item.label} submodules`}
                className="relative ml-4 pl-3.5 my-1 space-y-0.5 border-l-2 border-emerald-200/70 animate-fadeIn"
              >
                {item.children?.map((sub) => {
                  const isSubActive = isSubItemActive(sub, pathname, searchParams);
                  const SubIcon = sub.icon;
                  const subBadgeCount = sub.badgeKey ? counts[sub.badgeKey] : 0;

                  return (
                    <Link
                      key={sub.id}
                      href={sub.href}
                      onClick={onNavigate}
                      className={cn(
                        'group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all duration-150',
                        isSubActive
                          ? 'bg-civic-forest text-white font-bold shadow-neu-xs'
                          : 'text-slate-600 hover:text-civic-forest hover:bg-emerald-50/70 font-medium'
                      )}
                    >
                      <div className="flex items-center space-x-2 min-w-0">
                        {SubIcon && (
                          <SubIcon
                            className={cn(
                              'w-3.5 h-3.5 flex-shrink-0 transition-colors',
                              isSubActive
                                ? 'text-[#b6f23a]'
                                : 'text-slate-400 group-hover:text-civic-forest'
                            )}
                          />
                        )}
                        <span className="truncate">{sub.label}</span>
                      </div>

                      <div className="flex items-center space-x-1.5 flex-shrink-0">
                        {/* Submodule count badge if count > 0 */}
                        {subBadgeCount > 0 && (
                          <span
                            className={cn(
                              'text-[10px] font-bold px-1.5 py-0.2 rounded-full font-mono',
                              isSubActive
                                ? 'bg-emerald-800 text-white'
                                : 'bg-slate-100 text-slate-700'
                            )}
                          >
                            {subBadgeCount}
                          </span>
                        )}

                        {/* Active indicator dot */}
                        {isSubActive && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-[#b6f23a] shadow-sm flex-shrink-0"
                          />
                        )}
                      </div>
                    </Link>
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

/**
 * Exported ResidentNavMenu wrapped in Suspense boundary for Next.js App Router pre-rendering
 */
export function ResidentNavMenu({
  onNavigate,
  className = '',
  ariaLabel = 'Resident Portal Navigation',
}: {
  onNavigate?: () => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <Suspense
      fallback={
        <nav className={cn('space-y-1.5', className)} aria-label={ariaLabel}>
          {RESIDENT_NAV.map((item) => (
            <div
              key={item.id}
              className="flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-400 bg-slate-50/50"
            >
              <item.icon className="w-4 h-4 flex-shrink-0" />
              <span>{item.label}</span>
            </div>
          ))}
        </nav>
      }
    >
      <ResidentNavMenuInner onNavigate={onNavigate} className={className} ariaLabel={ariaLabel} />
    </Suspense>
  );
}
