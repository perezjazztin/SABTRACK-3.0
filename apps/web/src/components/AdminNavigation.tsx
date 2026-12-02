'use client';

import React, { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  FileCheck2,
  CalendarDays,
  Award,
  BookOpen,
  BarChart3,
  Megaphone,
  Users,
  Clock,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  Layers,
  Sparkles,
  XCircle,
  Recycle,
  Video,
  Leaf,
  Globe,
  Activity,
  TrendingUp,
  Zap,
  FlaskConical,
  User,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { useOptionalNotifications } from '@/lib/notification-context';
import { SidebarNav, SidebarNavItem, SidebarSubNavItem } from '@/components/dashboard/SidebarNav';
import { PersonnelBasePath, getPersonnelBasePath } from '@/lib/portal-routes';

export interface AdminSubNavItem {
  id: string;
  label: string;
  href: string;
  icon?: React.ElementType;
  paramName?: string;
  paramValue?: string;
  badgeKey?: string;
}

export interface AdminNavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  minRole: 'BARANGAY_STAFF' | 'BARANGAY_ADMIN';
  viewOnlyForStaff?: boolean;
  staffOnly?: boolean;
  adminOnlyChildren?: boolean;
  badgeKey?: string;
  children?: AdminSubNavItem[];
}

// Hierarchical navigation hierarchy for Barangay Staff & Administrators
export const ADMIN_NAV: AdminNavItem[] = [
  {
    label: 'Overview',
    href: '/admin',
    icon: LayoutDashboard,
    minRole: 'BARANGAY_STAFF',
  },
  {
    label: 'Report Management',
    href: '/admin/reports',
    icon: FileCheck2,
    minRole: 'BARANGAY_STAFF',
    badgeKey: 'reports_total',
    children: [
      {
        id: 'reports-all',
        label: 'All Incidents',
        href: '/admin/reports',
        icon: Layers,
        paramName: 'status',
        paramValue: 'ALL',
        badgeKey: 'reports_total',
      },
      {
        id: 'reports-submitted',
        label: 'Submitted',
        href: '/admin/reports?status=SUBMITTED',
        icon: Clock,
        paramName: 'status',
        paramValue: 'SUBMITTED',
        badgeKey: 'reports_submitted',
      },
      {
        id: 'reports-under-review',
        label: 'Under Review',
        href: '/admin/reports?status=UNDER_REVIEW',
        icon: AlertCircle,
        paramName: 'status',
        paramValue: 'UNDER_REVIEW',
        badgeKey: 'reports_under_review',
      },
      {
        id: 'reports-in-progress',
        label: 'In Progress',
        href: '/admin/reports?status=IN_PROGRESS',
        icon: RefreshCw,
        paramName: 'status',
        paramValue: 'IN_PROGRESS',
        badgeKey: 'reports_in_progress',
      },
      {
        id: 'reports-resolved',
        label: 'Resolved',
        href: '/admin/reports?status=RESOLVED',
        icon: CheckCircle2,
        paramName: 'status',
        paramValue: 'RESOLVED',
        badgeKey: 'reports_resolved',
      },
      {
        id: 'reports-rejected',
        label: 'Rejected',
        href: '/admin/reports?status=REJECTED',
        icon: ShieldAlert,
        paramName: 'status',
        paramValue: 'REJECTED',
        badgeKey: 'reports_rejected',
      },
    ],
  },
  {
    label: 'Collection Schedules',
    href: '/admin/schedules',
    icon: CalendarDays,
    minRole: 'BARANGAY_STAFF',
    viewOnlyForStaff: true,
    badgeKey: 'schedules_total',
  },
  {
    label: 'Community Participation',
    href: '/admin/participation',
    icon: Award,
    minRole: 'BARANGAY_STAFF',
    badgeKey: 'participation_total',
    children: [
      {
        id: 'claims-pending',
        label: 'Pending Claims',
        href: '/admin/participation?status=PENDING',
        icon: Clock,
        paramName: 'status',
        paramValue: 'PENDING',
        badgeKey: 'claims_pending',
      },
      {
        id: 'claims-approved',
        label: 'Approved Claims',
        href: '/admin/participation?status=APPROVED',
        icon: CheckCircle2,
        paramName: 'status',
        paramValue: 'APPROVED',
        badgeKey: 'claims_approved',
      },
      {
        id: 'claims-rejected',
        label: 'Rejected Claims',
        href: '/admin/participation?status=REJECTED',
        icon: XCircle,
        paramName: 'status',
        paramValue: 'REJECTED',
        badgeKey: 'claims_rejected',
      },
      {
        id: 'claims-all',
        label: 'All Claims',
        href: '/admin/participation?status=ALL',
        icon: Layers,
        paramName: 'status',
        paramValue: 'ALL',
        badgeKey: 'claims_total',
      },
      {
        id: 'participation-initiatives',
        label: 'Clean-Up Campaigns',
        href: '/admin/participation?tab=initiatives',
        icon: Sparkles,
        paramName: 'tab',
        paramValue: 'initiatives',
        badgeKey: 'participation_initiatives',
      },
    ],
  },
  {
    label: 'Awareness Hub',
    href: '/admin/awareness',
    icon: BookOpen,
    minRole: 'BARANGAY_STAFF',
    staffOnly: true,
    badgeKey: 'awareness_total',
    children: [
      {
        id: 'awareness-all',
        label: 'All Resources',
        href: '/admin/awareness',
        icon: Layers,
        paramName: 'category',
        paramValue: 'ALL',
      },
      {
        id: 'awareness-segregation',
        label: 'Segregation & 3Rs',
        href: '/admin/awareness?category=SEGREGATION',
        icon: Recycle,
        paramName: 'category',
        paramValue: 'SEGREGATION',
      },
      {
        id: 'awareness-videos',
        label: 'Video Guides',
        href: '/admin/awareness?category=VIDEOS',
        icon: Video,
        paramName: 'category',
        paramValue: 'VIDEOS',
      },
      {
        id: 'awareness-composting',
        label: 'Composting & DIY',
        href: '/admin/awareness?category=COMPOSTING',
        icon: Leaf,
        paramName: 'category',
        paramValue: 'COMPOSTING',
      },
      {
        id: 'awareness-sustainable',
        label: 'RA 9003 & SDGs',
        href: '/admin/awareness?category=SUSTAINABLE_DEV',
        icon: Globe,
        paramName: 'category',
        paramValue: 'SUSTAINABLE_DEV',
      },
    ],
  },
  {
    label: 'Analytics & Insights',
    href: '/admin/analytics',
    icon: BarChart3,
    minRole: 'BARANGAY_STAFF',
    viewOnlyForStaff: true,
    badgeKey: 'analytics_total',
    children: [
      {
        id: 'analytics-all',
        label: 'Unified Overview',
        href: '/admin/analytics?tab=all',
        icon: Layers,
        paramName: 'tab',
        paramValue: 'all',
      },
      {
        id: 'analytics-descriptive',
        label: 'Descriptive (Historical)',
        href: '/admin/analytics?tab=descriptive',
        icon: Activity,
        paramName: 'tab',
        paramValue: 'descriptive',
      },
      {
        id: 'analytics-predictive',
        label: 'Predictive (Forecast)',
        href: '/admin/analytics?tab=predictive',
        icon: TrendingUp,
        paramName: 'tab',
        paramValue: 'predictive',
      },
      {
        id: 'analytics-validation',
        label: 'Model Validation',
        href: '/admin/analytics?tab=validation',
        icon: FlaskConical,
        paramName: 'tab',
        paramValue: 'validation',
      },
      {
        id: 'analytics-prescriptive',
        label: 'Prescriptive (Action Plan)',
        href: '/admin/analytics?tab=prescriptive',
        icon: Zap,
        paramName: 'tab',
        paramValue: 'prescriptive',
      },
    ],
  },
  {
    label: 'Announcements',
    href: '/admin/announcements',
    icon: Megaphone,
    minRole: 'BARANGAY_STAFF',
    badgeKey: 'announcements_total',
  },
  {
    label: 'User Management',
    href: '/admin/users',
    icon: Users,
    minRole: 'BARANGAY_ADMIN',
    adminOnlyChildren: true,
    badgeKey: 'users_total',
    children: [
      {
        id: 'users-all',
        label: 'All Accounts',
        href: '/admin/users',
        icon: Layers,
        paramName: 'role',
        paramValue: 'ALL',
        badgeKey: 'users_total',
      },
      {
        id: 'users-residents',
        label: 'Residents',
        href: '/admin/users?role=RESIDENT',
        icon: User,
        paramName: 'role',
        paramValue: 'RESIDENT',
        badgeKey: 'users_resident',
      },
      {
        id: 'users-staff',
        label: 'Barangay Staff',
        href: '/admin/users?role=BARANGAY_STAFF',
        icon: ShieldCheck,
        paramName: 'role',
        paramValue: 'BARANGAY_STAFF',
        badgeKey: 'users_staff',
      },
      {
        id: 'users-admins',
        label: 'Administrators',
        href: '/admin/users?role=BARANGAY_ADMIN',
        icon: ShieldAlert,
        paramName: 'role',
        paramValue: 'BARANGAY_ADMIN',
        badgeKey: 'users_admin',
      },
    ],
  },
];

