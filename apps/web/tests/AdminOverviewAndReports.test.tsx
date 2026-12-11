import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import AdminDashboard from '@/app/admin/page';
import AdminReportsPage from '@/app/admin/reports/page';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';
import * as notificationContext from '@/lib/notification-context';
import * as awarenessCatalog from '@/lib/awareness-catalog';
import { WasteReport } from '@/types/reports';
import { ClaimItem } from '@/types/gamification';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock('@/lib/use-realtime-sync', () => ({
  useRealtimeSync: vi.fn(),
}));

const sampleReports: WasteReport[] = [
  {
    id: 101,
    resident_id: 10,
    resident_name: 'Juan Dela Cruz',
    area_id: 1,
    area_name: 'Purok 2',
    title: 'Blocked Drainage Near Market',
    category: 'ILLEGAL_DUMPING',
    description: 'Plastic bags piled by drainage inlet.',
    location_text: 'Purok 2 Market Gate',
    latitude: null,
    longitude: null,
    status: 'SUBMITTED',
    photo_url: null,
    admin_notes: null,
    is_demo_data: false,
    created_at: '2026-10-01T08:00:00Z',
    updated_at: '2026-10-01T08:00:00Z',
    status_history: [],
  },
  {
    id: 102,
    resident_id: 11,
    resident_name: 'Ana Reyes',
    area_id: 2,
    area_name: 'Purok 5',
    title: 'Cleared Alley Trash Pile',
    category: 'UNCOLLECTED_GARBAGE',
    description: 'Already hauled away.',
    location_text: 'Purok 5 Alley',
    latitude: null,
    longitude: null,
    status: 'RESOLVED',
    photo_url: null,
    admin_notes: 'Collected by morning dispatch',
    is_demo_data: false,
    created_at: '2026-09-29T08:00:00Z',
    updated_at: '2026-10-02T10:00:00Z',
    status_history: [],
  },
];

const sampleClaims: ClaimItem[] = [
  {
    id: 501,
    resident_id: 10,
    resident_name: 'Maria Clara',
    activity_title: 'Purok 3 Segregation Proof',
    activity_type: 'SEGREGATION',
    description: 'Clean three-bin sorting.',
    points_requested: 25,
    status: 'PENDING',
    created_at: '2026-10-02T09:00:00Z',
  },
  {
    id: 502,
    resident_id: 11,
    resident_name: 'Jose Rizal',
    activity_title: 'Old Clean-Up Verified',
    activity_type: 'CLEANUP_DRIVE',
    description: 'Attended drive.',
    points_requested: 50,
    points_awarded: 50,
    status: 'APPROVED',
    created_at: '2026-09-20T09:00:00Z',
  },
];

