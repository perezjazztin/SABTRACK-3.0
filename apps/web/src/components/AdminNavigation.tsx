'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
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
  Lock,
  ChevronDown,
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
  User,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { getAllReports, getAllClaims } from '@/lib/api-client';
import { useRealtimeSync } from '@/lib/use-realtime-sync';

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
  },
  {
    label: 'Community Participation',
    href: '/admin/participation',
    icon: Award,
    minRole: 'BARANGAY_STAFF',
    badgeKey: 'claims_pending',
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
      },
    ],
  },
  {
    label: 'Awareness Hub',
    href: '/admin/awareness',
    icon: BookOpen,
    minRole: 'BARANGAY_STAFF',
    staffOnly: true,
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
  },
  {
    label: 'User Management',
    href: '/admin/users',
    icon: Users,
    minRole: 'BARANGAY_STAFF',
    viewOnlyForStaff: true,
    adminOnlyChildren: true,
    children: [
      {
        id: 'users-all',
        label: 'All Accounts',
        href: '/admin/users',
        icon: Layers,
        paramName: 'role',
        paramValue: 'ALL',
      },
      {
        id: 'users-residents',
        label: 'Residents',
        href: '/admin/users?role=RESIDENT',
        icon: User,
        paramName: 'role',
        paramValue: 'RESIDENT',
      },
      {
        id: 'users-staff',
        label: 'Barangay Staff',
        href: '/admin/users?role=BARANGAY_STAFF',
        icon: ShieldCheck,
        paramName: 'role',
        paramValue: 'BARANGAY_STAFF',
      },
      {
        id: 'users-admins',
        label: 'Administrators',
        href: '/admin/users?role=BARANGAY_ADMIN',
        icon: ShieldAlert,
        paramName: 'role',
        paramValue: 'BARANGAY_ADMIN',
      },
    ],
  },
];

interface AdminNavMenuProps {
  onNavigate?: () => void;
  className?: string;
}

