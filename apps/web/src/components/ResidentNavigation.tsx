'use client';

import React, { Suspense, useMemo } from 'react';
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
import { useOptionalNotifications } from '@/lib/notification-context';
import { SidebarNav, SidebarNavItem, SidebarSubNavItem } from '@/components/dashboard/SidebarNav';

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
    badgeKey: 'schedules_total',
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
    badgeKey: 'points_total',
    children: [
      {
        id: 'points-leaderboard',
        label: 'Leaderboard',
        href: '/resident/points?tab=leaderboard',
        icon: Trophy,
        paramName: 'tab',
        paramValue: 'leaderboard',
        badgeKey: 'points_leaderboard',
      },
      {
        id: 'points-quests',
        label: 'Quests',
        href: '/resident/points?tab=tasks',
        icon: Target,
        paramName: 'tab',
        paramValue: 'tasks',
        badgeKey: 'points_tasks',
      },
      {
        id: 'points-rewards',
        label: 'Rewards',
        href: '/resident/points?tab=redeem',
        icon: Gift,
        paramName: 'tab',
        paramValue: 'redeem',
        badgeKey: 'points_redeem',
      },
      {
        id: 'points-history',
        label: 'My Claims & Vouchers',
        href: '/resident/points?tab=history',
        icon: Ticket,
        paramName: 'tab',
        paramValue: 'history',
        badgeKey: 'points_history',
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
    badgeKey: 'awareness_total',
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
  sub: SidebarSubNavItem,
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
 * Inner navigation component that reads searchParams and renders hierarchical menu
 */
function ResidentNavMenuInner({
  onNavigate,
  className = '',
  collapsed = false,
  ariaLabel = 'Resident Portal Navigation',
}: {
  onNavigate?: () => void;
  className?: string;
  collapsed?: boolean;
  ariaLabel?: string;
}) {
  const pathname = usePathname() || '';
  let searchParams: URLSearchParams | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    searchParams = useSearchParams();
  } catch {
    searchParams = null;
  }

  const { getModuleUnread, getSubUnread } = useOptionalNotifications();

  const counts = useMemo<NavCounts>(
    () => ({
      schedules_total: getModuleUnread('schedules'),
      reports_total: getModuleUnread('reports'),
      reports_submitted: getSubUnread('reports', 'SUBMITTED'),
      reports_under_review: getSubUnread('reports', 'UNDER_REVIEW'),
      reports_in_progress: getSubUnread('reports', 'IN_PROGRESS'),
      reports_resolved: getSubUnread('reports', 'RESOLVED'),
      reports_rejected: getSubUnread('reports', 'REJECTED'),
      points_total: getModuleUnread('points'),
      points_leaderboard: getSubUnread('points', 'leaderboard'),
      points_tasks: getSubUnread('points', 'tasks'),
      points_redeem: getSubUnread('points', 'redeem'),
      points_history: getSubUnread('points', 'history'),
      announcements_total: getModuleUnread('announcements'),
      announcements_cleanup: getSubUnread('announcements', 'CLEANUP_DRIVE'),
      announcements_holiday: getSubUnread('announcements', 'HOLIDAY_SCHEDULE'),
      announcements_emergency: getSubUnread('announcements', 'EMERGENCY'),
      announcements_policy: getSubUnread('announcements', 'POLICY_UPDATE'),
      announcements_general: getSubUnread('announcements', 'GENERAL'),
      awareness_total: getModuleUnread('awareness'),
    }),
    [getModuleUnread, getSubUnread]
  );

  const navItems: SidebarNavItem[] = RESIDENT_NAV.map((item) => ({
    id: item.id,
    label: item.label,
    href: item.href,
    icon: item.icon,
    badgeKey: item.badgeKey,
    toggleAriaLabel: `Toggle ${item.label} submenu`,
    submenuRegionLabel: `${item.label} submodules`,
    children: item.children,
  }));

  const isParentActive = (item: SidebarNavItem) =>
    pathname === item.href || (item.href !== '/resident' && pathname.startsWith(item.href));

  const activeParent = navItems.find(
    (item) => item.children && item.children.length > 0 && isParentActive(item)
  );

  return (
    <SidebarNav
      items={navItems}
      counts={counts}
      collapsed={collapsed}
      onNavigate={onNavigate}
      ariaLabel={ariaLabel}
      isParentActive={isParentActive}
      isSubActive={(sub) => isSubItemActive(sub, pathname, searchParams)}
      activeParentHref={activeParent?.href ?? null}
      className={className}
    />
  );
}

/**
 * Exported ResidentNavMenu wrapped in Suspense boundary for Next.js App Router pre-rendering
 */
export function ResidentNavMenu({
  onNavigate,
  className = '',
  collapsed = false,
  ariaLabel = 'Resident Portal Navigation',
}: {
  onNavigate?: () => void;
  className?: string;
  collapsed?: boolean;
  ariaLabel?: string;
}) {
  return (
    <Suspense
      fallback={
        <nav className={cn('space-y-1.5', className)} aria-label={ariaLabel}>
          {RESIDENT_NAV.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={cn(
                'flex items-center rounded-xl text-sm font-medium text-white/60',
                collapsed ? 'justify-center h-11 w-11 mx-auto' : 'space-x-3 px-3.5 py-2.5'
              )}
            >
              <item.icon className="w-[18px] h-[18px] flex-shrink-0" aria-hidden="true" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          ))}
        </nav>
      }
    >
      <ResidentNavMenuInner
        onNavigate={onNavigate}
        className={className}
        collapsed={collapsed}
        ariaLabel={ariaLabel}
      />
    </Suspense>
  );
}
