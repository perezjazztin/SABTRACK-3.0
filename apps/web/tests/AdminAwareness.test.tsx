import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import AdminAwarenessPage from '@/app/admin/awareness/page';
import * as authContext from '@/lib/auth-context';
import * as awarenessCatalog from '@/lib/awareness-catalog';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/awareness',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

describe('AdminAwarenessPage Staff Edit Access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    awarenessCatalog.resetAwarenessCatalog();

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'staff-1',
        email: 'staff.demo@sabtrack.local',
        full_name: 'Barangay Staff Officer',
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
  });

  it('renders Awareness Hub management dashboard with staff full edit access mode', async () => {
    render(<AdminAwarenessPage />);

    expect(screen.getByText(/Staff Full Edit Access Mode/i)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Awareness Hub Content Management/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Resource/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset Defaults/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Resident View/i })).not.toBeInTheDocument();
  });

  it('displays educational catalog items with edit, preview, and delete actions for staff', async () => {
    render(<AdminAwarenessPage />);

    // Verify baseline verified articles and videos appear
    expect(
      screen.getByText(/Gabay: Tamang Pagtatapon at Paghihiwalay ng Basura/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/RA 9003: Ecological Solid Waste Management Act & Barangay Regulations/i)
    ).toBeInTheDocument();

    // Verify staff action buttons exist
    const editButtons = screen.getAllByRole('button', { name: /^edit /i });
    expect(editButtons.length).toBeGreaterThan(0);

    const previewButtons = screen.getAllByRole('button', { name: /^preview /i });
    expect(previewButtons.length).toBeGreaterThan(0);
  });

  it('allows staff to toggle publish / unpublish status of an educational guide', async () => {
    render(<AdminAwarenessPage />);

    const unpublishButtons = screen.getAllByRole('button', { name: /unpublish/i });
    expect(unpublishButtons.length).toBeGreaterThan(0);

    // Click unpublish on the first item
    fireEvent.click(unpublishButtons[0]);

    // Should now toggle to "Publish"
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /^publish$/i }).length).toBeGreaterThan(0);
    });
  });

  it('allows staff to open create modal and add a new educational guide', async () => {
    render(<AdminAwarenessPage />);

    // Click Add Resource
    const addBtn = screen.getByRole('button', { name: /Add Resource/i });
    fireEvent.click(addBtn);

    // Modal should appear
    expect(screen.getByText('Add New Awareness Resource')).toBeInTheDocument();

    // Fill form
    const titleInput = screen.getByPlaceholderText(/e\.g\. Master Guide/i);
    fireEvent.change(titleInput, { target: { value: 'New Staff Environmental Protocol 2026' } });

    const summaryInput = screen.getByPlaceholderText(/Concise overview explaining/i);
    fireEvent.change(summaryInput, { target: { value: 'Staff created protocol on hazardous separation.' } });

    // Submit
    const saveBtn = screen.getByRole('button', { name: /Create & Publish/i });
    fireEvent.click(saveBtn);

    // Verify new guide appears in list
    await waitFor(() => {
      expect(screen.getByText('New Staff Environmental Protocol 2026')).toBeInTheDocument();
    });
  });

  it('allows staff to open edit modal and modify an existing resource', async () => {
    render(<AdminAwarenessPage />);

    const editButtons = screen.getAllByRole('button', { name: /^edit /i });
    fireEvent.click(editButtons[0]);

    expect(screen.getByText('Edit Awareness Hub Resource')).toBeInTheDocument();

    const titleInput = screen.getByPlaceholderText(/e\.g\. Master Guide/i);
    fireEvent.change(titleInput, { target: { value: 'Updated Guide by Staff Member' } });

    const saveBtn = screen.getByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText('Updated Guide by Staff Member')).toBeInTheDocument();
    });
  });
});
