import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import * as nextNavigation from 'next/navigation';
import AdminUsersPage from '@/app/admin/users/page';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';
import { UserListResponse } from '@/types/users';

const mockUsersData: UserListResponse = {
  items: [
    {
      id: 3,
      email: 'admin.demo@sabtrack.local',
      full_name: 'Barangay Captain Admin',
      role: 'BARANGAY_ADMIN',
      area_id: null,
      is_active: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      email: 'staff.demo@sabtrack.local',
      full_name: 'Kagawad Staff Officer',
      role: 'BARANGAY_STAFF',
      area_id: 1,
      is_active: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 1,
      email: 'resident.demo@sabtrack.local',
      full_name: 'Citizen Resident',
      role: 'RESIDENT',
      area_id: 1,
      is_active: false,
      created_at: new Date().toISOString(),
    },
  ],
  total: 3,
};

describe('AdminUsersPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 3,
        email: 'admin.demo@sabtrack.local',
        role: 'BARANGAY_ADMIN',
        full_name: 'Barangay Captain Admin',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['users:manage'],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      hasPermission: vi.fn().mockReturnValue(true),
      hasRole: (roles: string | string[]) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_ADMIN');
      },
      refreshSession: vi.fn(),
    });
  });

  it('renders user directory and KPI statistics for Admin with provision button', async () => {
    vi.spyOn(apiClient, 'getUsers').mockResolvedValueOnce(mockUsersData);

    render(<AdminUsersPage />);

    expect(screen.getByText(/User & Personnel Governance/i)).toBeInTheDocument();
    expect(screen.getByText(/Provision Account/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Barangay Captain Admin')).toBeInTheDocument();
      expect(screen.getByText('Kagawad Staff Officer')).toBeInTheDocument();
      expect(screen.getByText('Citizen Resident')).toBeInTheDocument();
    });
  });

  it('handles user status toggle and recognizes active/deactivated badges for Admin', async () => {
    vi.spyOn(apiClient, 'getUsers').mockResolvedValue(mockUsersData);
    const mockUpdateStatus = vi.spyOn(apiClient, 'updateUserStatus').mockResolvedValue({
      id: 1,
      email: 'resident.demo@sabtrack.local',
      full_name: 'Citizen Resident',
      role: 'RESIDENT',
      area_id: 1,
      is_active: true,
      created_at: new Date().toISOString(),
    });

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<AdminUsersPage />);

    await waitFor(() => {
      expect(screen.getByText('Reactivate')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Reactivate'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reactivate Account' }));

    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith(1, true);
    });
  });

  it('blocks BARANGAY_STAFF from opening AdminUsersPage with 403 Access Forbidden', async () => {
    const getUsersSpy = vi.spyOn(apiClient, 'getUsers').mockResolvedValueOnce(mockUsersData);

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        email: 'staff.demo@sabtrack.local',
        role: 'BARANGAY_STAFF',
        full_name: 'Kagawad Staff Officer',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: ['reports:review'],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      hasPermission: (p: string) => ['reports:review'].includes(p),
      hasRole: (roles: string | string[]) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('BARANGAY_STAFF');
      },
      refreshSession: vi.fn(),
    });

    render(<AdminUsersPage />);

    expect(screen.getByText('403 — Access Forbidden')).toBeInTheDocument();
    expect(screen.queryByText(/User & Personnel Governance/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Provision Account')).not.toBeInTheDocument();
    expect(getUsersSpy).not.toHaveBeenCalled();
  });

  it('allows Admin to deactivate, archive with remarks, and prevent self-lockout', async () => {
    vi.spyOn(apiClient, 'getUsers').mockResolvedValue(mockUsersData);
    const mockUpdateStatus = vi.spyOn(apiClient, 'updateUserStatus').mockResolvedValue({
      ...mockUsersData.items[1],
      is_active: false,
    });
    const mockArchiveUser = vi.spyOn(apiClient, 'archiveUser').mockResolvedValue({
      ...mockUsersData.items[2],
      is_active: false,
      is_archived: true,
      archive_reason: 'Account inactive and replaced',
    });

    render(<AdminUsersPage />);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Deactivate' }).length).toBe(2);
    });

    // Self Deactivate / Archive buttons are disabled for signed-in admin
    const deactivateButtons = screen.getAllByRole('button', { name: 'Deactivate' });
    expect(deactivateButtons[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Archive Barangay Captain Admin' })).toBeDisabled();

    // Deactivate active staff account
    fireEvent.click(deactivateButtons[1]);
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Account' }));
    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith(2, false);
    });

    // Archive resident account requires non-empty administrative reason
    fireEvent.click(screen.getByRole('button', { name: 'Archive Citizen Resident' }));
    expect(await screen.findByText('Archive account?')).toBeInTheDocument();
    expect(
      screen.getByText(/Existing announcements, operational activities, and necessary historical records will be preserved\./i),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Archival Reason \/ Administrative Remarks/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Archive/i }));
    expect(await screen.findByText(/Please provide an administrative reason/i)).toBeInTheDocument();
    expect(mockArchiveUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Archival Reason \/ Administrative Remarks/i), {
      target: { value: 'Account inactive and replaced' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Archive/i }));
    await waitFor(() => {
      expect(mockArchiveUser).toHaveBeenCalledWith(1, 'Account inactive and replaced');
    });
  });

  it('displays Archived view, restores eligible archived accounts, and protects accounts with historical records', async () => {
    const archivedItem = {
      ...mockUsersData.items[1],
      is_active: false,
      is_archived: true,
      archive_reason: 'Term ended',
      archived_by_name: 'Barangay Captain Admin',
      archived_at: new Date().toISOString(),
    };
    const getUsersSpy = vi.spyOn(apiClient, 'getUsers').mockResolvedValue({
      items: [archivedItem],
      total: 1,
      counts: { residents: 0, personnel: 0, deactivated: 0, archived: 1 },
    });
    vi.spyOn(apiClient, 'getUserDetail').mockResolvedValue({
      ...archivedItem,
      contributions: {
        announcements_count: 2,
        reports_submitted_count: 0,
        report_status_changes_count: 3,
        claims_submitted_count: 0,
        claims_reviewed_count: 1,
        advisories_created_count: 0,
        points_ledger_count: 0,
        redemptions_submitted_count: 0,
        redemptions_reviewed_count: 0,
        article_awards_count: 0,
        has_protected_records: true,
      },
      audit_trail: [],
    });
    const restoreSpy = vi.spyOn(apiClient, 'restoreUser').mockResolvedValue({
      ...archivedItem,
      is_archived: false,
      is_active: true,
    });

    render(<AdminUsersPage />);

    fireEvent.click(screen.getByRole('button', { name: /Archived/i }));
    await waitFor(() => {
      expect(getUsersSpy).toHaveBeenCalledWith(expect.objectContaining({ lifecycle: 'ARCHIVED' }));
    });

    // Inspect contributions modal shows protected status and omits dangerous permanent deletion button
    fireEvent.click(screen.getByRole('button', { name: 'Inspect Kagawad Staff Officer' }));
    expect(await screen.findByText(/Protected historical records exist/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Permanently Delete Unused Account/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));

    // Restore requires mandatory remarks
    fireEvent.click(screen.getByRole('button', { name: 'Restore Kagawad Staff Officer' }));
    expect(await screen.findByText('Restore archived account?')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Restoration Reason \/ Remarks/i), {
      target: { value: 'Reappointed to review duty' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Restore Account/i }));

    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledWith(2, 'Reappointed to review duty');
    });
  });

  it('resets role filter to ALL when navigating from ?role=RESIDENT to /admin/users (All Accounts)', async () => {
    const getUsersSpy = vi.spyOn(apiClient, 'getUsers').mockResolvedValue(mockUsersData);
    const searchSpy = vi
      .spyOn(nextNavigation, 'useSearchParams')
      .mockReturnValue(new URLSearchParams('role=RESIDENT') as unknown as ReturnType<typeof nextNavigation.useSearchParams>);

    const { rerender } = render(<AdminUsersPage />);

    await waitFor(() => {
      expect(getUsersSpy).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'RESIDENT' })
      );
    });

    // Simulate clicking "All Accounts" (/admin/users without ?role param)
    searchSpy.mockReturnValue(
      new URLSearchParams() as unknown as ReturnType<typeof nextNavigation.useSearchParams>
    );
    rerender(<AdminUsersPage />);

    await waitFor(() => {
      expect(
        (screen.getByRole('combobox', { name: 'Filter by account role' }) as HTMLSelectElement).value
      ).toBe('ALL');
      expect(getUsersSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ role: undefined })
      );
    });
  });
});
