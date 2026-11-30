import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import AdminLayout, { ADMIN_NAV } from '@/app/admin/layout';
import * as authContext from '@/lib/auth-context';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

describe('AdminLayout Component Role & View-Only Nav Access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Collection Schedules, Analytics & Insights, and User Management as permitted with "View Only" indicator for BARANGAY_STAFF', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'staff-1',
        email: 'staff.demo@sabtrack.local',
        full_name: 'Kagawad Staff',
        role: 'BARANGAY_STAFF',
        is_active: true,
      },
      permissions: ['reports:review', 'participation:review', 'analytics:read', 'users:read'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: (roles) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_STAFF');
      },
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    render(
      <AdminLayout>
        <div data-testid="admin-content">Staff Dashboard Content</div>
      </AdminLayout>
    );

    // Verify children render
    expect(screen.getByTestId('admin-content')).toBeInTheDocument();

    // Verify Collection Schedules exists in ADMIN_NAV with minRole: BARANGAY_STAFF
    const schedulesNav = ADMIN_NAV.find((item) => item.href === '/admin/schedules');
    expect(schedulesNav?.minRole).toBe('BARANGAY_STAFF');
    expect((schedulesNav as any)?.viewOnlyForStaff).toBe(true);

    // Verify Analytics exists in ADMIN_NAV with minRole: BARANGAY_STAFF
    const analyticsNav = ADMIN_NAV.find((item) => item.href === '/admin/analytics');
    expect(analyticsNav?.minRole).toBe('BARANGAY_STAFF');
    expect((analyticsNav as any)?.viewOnlyForStaff).toBe(true);

    // Verify User Management exists in ADMIN_NAV with minRole: BARANGAY_STAFF and viewOnlyForStaff: true
    const usersNav = ADMIN_NAV.find((item) => item.href === '/admin/users');
    expect(usersNav?.minRole).toBe('BARANGAY_STAFF');
    expect((usersNav as any)?.viewOnlyForStaff).toBe(true);

    // Verify User Management is visible on the staff side
    expect(screen.getAllByText('User Management').length).toBeGreaterThan(0);

    // Verify Awareness Hub exists in ADMIN_NAV with minRole: BARANGAY_STAFF, staffOnly: true, and full edit access (not viewOnlyForStaff)
    const awarenessNav = ADMIN_NAV.find((item) => item.href === '/admin/awareness');
    expect(awarenessNav).toBeDefined();
    expect(awarenessNav?.minRole).toBe('BARANGAY_STAFF');
    expect((awarenessNav as any)?.staffOnly).toBe(true);
    expect((awarenessNav as any)?.viewOnlyForStaff).toBeFalsy();

    // Verify Awareness Hub is visible for staff in navigation
    expect(screen.getAllByText('Awareness Hub').length).toBeGreaterThan(0);

    // Verify "View Only" badges are rendered for staff on Schedules, Analytics, and User Management
    const viewOnlyBadges = screen.getAllByText('View Only');
    expect(viewOnlyBadges.length).toBeGreaterThanOrEqual(3);
  });

  it('renders administrative modules without "View Only" badge for BARANGAY_ADMIN and excludes staff-only Awareness Hub', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
      },
      permissions: ['schedules:manage', 'analytics:read', 'users:manage', 'users:read'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: (roles) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_ADMIN');
      },
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    render(
      <AdminLayout>
        <div data-testid="admin-content">Admin Dashboard Content</div>
      </AdminLayout>
    );

    // For full admin, "View Only" badge should NOT appear
    expect(screen.queryByText('View Only')).not.toBeInTheDocument();

    // For full admin, Awareness Hub is excluded from navigation (staff-only feature)
    expect(screen.queryByText('Awareness Hub')).not.toBeInTheDocument();

    // For full admin, User Management is visible in navigation
    expect(screen.getAllByText('User Management').length).toBeGreaterThan(0);
  });

  it('renders the minimal modern DashboardFooter at the bottom of the content area', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
      },
      permissions: ['schedules:manage'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: () => true,
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    render(
      <AdminLayout>
        <div>Content</div>
      </AdminLayout>
    );

    expect(screen.getByTestId('dashboard-footer')).toBeInTheDocument();
    expect(screen.getByText('SABTRACK')).toBeInTheDocument();
    expect(screen.getByText('v3.0.0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Help & Support dialog/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Privacy Policy dialog/i })).toBeInTheDocument();
  });

  it('defines hierarchical subtopics strictly on modules that need them and allows toggling', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
      },
      permissions: ['reports:review', 'participation:review', 'analytics:read', 'users:manage'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: () => true,
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    // 1. Verify structure in ADMIN_NAV
    const reportsNav = ADMIN_NAV.find((i) => i.href === '/admin/reports');
    expect(reportsNav?.children).toBeDefined();
    expect(reportsNav?.children?.length).toBe(6);

    const partNav = ADMIN_NAV.find((i) => i.href === '/admin/participation');
    expect(partNav?.children).toBeDefined();
    expect(partNav?.children?.length).toBe(5);

    const awarenessNav = ADMIN_NAV.find((i) => i.href === '/admin/awareness');
    expect(awarenessNav?.children).toBeDefined();
    expect(awarenessNav?.children?.length).toBe(5);

    const analyticsNav = ADMIN_NAV.find((i) => i.href === '/admin/analytics');
    expect(analyticsNav?.children).toBeDefined();
    expect(analyticsNav?.children?.length).toBe(4);

    const usersNav = ADMIN_NAV.find((i) => i.href === '/admin/users');
    expect(usersNav?.children).toBeDefined();
    expect(usersNav?.children?.length).toBe(4);

    // Verify modules that stay flat
    const overviewNav = ADMIN_NAV.find((i) => i.href === '/admin');
    expect(overviewNav?.children).toBeUndefined();

    const schedulesNav = ADMIN_NAV.find((i) => i.href === '/admin/schedules');
    expect(schedulesNav?.children).toBeUndefined();

    const announcementsNav = ADMIN_NAV.find((i) => i.href === '/admin/announcements');
    expect(announcementsNav?.children).toBeUndefined();

    const { fireEvent } = await import('@testing-library/react');

    render(
      <AdminLayout>
        <div>Content</div>
      </AdminLayout>
    );

    // 2. Toggle Report Management subtopics via chevron
    const toggleButtons = screen.getAllByRole('button', { name: /Toggle Report Management subtopics/i });
    expect(toggleButtons.length).toBeGreaterThan(0);

    // Click to expand
    fireEvent.click(toggleButtons[0]);

    // Subtopic items should now be visible
    expect(screen.getAllByText('All Incidents').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Under Review').length).toBeGreaterThan(0);
    expect(screen.getAllByText('In Progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Resolved').length).toBeGreaterThan(0);
  });
});
