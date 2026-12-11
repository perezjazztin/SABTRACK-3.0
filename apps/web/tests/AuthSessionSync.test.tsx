import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import React from 'react';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import ResidentDashboard from '@/app/resident/page';
import * as apiClient from '@/lib/api-client';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/resident',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/use-realtime-sync', () => ({
  useRealtimeSync: vi.fn(),
}));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...await importOriginal<typeof apiClient>(),
  getMe: vi.fn(),
  login: vi.fn(),
  loginWithFace: vi.fn(),
  logout: vi.fn(),
  getMyReports: vi.fn(),
  getMyPointsSummary: vi.fn(),
  getAdvisories: vi.fn(),
  getAnnouncements: vi.fn(),
  getSchedules: vi.fn(),
  getLeaderboard: vi.fn(),
}));

function SessionProbe() {
  const { user } = useAuth();
  return <div data-testid="session-role">{user ? `${user.email}:${user.role}` : 'anonymous'}</div>;
}

describe('Cross-tab Auth Session Sync & Resident Active Reports', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(apiClient.getMyPointsSummary).mockResolvedValue({
      total_points: 25,
      lifetime_earned: 25,
      lifetime_redeemed: 0,
      rank_tier: 'Eco Starter',
      recent_transactions: [],
    });
    vi.mocked(apiClient.getAdvisories).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(apiClient.getAnnouncements).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(apiClient.getSchedules).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(apiClient.getLeaderboard).mockResolvedValue([]);
  });

  it('re-syncs AuthContext when another browser tab switches session cookie', async () => {
    vi.mocked(apiClient.getLeaderboard).mockResolvedValue([
      { rank: 1, display_name: 'River Hero', total_points: 300, tier: 'Silver Eco-Warrior', verified_activities_count: 2, is_current_user: true },
      { rank: 2, display_name: 'Civic Resident #2', total_points: 250, tier: 'Silver Eco-Warrior', verified_activities_count: 1, is_current_user: false },
    ]);
    vi.mocked(apiClient.getMe)
      .mockResolvedValueOnce({
        user: {
          id: 6,
          email: 'faithvalencia006@gmail.com',
          full_name: 'Faith Valencia',
          role: 'RESIDENT',
          is_active: true,
          created_at: '2026-11-26T00:00:00Z',
        },
        permissions: ['reports:read:self'],
        csrf_token: 'csrf-1',
      })
      .mockResolvedValueOnce({
        user: {
          id: 2,
          email: 'staff.demo@sabtrack.local',
          full_name: 'Demo Staff',
          role: 'BARANGAY_STAFF',
          is_active: true,
          created_at: '2026-11-26T00:00:00Z',
        },
        permissions: ['reports:review'],
        csrf_token: 'csrf-2',
      });

    vi.mocked(apiClient.getMyReports).mockResolvedValue({
      items: [
        {
          id: 4005,
          resident_id: 6,
          resident_name: 'Faith Valencia',
          category: 'UNCOLLECTED_GARBAGE',
          title: 'uncollected waste',
          description: 'Garbage bags left uncollected.',
          location_text: 'Purok 1',
          area_id: null,
          area_name: null,
          latitude: null,
          longitude: null,
          photo_url: '/api/v1/uploads/test.jpg',
          status: 'IN_PROGRESS',
          admin_notes: null,
          is_demo_data: false,
          created_at: '2026-12-01T10:11:42Z',
          updated_at: '2026-12-01T10:27:10Z',
          status_history: [],
        },
      ],
      total: 1,
    });

    render(
      <AuthProvider>
        <SessionProbe />
        <ProtectedRoute requiredRole="RESIDENT" moduleName="Resident Portal">
          <ResidentDashboard />
        </ProtectedRoute>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('session-role')).toHaveTextContent('faithvalencia006@gmail.com:RESIDENT');
      expect(screen.getByText('uncollected waste')).toBeInTheDocument();
      expect(screen.getByText('River Hero')).toBeInTheDocument();
      expect(screen.getByText('Civic Resident #2')).toBeInTheDocument();
      expect(screen.getByText('You')).toBeInTheDocument();
      expect(screen.getAllByText(/In Progress/i).length).toBeGreaterThanOrEqual(1);
    });

    // Simulate another tab logging in as BARANGAY_STAFF
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'sabtrack_auth_sync',
          newValue: String(Date.now()),
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('session-role')).toHaveTextContent('staff.demo@sabtrack.local:BARANGAY_STAFF');
      expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
    });
  });

  it('clears stale AuthContext session when sabtrack:unauthorized is dispatched', async () => {
    vi.mocked(apiClient.getMe).mockResolvedValueOnce({
      user: {
        id: 3,
        email: 'admin@sabtrack.test',
        full_name: 'Admin User',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        created_at: '2026-11-26T00:00:00Z',
      },
      permissions: ['users:manage'],
      csrf_token: 'csrf-admin',
    });

    render(
      <AuthProvider>
        <SessionProbe />
        <ProtectedRoute requiredRole="BARANGAY_ADMIN" moduleName="User & Access Management">
          <div>Admin Users View</div>
        </ProtectedRoute>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('session-role')).toHaveTextContent('admin@sabtrack.test:BARANGAY_ADMIN');
      expect(screen.getByText('Admin Users View')).toBeInTheDocument();
    });

    await act(async () => {
      window.dispatchEvent(new CustomEvent('sabtrack:unauthorized'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('session-role')).toHaveTextContent('anonymous');
      expect(screen.getByText(/Authentication Required/i)).toBeInTheDocument();
    });
  });

  it('remounts protected data when another tab switches between residents', async () => {
    const account = {
      id: 1, email: 'first@sabtrack.test', full_name: 'First Resident',
      role: 'RESIDENT' as const, is_active: true, created_at: '2026-01-01',
    };
    vi.mocked(apiClient.getMe)
      .mockResolvedValueOnce({ user: account, permissions: [], csrf_token: 'first' })
      .mockResolvedValueOnce({
        user: { ...account, id: 2, email: 'second@sabtrack.test' }, permissions: [], csrf_token: 'second',
      });

    function ResidentData() {
      const { user } = useAuth();
      const [owner] = React.useState(user?.email);
      return <p>{owner}</p>;
    }

    render(<AuthProvider><ProtectedRoute requiredRole="RESIDENT"><ResidentData /></ProtectedRoute></AuthProvider>);
    expect(await screen.findByText('first@sabtrack.test')).toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'sabtrack_auth_sync', newValue: 'second' }));
    });
    expect(await screen.findByText('second@sabtrack.test')).toBeInTheDocument();
    expect(screen.queryByText('first@sabtrack.test')).not.toBeInTheDocument();
  });

  it('re-validates and clears session on browser Back navigation (pageshow persisted / popstate)', async () => {
    vi.mocked(apiClient.getMe)
      .mockResolvedValueOnce({
        user: {
          id: 1,
          email: 'resident@sabtrack.test',
          full_name: 'Resident User',
          role: 'RESIDENT',
          is_active: true,
          created_at: '2026-11-26T00:00:00Z',
        },
        permissions: ['reports:read:self'],
        csrf_token: 'csrf-res',
      })
      .mockRejectedValueOnce(new apiClient.ApiClientError('Unauthorized', 401));

    vi.mocked(apiClient.getMyReports).mockResolvedValue({ items: [], total: 0 });

    render(
      <AuthProvider>
        <SessionProbe />
        <ProtectedRoute requiredRole="RESIDENT" moduleName="Resident Portal">
          <ResidentDashboard />
        </ProtectedRoute>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('session-role')).toHaveTextContent('resident@sabtrack.test:RESIDENT');
    });

    await act(async () => {
      const pageShowEvt = new Event('pageshow') as PageTransitionEvent;
      Object.defineProperty(pageShowEvt, 'persisted', { value: true });
      window.dispatchEvent(pageShowEvt);
    });

    await waitFor(() => {
      expect(screen.getByTestId('session-role')).toHaveTextContent('anonymous');
      expect(screen.getByText(/Authentication Required/i)).toBeInTheDocument();
    });
  });
});
