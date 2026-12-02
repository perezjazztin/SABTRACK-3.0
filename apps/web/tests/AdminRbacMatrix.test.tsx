import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import AdminSchedulesPage from '@/app/admin/schedules/page';
import AdminReportsPage from '@/app/admin/reports/page';
import AdminUsersPage from '@/app/admin/users/page';
import AdminAwarenessPage from '@/app/admin/awareness/page';
import AdminLayout from '@/app/admin/layout';
import StaffLayout from '@/app/staff/layout';
import ResidentLayout from '@/app/resident/layout';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';
import * as awarenessCatalog from '@/lib/awareness-catalog';
import { UserRole } from '@/types/auth';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/schedules',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/lib/use-realtime-sync', () => ({
  useRealtimeSync: vi.fn(),
}));

/**
 * Mirrors exact backend ROLE_PERMISSIONS from apps/api/app/core/security.py.
 * Crucially uses exact capability matching (`permissions.includes(p)`) rather than stubbing `() => true`.
 */
const BACKEND_ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  RESIDENT: [
    'profile:read:self',
    'profile:update:self',
    'reports:create',
    'reports:read:self',
  ],
  BARANGAY_STAFF: [
    'profile:read:self',
    'profile:update:self',
    'reports:create',
    'reports:read:self',
    'reports:review',
    'participation:review',
    'announcements:manage',
    'analytics:read',
  ],
  BARANGAY_ADMIN: [
    'profile:read:self',
    'profile:update:self',
    'reports:create',
    'reports:read:self',
    'reports:review',
    'schedules:manage',
    'announcements:manage',
    'participation:review',
    'analytics:read',
    'users:manage',
    'users:read',
  ],
};

function mockRealAuth(role: UserRole) {
  const perms = BACKEND_ROLE_PERMISSIONS[role];
  vi.spyOn(authContext, 'useAuth').mockReturnValue({
    user: {
      id: role === 'BARANGAY_ADMIN' ? 1 : role === 'BARANGAY_STAFF' ? 2 : 3,
      email: `${role.toLowerCase()}@sabtrack.local`,
      full_name: `Demo ${role}`,
      role,
      is_active: true,
      created_at: new Date().toISOString(),
    },
    permissions: perms,
    loading: false,
    isLoggingOut: false,
    error: null,
    isAuthenticated: true,
    login: vi.fn(),
    loginWithFace: vi.fn(),
    logout: vi.fn(),
    hasPermission: (p: string) => perms.includes(p),
    hasRole: (roles: UserRole | UserRole[]) => {
      const list = Array.isArray(roles) ? roles : [roles];
      return list.includes(role);
    },
    refreshSession: vi.fn(),
  });
}

describe('End-to-End Frontend RBAC Parity with Backend ROLE_PERMISSIONS', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    awarenessCatalog.resetAwarenessCatalog();

    vi.spyOn(apiClient, 'getSchedules').mockResolvedValue({
      items: [
        {
          id: 1,
          area_id: 1,
          area_name: 'Purok 1',
          day_of_week: 'MONDAY',
          waste_type: 'BIODEGRADABLE',
          start_time: '06:00 AM',
          end_time: '09:00 AM',
          notes: null,
          is_active: true,
          is_demo_data: true,
          created_at: '2026-10-01T00:00:00Z',
          updated_at: '2026-10-01T00:00:00Z',
        },
      ],
      total: 1,
    });
    vi.spyOn(apiClient, 'getAdvisories').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(apiClient, 'getScheduleAreas').mockResolvedValue([
      { id: 1, code: 'P1', name: 'Purok 1', description: 'Zone 1' },
    ]);
    vi.spyOn(apiClient, 'getAllReports').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(apiClient, 'getUsers').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(apiClient, 'getNotificationSummary').mockResolvedValue({
      total_unread: 0,
      module_counts: {},
      sub_counts: {},
      unread_entities: {},
    });
  });

  it('allows BARANGAY_ADMIN into Collection Schedules without nonexistent schedules:view capability', async () => {
    mockRealAuth('BARANGAY_ADMIN');

    render(<AdminSchedulesPage />);

    await waitFor(() => {
      expect(screen.getByText('Collection Schedules & Advisories')).toBeInTheDocument();
    });

    expect(screen.queryByText(/403 — Missing Permission/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/schedules:view/i)).not.toBeInTheDocument();
    expect(screen.getByText('Barangay Admin Authorization')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Collection Slot/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Broadcast Advisory/i })).toBeInTheDocument();
  });

  it('allows BARANGAY_STAFF into Collection Schedules in strict View-Only mode', async () => {
    mockRealAuth('BARANGAY_STAFF');

    render(<AdminSchedulesPage />);

    await waitFor(() => {
      expect(screen.getByText('Staff View-Only Access Mode')).toBeInTheDocument();
    });

    expect(screen.queryByText(/403 —/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Collection Slot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Broadcast Advisory/i })).not.toBeInTheDocument();
  });

  it('rejects RESIDENT from Admin Schedules, Reports, and Users routes with 403', () => {
    mockRealAuth('RESIDENT');

    const { unmount: u1 } = render(<AdminSchedulesPage />);
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    u1();

    const { unmount: u2 } = render(<AdminReportsPage />);
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    u2();

    render(<AdminUsersPage />);
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
  });

  it('enforces BARANGAY_ADMIN access to Users management and rejects BARANGAY_ADMIN from Staff-only Awareness Hub', async () => {
    mockRealAuth('BARANGAY_ADMIN');

    const { unmount } = render(<AdminUsersPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Provision Account/i })).toBeInTheDocument();
    });
    unmount();

    render(<AdminAwarenessPage />);
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
  });

  it('rejects BARANGAY_STAFF from AdminUsersPage and AdminLayout, and rejects RESIDENT from StaffLayout', () => {
    mockRealAuth('BARANGAY_STAFF');

    const { unmount: u1 } = render(<AdminUsersPage />);
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    u1();

    const { unmount: u2 } = render(
      <AdminLayout>
        <div>Admin Portal</div>
      </AdminLayout>
    );
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    expect(screen.queryByText('Admin Portal')).not.toBeInTheDocument();
    u2();

    mockRealAuth('RESIDENT');
    render(
      <StaffLayout>
        <div>Staff Portal</div>
      </StaffLayout>
    );
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    expect(screen.queryByText('Staff Portal')).not.toBeInTheDocument();
  });

  it('isolates ResidentLayout strictly to RESIDENT role', () => {
    mockRealAuth('BARANGAY_STAFF');
    const { unmount } = render(
      <ResidentLayout>
        <div>Resident Content</div>
      </ResidentLayout>
    );
    expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    expect(screen.queryByText('Resident Content')).not.toBeInTheDocument();
    unmount();

    mockRealAuth('RESIDENT');
    render(
      <ResidentLayout>
        <div>Resident Content</div>
      </ResidentLayout>
    );
    expect(screen.getByText('Resident Content')).toBeInTheDocument();
  });
});