function AdminNavMenuContent({ onNavigate, className }: AdminNavMenuProps) {
  const pathname = usePathname();
  let searchParams: URLSearchParams | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    searchParams = useSearchParams();
  } catch {
    // Fallback for isolated test environments
  }

  const { user } = useAuth();
  const [expandedHref, setExpandedHref] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  // Fetch real-time count badges for queue triage
  const fetchCounts = useCallback(async () => {
    try {
      const [reportsData, claimsData] = await Promise.allSettled([
        getAllReports(),
        getAllClaims(),
      ]);

      const newCounts: Record<string, number> = {};

      if (reportsData.status === 'fulfilled' && reportsData.value?.items) {
        const items = reportsData.value.items;
        newCounts.reports_total = items.length;
        newCounts.reports_submitted = items.filter((r) => r.status === 'SUBMITTED').length;
        newCounts.reports_under_review = items.filter((r) => r.status === 'UNDER_REVIEW').length;
        newCounts.reports_in_progress = items.filter((r) => r.status === 'IN_PROGRESS').length;
        newCounts.reports_resolved = items.filter((r) => r.status === 'RESOLVED').length;
        newCounts.reports_rejected = items.filter((r) => r.status === 'REJECTED').length;
      }

      if (claimsData.status === 'fulfilled' && Array.isArray(claimsData.value)) {
        const claims = claimsData.value;
        newCounts.claims_total = claims.length;
        newCounts.claims_pending = claims.filter((c) => c.status === 'PENDING').length;
        newCounts.claims_approved = claims.filter((c) => c.status === 'APPROVED').length;
        newCounts.claims_rejected = claims.filter((c) => c.status === 'REJECTED').length;
      }

      setCounts(newCounts);
    } catch {
      // Non-critical badge telemetry
    }
  }, []);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  useRealtimeSync(fetchCounts, { entity: '*' });

  // Auto-expand parent module on active route
  useEffect(() => {
    if (!pathname) return;
    const matchedParent = ADMIN_NAV.find((item) => {
      if (item.staffOnly && user?.role === 'BARANGAY_ADMIN') return false;
      if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') return false;
      const hasItemChildren = Boolean(
        item.children &&
        item.children.length > 0 &&
        (!item.adminOnlyChildren || user?.role === 'BARANGAY_ADMIN')
      );
      if (!hasItemChildren) return false;
      return pathname === item.href || pathname.startsWith(item.href + '/');
    });

    if (matchedParent) {
      setExpandedHref(matchedParent.href);
    }
  }, [pathname, user?.role]);

  const toggleExpand = (href: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setExpandedHref((prev) => (prev === href ? null : href));
  };

  const isParentActive = (item: AdminNavItem) => {
    if (pathname === item.href) return true;
    if (item.href !== '/admin' && pathname.startsWith(item.href + '/')) return true;
    return false;
  };

  const isSubActive = (sub: AdminSubNavItem, parent: AdminNavItem) => {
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

  // Filter navigation items based on user role:
  // - Awareness Hub is staff-only (hidden for BARANGAY_ADMIN)
  // - User Management is view-only for staff, fully managed by admin
  const visibleNavItems = ADMIN_NAV.filter((item) => {
    if (item.staffOnly && user?.role === 'BARANGAY_ADMIN') {
      return false;
    }
    if (item.minRole === 'BARANGAY_ADMIN' && user?.role !== 'BARANGAY_ADMIN') {
      return false;
    }
    return true;
  });

  return (
    <nav className={cn('space-y-1', className)} aria-label="Administrative Portal Navigation">
      {visibleNavItems.map((item) => {
        const hasChildren = Boolean(
          item.children &&
          item.children.length > 0 &&
          (!item.adminOnlyChildren || user?.role === 'BARANGAY_ADMIN')
        );
        const isExpanded = expandedHref === item.href;
        const parentActive = isParentActive(item);
        const Icon = item.icon;

        const requiresAdmin = item.minRole === 'BARANGAY_ADMIN';
        const isPermitted = user?.role === 'BARANGAY_ADMIN' || !requiresAdmin;
        const isViewOnly = user?.role === 'BARANGAY_STAFF' && item.viewOnlyForStaff;
        const parentBadgeCount = item.badgeKey ? counts[item.badgeKey] : undefined;

        return (
          <div key={item.href} className="space-y-1">
            {/* Parent Navigation Item */}
            <div
              className={cn(
                'group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-150',
                parentActive
                  ? 'bg-civic-forest text-white font-bold shadow-neu-xs'
                  : isPermitted
                  ? 'text-slate-600 hover:text-civic-forest hover:bg-emerald-50/70'
                  : 'text-slate-400 opacity-60 cursor-not-allowed'
              )}
            >
              <Link
                href={item.href}
                onClick={() => {
                  if (hasChildren) {
                    setExpandedHref(item.href);
                  }
                  onNavigate?.();
                }}
                className="flex items-center space-x-3 flex-1 min-w-0"
              >
                <Icon
                  className={cn(
                    'w-4 h-4 flex-shrink-0 transition-colors',
                    parentActive ? 'text-white' : 'text-slate-400 group-hover:text-emerald-700'
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>

              {/* Status Indicators & Chevrons */}
              <div className="flex items-center space-x-2 flex-shrink-0 ml-2">
                {isViewOnly && !parentActive && (
                  <span className="inline-flex items-center text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded font-mono border border-slate-200">
                    View Only
                  </span>
                )}

                {!isPermitted && (
                  <span className="inline-flex items-center text-[10px] text-rose-500 bg-rose-50 px-1.5 py-0.5 rounded font-mono border border-rose-200/60">
                    <Lock className="w-2.5 h-2.5 mr-0.5" />
                    Admin
                  </span>
                )}

                {typeof parentBadgeCount === 'number' && parentBadgeCount > 0 && !parentActive && (
                  <span className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {parentBadgeCount}
                  </span>
                )}

                {hasChildren && (
                  <button
                    type="button"
                    onClick={(e) => toggleExpand(item.href, e)}
                    aria-label={`Toggle ${item.label} subtopics`}
                    aria-expanded={isExpanded}
                    className={cn(
                      'p-1 rounded-md hover:bg-black/10 transition-colors flex items-center justify-center',
                      parentActive ? 'text-white hover:bg-white/20' : 'text-slate-400 hover:text-slate-700'
                    )}
                  >
                    <ChevronDown
                      className={cn(
                        'w-3.5 h-3.5 transition-transform duration-200',
                        isExpanded ? 'rotate-180' : 'rotate-0'
                      )}
                    />
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Subtopics (Accordion Menu) */}
            {hasChildren && isExpanded && (
              <div
                className="ml-5 pl-2.5 border-l-2 border-emerald-300/60 space-y-0.5 py-1 animate-fadeIn"
                role="region"
                aria-label={`${item.label} subtopics`}
              >
                {item.children?.map((sub) => {
                  const subActive = isSubActive(sub, item);
                  const SubIcon = sub.icon || Layers;
                  const badgeCount = sub.badgeKey ? counts[sub.badgeKey] : undefined;

                  return (
                    <Link
                      key={sub.id}
                      href={sub.href}
                      onClick={() => onNavigate?.()}
                      className={cn(
                        'flex items-center justify-between px-3 py-1.5 rounded-lg text-xs transition-colors duration-150',
                        subActive
                          ? 'bg-emerald-100/90 text-emerald-950 font-bold border border-emerald-300 shadow-neu-xs'
                          : 'text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/70 font-medium'
                      )}
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <SubIcon
                          className={cn(
                            'w-3.5 h-3.5 flex-shrink-0 transition-colors',
                            subActive ? 'text-emerald-700' : 'text-slate-400 group-hover:text-emerald-600'
                          )}
                        />
                        <span className="truncate">{sub.label}</span>
                      </div>

                      {typeof badgeCount === 'number' && badgeCount > 0 && (
                        <span
                          className={cn(
                            'inline-flex items-center justify-center px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold flex-shrink-0 ml-1.5',
                            subActive
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-200 text-slate-700'
                          )}
                        >
                          {badgeCount}
                        </span>
                      )}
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

export function AdminNavMenu(props: AdminNavMenuProps) {
  return (
    <Suspense fallback={<div className="space-y-2 p-2 text-xs text-slate-400 animate-pulse">Loading navigation...</div>}>
      <AdminNavMenuContent {...props} />
    </Suspense>
  );
}