export function getPersonnelNav(basePath: PersonnelBasePath = '/admin'): AdminNavItem[] {
  if (basePath === '/admin') return ADMIN_NAV;
  const rewriteHref = (href: string) =>
    href === '/admin' ? basePath : href.replace(/^\/admin(?=\/|\?|$)/, basePath);
  return ADMIN_NAV.map((item) => ({
    ...item,
    href: rewriteHref(item.href),
    children: item.children?.map((sub) => ({
      ...sub,
      href: rewriteHref(sub.href),
    })),
  }));
}

export const STAFF_NAV: AdminNavItem[] = getPersonnelNav('/staff');

interface AdminNavMenuProps {
  onNavigate?: () => void;
  className?: string;
  collapsed?: boolean;
  ariaLabel?: string;
  basePath?: PersonnelBasePath;
}

function AdminNavMenuContent({
  onNavigate,
  className,
  collapsed = false,
  ariaLabel = 'Administrative Portal Navigation',
  basePath,
}: AdminNavMenuProps) {
  const pathname = usePathname() || '';
  const searchParams = useSearchParams();

  const { user } = useAuth();
  const resolvedBasePath = basePath ?? getPersonnelBasePath(pathname, user?.role);
  const navItems = useMemo(() => getPersonnelNav(resolvedBasePath), [resolvedBasePath]);
  const { getModuleUnread, getSubUnread } = useOptionalNotifications();

  const counts = useMemo<Record<string, number>>(() => {
    const claimsPending = getSubUnread('participation', 'PENDING');
    const claimsApproved = getSubUnread('participation', 'APPROVED');
    const claimsRejected = getSubUnread('participation', 'REJECTED');

    return {
      reports_total: getModuleUnread('reports'),
      reports_submitted: getSubUnread('reports', 'SUBMITTED'),
      reports_under_review: getSubUnread('reports', 'UNDER_REVIEW'),
      reports_in_progress: getSubUnread('reports', 'IN_PROGRESS'),
      reports_resolved: getSubUnread('reports', 'RESOLVED'),
      reports_rejected: getSubUnread('reports', 'REJECTED'),
      schedules_total: getModuleUnread('schedules'),
      participation_total: getModuleUnread('participation'),
      claims_pending: claimsPending,
      claims_approved: claimsApproved,
      claims_rejected: claimsRejected,
      claims_total: claimsPending + claimsApproved + claimsRejected,
      participation_initiatives: getSubUnread('participation', 'initiatives'),
      awareness_total: getModuleUnread('awareness'),
      analytics_total: getModuleUnread('analytics'),
      announcements_total: getModuleUnread('announcements'),
      users_total: getModuleUnread('users'),
      users_resident: getSubUnread('users', 'RESIDENT'),
      users_staff: getSubUnread('users', 'BARANGAY_STAFF'),
      users_admin: getSubUnread('users', 'BARANGAY_ADMIN'),
    };
  }, [getModuleUnread, getSubUnread]);

  // Filter navigation items based on user role:
  // - Awareness Hub is staff-only (hidden for BARANGAY_ADMIN)
  // - User Management is strictly BARANGAY_ADMIN only
  const visibleNavItems: SidebarNavItem[] = navItems.filter((item) => {
    if (item.staffOnly && user?.role === 'BARANGAY_ADMIN') {
      return false;
    }
    if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') {
      return false;
    }
    return true;
  }).map((item) => {
    const showChildren = Boolean(
      item.children &&
        item.children.length > 0 &&
        (!item.adminOnlyChildren || user?.role === 'BARANGAY_ADMIN')
    );

    return {
      id: item.href.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'admin',
      label: item.label,
      href: item.href,
      icon: item.icon,
      badgeKey: item.badgeKey,
      viewOnly: user?.role === 'BARANGAY_STAFF' && Boolean(item.viewOnlyForStaff),
      isPermitted: user?.role === 'BARANGAY_ADMIN' || item.minRole !== 'BARANGAY_ADMIN',
      toggleAriaLabel: `Toggle ${item.label} subtopics`,
      submenuRegionLabel: `${item.label} subtopics`,
      children: showChildren ? item.children : undefined,
    };
  });

  const isParentActive = (item: SidebarNavItem) => {
    if (pathname === item.href) return true;
    if (item.href !== '/admin' && item.href !== '/staff' && pathname.startsWith(item.href + '/')) return true;
    return false;
  };

  const isSubActive = (sub: SidebarSubNavItem, parent: SidebarNavItem) => {
    if (pathname !== parent.href) return false;
    if (!sub.paramName) {
      return searchParams === null || searchParams.toString() === '';
    }
    const currentParam = searchParams?.get(sub.paramName);
    if (!currentParam && (sub.paramValue === 'ALL' || sub.paramValue === 'all')) {
      return true;
    }
    return currentParam?.toUpperCase() === sub.paramValue?.toUpperCase();
  };

  const activeParent = visibleNavItems.find(
    (item) => item.children && item.children.length > 0 && isParentActive(item)
  );

  return (
    <SidebarNav
      items={visibleNavItems}
      counts={counts}
      collapsed={collapsed}
      onNavigate={onNavigate}
      ariaLabel={ariaLabel}
      isParentActive={isParentActive}
      isSubActive={isSubActive}
      activeParentHref={activeParent?.href ?? null}
      className={className}
    />
  );
}

export function AdminNavMenu(props: AdminNavMenuProps) {
  const { user } = useAuth();
  const pathname = usePathname() || '';
  const resolvedBasePath = props.basePath ?? getPersonnelBasePath(pathname, user?.role);
  const fallbackItems = getPersonnelNav(resolvedBasePath).filter((item) => {
    if (item.staffOnly && user?.role === 'BARANGAY_ADMIN') return false;
    if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') return false;
    return true;
  });

  return (
    <Suspense
      fallback={
        <nav className={cn('space-y-1.5', props.className)} aria-label={props.ariaLabel || 'Administrative Portal Navigation'}>
          {fallbackItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center rounded-xl text-sm font-medium text-white/70',
                props.collapsed ? 'justify-center h-11 w-11 mx-auto' : 'space-x-3 px-3.5 py-2.5'
              )}
            >
              <item.icon className="w-[18px] h-[18px] flex-shrink-0" aria-hidden="true" />
              {!props.collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          ))}
        </nav>
      }
    >
      <AdminNavMenuContent {...props} />
    </Suspense>
  );
}