describe('Admin Overview & Reports Portals', () => {
  const markEntityRead = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    awarenessCatalog.resetAwarenessCatalog();

    const mockNotif: notificationContext.NotificationContextValue = {
      summary: {
        total_unread: 1,
        module_counts: { reports: 1 },
        sub_counts: {},
        unread_entities: { report: [101] },
      },
      loading: false,
      refreshNotifications: vi.fn().mockResolvedValue(undefined),
      getModuleUnread: (mod: string) => (mod === 'reports' ? 1 : 0),
      getSubUnread: () => 0,
      isEntityUnread: (_type: string, id: string | number) => Number(id) === 101,
      markOneRead: vi.fn().mockResolvedValue(undefined),
      markEntityRead,
      markAllModuleRead: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(notificationContext, 'useOptionalNotifications').mockReturnValue(mockNotif);

    vi.spyOn(apiClient, 'getAllReports').mockResolvedValue({
      items: sampleReports,
      total: sampleReports.length,
    });
    vi.spyOn(apiClient, 'getAllClaims').mockResolvedValue(sampleClaims);
    vi.spyOn(apiClient, 'getAdvisories').mockResolvedValue({ items: [] });
    vi.spyOn(apiClient, 'getSchedules').mockResolvedValue({ items: [] });
    vi.spyOn(apiClient, 'getAnnouncements').mockResolvedValue({ items: [], total: 0 });
  });

  it('requests another queue page while retaining full-scope counts', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: { id: 1, email: 'admin@sabtrack.local', full_name: 'Admin', role: 'BARANGAY_ADMIN', is_active: true },
      permissions: ['reports:review'], isAuthenticated: true, loading: false, isLoggingOut: false,
      error: null, login: vi.fn(), loginWithFace: vi.fn(), logout: vi.fn(), refreshSession: vi.fn(),
      hasRole: vi.fn().mockReturnValue(true), hasPermission: vi.fn().mockReturnValue(true),
    });
    const list = vi.spyOn(apiClient, 'getAllReports').mockImplementation(async (params) => {
      const page = params?.page ?? 1;
      const pageSize = params?.pageSize ?? 10;
      return {
        items: [sampleReports[page === 1 ? 0 : 1]],
        total: 1201,
        status_counts: { SUBMITTED: 800, RESOLVED: 401 },
        pagination: {
          page, page_size: pageSize, total: 1201, total_pages: Math.ceil(1201 / pageSize),
          has_previous: page > 1, has_next: true,
        },
      };
    });
    render(<AdminReportsPage />);
    expect(await screen.findByText('Showing 1–10 of 1,201 reports')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Showing 11–20 of 1,201 reports')).toBeInTheDocument();
    expect(await screen.findByText('Cleared Alley Trash Pile')).toBeInTheDocument();
    expect(screen.getByText('800 submitted')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Per page'), { target: { value: '50' } });
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, pageSize: 50 })));
    expect(await screen.findByText('Showing 1–50 of 1,201 reports')).toBeInTheDocument();
  });

  it('AdminDashboard prioritizes unresolved reports and pending claims in actionable queues for BARANGAY_ADMIN', async () => {
    const authMock: ReturnType<typeof authContext.useAuth> = {
      user: {
        id: 101,
        email: 'admin@sabtrack.local',
        full_name: 'Kapitan Admin',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        area_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      permissions: [
        'reports:review',
        'participation:review',
        'analytics:read',
        'schedules:manage',
        'users:manage',
      ],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      hasRole: vi.fn().mockReturnValue(true),
      hasPermission: vi.fn().mockReturnValue(true),
    };
    vi.spyOn(authContext, 'useAuth').mockReturnValue(authMock);

    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Executive Governance Controls')).toBeInTheDocument();
      expect(screen.getByText('Blocked Drainage Near Market')).toBeInTheDocument();
    });

    const reviewHeading = screen.getByRole('heading', { name: 'Immediate Review Queue' });
    const reviewSection = reviewHeading.closest('section')!;
    expect(within(reviewSection).getByText('Blocked Drainage Near Market')).toBeInTheDocument();
    expect(within(reviewSection).queryByText('Cleared Alley Trash Pile')).not.toBeInTheDocument();

    expect(screen.getByText('Purok 3 Segregation Proof')).toBeInTheDocument();
    const activitySection = screen
      .getByRole('heading', { name: /Recent Completed Decisions/i })
      .closest('section')!;
    expect(within(activitySection).getByText('Cleared Alley Trash Pile')).toBeInTheDocument();
  });

  it('AdminDashboard shows Staff Awareness Hub spotlight instead of Executive Controls for BARANGAY_STAFF', async () => {
    const authMock: ReturnType<typeof authContext.useAuth> = {
      user: {
        id: 102,
        email: 'staff@sabtrack.local',
        full_name: 'Kagawad Staff',
        role: 'BARANGAY_STAFF',
        is_active: true,
        area_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      permissions: ['reports:review', 'participation:review'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      hasRole: vi.fn().mockReturnValue(true),
      hasPermission: vi.fn().mockReturnValue(true),
    };
    vi.spyOn(authContext, 'useAuth').mockReturnValue(authMock);

    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Staff Full Edit Access')).toBeInTheDocument();
      expect(screen.getByText(/Awareness Hub & Community Education/i)).toBeInTheDocument();
    });

    expect(screen.queryByText('Executive Governance Controls')).not.toBeInTheDocument();
  });

  it.each(['BARANGAY_STAFF', 'BARANGAY_ADMIN'] as const)('Report Management offers authorized actions for %s', async (role) => {
    const authMock: ReturnType<typeof authContext.useAuth> = {
      user: {
        id: 102,
        email: 'staff@sabtrack.local',
        full_name: 'Kagawad Staff',
        role,
        is_active: true,
        area_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      permissions: ['reports:review'],
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      error: null,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      hasRole: vi.fn().mockReturnValue(true),
      hasPermission: vi.fn().mockReturnValue(true),
    };
    vi.spyOn(authContext, 'useAuth').mockReturnValue(authMock);

    const mockUpdate = vi.spyOn(apiClient, 'updateReportStatus').mockResolvedValue({
      ...sampleReports[0],
      status: 'IN_PROGRESS',
    });
    vi.spyOn(apiClient, 'getScheduleAreas').mockResolvedValue([
      { id: 1, code: 'GEN_LUNA_ST', name: 'General Luna St.' },
      { id: 3, code: 'SECTOR_TUE_FRI', name: 'Sector 2 (Tuesday & Friday)' },
    ]);
    vi.spyOn(apiClient, 'getAllReports').mockImplementation(async (params) => {
      const items = sampleReports.filter((report) => {
        if (params?.search && !report.title.includes(params.search)) return false;
        if (params?.areaId !== undefined && report.area_id !== params.areaId) return false;
        if (params?.unassignedArea && report.area_id !== null) return false;
        return true;
      });
      return { items, total: items.length };
    });

    render(<AdminReportsPage />);

    await waitFor(() => {
      expect(screen.getByText('Blocked Drainage Near Market')).toBeInTheDocument();
      expect(screen.getByText('Cleared Alley Trash Pile')).toBeInTheDocument();
      expect(screen.getByText(/Incident area: Purok 2/i)).toBeInTheDocument();
      expect(screen.getByText(/Specific location: Purok 2 Market Gate/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Filter by service area'), {
      target: { value: '1' },
    });
    await waitFor(() => {
      expect(screen.getByText('Blocked Drainage Near Market')).toBeInTheDocument();
      expect(screen.queryByText('Cleared Alley Trash Pile')).not.toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('Filter by service area'), {
      target: { value: 'ALL' },
    });
    await waitFor(() => {
      expect(screen.getByText('Cleared Alley Trash Pile')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Search waste reports'), {
      target: { value: 'Drainage' },
    });

    await waitFor(() => {
      expect(screen.getByText('Blocked Drainage Near Market')).toBeInTheDocument();
      expect(screen.queryByText('Cleared Alley Trash Pile')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText('Actions for report #101'));
    if (role === 'BARANGAY_STAFF') {
      expect(screen.queryByRole('button', { name: 'Archive report' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Report queue')).not.toBeInTheDocument();
    } else {
      expect(screen.getByRole('button', { name: 'Archive report' })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Update Status' }));

    await waitFor(() => {
      expect(screen.getByText('Update Report #101 Status')).toBeInTheDocument();
    });

    expect(markEntityRead).toHaveBeenCalledWith('report', 101);

    fireEvent.change(
      screen.getByPlaceholderText('e.g. Sanitation crew dispatched. Waste cleared and inspected.'),
      { target: { value: 'Dispatching eco-patrol crew.' } }
    );

    fireEvent.click(screen.getByRole('button', { name: /Confirm Status Change/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        101,
        expect.objectContaining({
          status: 'UNDER_REVIEW',
          remarks: 'Dispatching eco-patrol crew.',
        })
      );
    });

    if (role === 'BARANGAY_ADMIN') {
      let archived = false;
      const duplicate = { ...sampleReports[0], disposition: 'ARCHIVED' as const, disposition_reason: 'DUPLICATE', duplicate_of_id: 102 };
      const change = vi.spyOn(apiClient, 'changeReportDisposition').mockImplementation(async (_id, action) => {
        archived = action === 'archive';
        return archived ? duplicate : sampleReports[0];
      });
      vi.spyOn(apiClient, 'getAllReports').mockImplementation(async (filters) => {
        const items = filters?.scope === 'inactive' ? (archived ? [duplicate] : []) : (archived ? [sampleReports[1]] : sampleReports);
        return { items, total: items.length };
      });
      fireEvent.click(screen.getByLabelText('Actions for report #101'));
      fireEvent.click(screen.getByRole('button', { name: 'Mark as duplicate' }));
      let dialog = screen.getByRole('dialog', { name: 'Mark as duplicate' });
      expect(change).not.toHaveBeenCalled();
      fireEvent.change(within(dialog).getByLabelText(/Original report ID/i), { target: { value: '102' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as duplicate' }));
      expect(await screen.findByText('Report #101 archived.')).toBeInTheDocument();
      expect(change).toHaveBeenLastCalledWith(101, 'archive', expect.objectContaining({ reason: 'DUPLICATE', duplicate_of_id: 102 }));
      fireEvent.change(screen.getByLabelText('Report queue'), { target: { value: 'inactive' } });
      fireEvent.click(await screen.findByLabelText('Actions for report #101'));
      fireEvent.click(screen.getByRole('button', { name: 'Restore report' }));
      dialog = screen.getByRole('dialog', { name: 'Restore report' });
      fireEvent.change(within(dialog).getByLabelText('Reason for restoration'), { target: { value: 'Separate incident' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Restore report' }));
      expect(await screen.findByText('Report #101 restored.')).toBeInTheDocument();
      expect(change).toHaveBeenLastCalledWith(101, 'restore', expect.objectContaining({ reason: 'Separate incident' }));
    }
  });
});
