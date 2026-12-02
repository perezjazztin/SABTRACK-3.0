import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import AdminLayout, { ADMIN_NAV } from '@/app/admin/layout';
import StaffLayout, { STAFF_NAV } from '@/app/staff/layout';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';

const mockPush = vi.fn();
let mockPathname = '/admin';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

describe('AdminLayout Component Role & View-Only Nav Access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockPathname = '/admin';
    vi.spyOn(apiClient, 'getNotificationSummary').mockResolvedValue({
      total_unread: 0,
      module_counts: {},
      sub_counts: {},
      unread_entities: {},
    });
  });

  it('renders StaffLayout for BARANGAY_STAFF with /staff nav, View Only indicators, and hides User Management', () => {
    mockPathname = '/staff';
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        email: 'staff.demo@sabtrack.local',
        full_name: 'Kagawad Staff',
        role: 'BARANGAY_STAFF',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['reports:review', 'participation:review', 'analytics:read'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasRole: (roles) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_STAFF');
      },
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    render(
      <StaffLayout>
        <div data-testid="staff-content">Staff Dashboard Content</div>
      </StaffLayout>
    );

    expect(screen.getByTestId('staff-content')).toBeInTheDocument();

    const schedulesNav = STAFF_NAV.find((item) => item.href === '/staff/schedules');
    expect(schedulesNav?.minRole).toBe('BARANGAY_STAFF');
    expect(schedulesNav?.viewOnlyForStaff).toBe(true);

    const analyticsNav = STAFF_NAV.find((item) => item.href === '/staff/analytics');
    expect(analyticsNav?.minRole).toBe('BARANGAY_STAFF');
    expect(analyticsNav?.viewOnlyForStaff).toBe(true);

    const usersNav = ADMIN_NAV.find((item) => item.href === '/admin/users');
    expect(usersNav?.minRole).toBe('BARANGAY_ADMIN');
    expect(screen.queryByText('User Management')).not.toBeInTheDocument();

    const awarenessNav = STAFF_NAV.find((item) => item.href === '/staff/awareness');
    expect(awarenessNav).toBeDefined();
    expect(awarenessNav?.minRole).toBe('BARANGAY_STAFF');
    expect(awarenessNav?.staffOnly).toBe(true);
    expect(awarenessNav?.viewOnlyForStaff).toBeFalsy();

    expect(screen.getAllByText('Awareness Hub').length).toBeGreaterThan(0);

    const viewOnlyBadges = screen.getAllByText('View Only');
    expect(viewOnlyBadges.length).toBeGreaterThanOrEqual(2);

    // Unified user account section shows Staff account and role
    expect(screen.getByText('Kagawad Staff')).toBeInTheDocument();
    expect(screen.getByText('Barangay Staff')).toBeInTheDocument();
    expect(screen.queryByText('Staff console')).not.toBeInTheDocument();
  });

  it('blocks BARANGAY_STAFF from opening AdminLayout and blocks BARANGAY_ADMIN from StaffLayout', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        email: 'staff.demo@sabtrack.local',
        full_name: 'Kagawad Staff',
        role: 'BARANGAY_STAFF',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['reports:review', 'participation:review', 'analytics:read'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasRole: (roles) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_STAFF');
      },
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    const { unmount } = render(
      <AdminLayout>
        <div>Secret Admin Content</div>
      </AdminLayout>
    );
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    expect(screen.queryByText('Secret Admin Content')).not.toBeInTheDocument();
    unmount();

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['schedules:manage', 'analytics:read', 'users:manage', 'users:read'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasRole: (roles) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_ADMIN');
      },
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    render(
      <StaffLayout>
        <div>Staff Only Content</div>
      </StaffLayout>
    );
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    expect(screen.queryByText('Staff Only Content')).not.toBeInTheDocument();
  });

  it('renders administrative modules without "View Only" badge for BARANGAY_ADMIN and excludes staff-only Awareness Hub', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['schedules:manage', 'analytics:read', 'users:manage', 'users:read'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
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

    expect(screen.queryByText('View Only')).not.toBeInTheDocument();
    expect(screen.queryByText('Awareness Hub')).not.toBeInTheDocument();
    expect(screen.getAllByText('User Management').length).toBeGreaterThan(0);

    // Unified branding and admin account section
    expect(screen.getByText(/Barangay Sabang · Lipa City/i)).toBeInTheDocument();
    expect(screen.getByText('Barangay Captain Admin')).toBeInTheDocument();
    expect(screen.getByText('Barangay Administrator')).toBeInTheDocument();
  });

  it('supports collapsing and expanding the sidebar and signing out from the account section', async () => {
    const mockLogout = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['schedules:manage', 'analytics:read', 'users:manage'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: mockLogout,
      hasRole: () => true,
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    render(
      <AdminLayout>
        <div>Content</div>
      </AdminLayout>
    );

    const sidebar = screen.getByTestId('dashboard-sidebar');
    fireEvent.click(screen.getByRole('button', { name: /Collapse sidebar/i }));
    expect(sidebar).toHaveAttribute('data-collapsed', 'true');

    // Collapsed submenu flyout works for Report Management
    fireEvent.click(screen.getByRole('button', { name: 'Report Management' }));
    expect(screen.getByRole('menu', { name: 'Report Management' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /All Incidents/i })).toBeInTheDocument();

    // Sign out works in collapsed mode too
    fireEvent.click(screen.getByRole('button', { name: /Sign out of SABTRACK/i }));
    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/');
    });
  });

  it('does not render DashboardFooter at the bottom of the administrative content area', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['schedules:manage'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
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

    expect(screen.queryByTestId('dashboard-footer')).not.toBeInTheDocument();
  });

  it('defines hierarchical subtopics strictly on modules that need them and allows toggling', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['reports:review', 'participation:review', 'analytics:read', 'users:manage'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasRole: () => true,
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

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
    expect(analyticsNav?.children?.length).toBe(5);

    const usersNav = ADMIN_NAV.find((i) => i.href === '/admin/users');
    expect(usersNav?.children).toBeDefined();
    expect(usersNav?.children?.length).toBe(4);

    const overviewNav = ADMIN_NAV.find((i) => i.href === '/admin');
    expect(overviewNav?.children).toBeUndefined();

    const schedulesNav = ADMIN_NAV.find((i) => i.href === '/admin/schedules');
    expect(schedulesNav?.children).toBeUndefined();

    const announcementsNav = ADMIN_NAV.find((i) => i.href === '/admin/announcements');
    expect(announcementsNav?.children).toBeUndefined();

    render(
      <AdminLayout>
        <div>Content</div>
      </AdminLayout>
    );

    const toggleButtons = screen.getAllByRole('button', { name: /Toggle Report Management subtopics/i });
    expect(toggleButtons.length).toBeGreaterThan(0);

    fireEvent.click(toggleButtons[0]);

    expect(screen.getAllByText('All Incidents').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Under Review').length).toBeGreaterThan(0);
    expect(screen.getAllByText('In Progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Resolved').length).toBeGreaterThan(0);
  });

  it('synchronizes parent and submenu unread notification badges without double-counting and hides zero counts', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'admin.demo@sabtrack.local',
        full_name: 'Barangay Captain Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['reports:review', 'participation:review', 'analytics:read', 'users:manage'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasRole: () => true,
      hasPermission: () => true,
      refreshSession: vi.fn(),
    });

    vi.spyOn(apiClient, 'getNotificationSummary').mockResolvedValue({
      total_unread: 7,
      module_counts: {
        reports: 4,
        participation: 3,
      },
      sub_counts: {
        'reports:SUBMITTED': 4,
        'participation:PENDING': 2,
        'participation:initiatives': 1,
      },
      unread_entities: {
        report: ['1', '2', '3', '4'],
        claim: ['10', '11'],
        initiative: ['20'],
      },
    });

    mockPathname = '/admin/participation';
    render(
      <AdminLayout>
        <div>Participation Queue</div>
      </AdminLayout>
    );

    await waitFor(() => {
      expect(screen.getAllByText('4').length).toBeGreaterThan(0);
      expect(screen.getAllByText('3').length).toBeGreaterThan(0);
    });

    // Submenu shows 2 pending claims and 1 clean-up campaign without double-counting the parent (3)
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1').length).toBeGreaterThan(0);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });
});
