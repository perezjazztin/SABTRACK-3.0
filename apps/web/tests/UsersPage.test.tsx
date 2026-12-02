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

  it('allows Admin to deactivate and delete user accounts with confirmation', async () => {
    vi.spyOn(apiClient, 'getUsers').mockResolvedValue(mockUsersData);
    const mockUpdateStatus = vi.spyOn(apiClient, 'updateUserStatus').mockResolvedValue({
      ...mockUsersData.items[1],
      is_active: false,
    });
    const mockDeleteUser = vi.spyOn(apiClient, 'deleteUser').mockResolvedValue({
      message: 'User account deleted successfully.',
      id: 1,
    });

    render(<AdminUsersPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Deactivate').length).toBe(2);
    });

    // Deactivate active staff account (first Deactivate belongs to self and is disabled)
    const deactivateButtons = screen.getAllByRole('button', { name: 'Deactivate' });
    expect(deactivateButtons[0]).toBeDisabled();
    fireEvent.click(deactivateButtons[1]);
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Account' }));
    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith(2, false);
    });

    // Delete resident account
    fireEvent.click(screen.getByRole('button', { name: 'Delete Citizen Resident' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Account' }));
    await waitFor(() => {
      expect(mockDeleteUser).toHaveBeenCalledWith(1);
    });

    // Self-delete button is disabled for the signed-in admin
    expect(screen.getByRole('button', { name: 'Delete Barangay Captain Admin' })).toBeDisabled();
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
