import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import ResidentLayout, { RESIDENT_NAV } from '@/app/resident/layout';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';

const mockPush = vi.fn();
let mockPathname = '/resident';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

describe('ResidentLayout Component', () => {
  const mockLogout = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockPathname = '/resident';

    vi.spyOn(apiClient, 'getNotificationSummary').mockResolvedValue({
      total_unread: 5,
      module_counts: {
        reports: 2,
        announcements: 3,
      },
      sub_counts: {
        'reports:SUBMITTED': 1,
        'reports:RESOLVED': 1,
        'announcements:CLEANUP_DRIVE': 3,
      },
      unread_entities: {
        report: ['1', '2'],
        announcement: ['10', '11', '12'],
      },
    });

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 123,
        email: 'resident.demo@sabtrack.local',
        full_name: 'Faith Valencia',
        role: 'RESIDENT',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: [],
      error: null,
      loading: false,
      isAuthenticated: true,
      hasRole: (roles) => {
        const list = Array.isArray(roles) ? roles : [roles];
        return list.includes('RESIDENT');
      },
      hasPermission: () => true,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: mockLogout,
      refreshSession: vi.fn(),
    });
  });

  it('renders all 7 resident portal navigation items with correct links', () => {
    render(
      <ResidentLayout>
        <div data-testid="child-content">Resident Dashboard Body</div>
      </ResidentLayout>
    );

    expect(screen.getByTestId('child-content')).toBeInTheDocument();
    expect(RESIDENT_NAV).toHaveLength(7);

    const expectedItems = [
      { label: 'Dashboard', href: '/resident' },
      { label: 'Collection Schedules', href: '/resident/schedules' },
      { label: 'My Reports', href: '/resident/reports' },
      { label: 'SAB-Points', href: '/resident/points' },
      { label: 'Announcements', href: '/resident/announcements' },
      { label: 'Awareness Hub', href: '/resident/awareness' },
      { label: 'Profile', href: '/resident/profile' },
    ];

    const nav = screen.getByRole('navigation', { name: /Resident Portal Navigation/i });
    expectedItems.forEach(({ label, href }) => {
      const link = within(nav).getByRole('link', { name: new RegExp(label, 'i') });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute('href', href);
    });
  });

  it('contains branding, accessible navigation landmark, and excludes Barangay Desk card', () => {
    render(
      <ResidentLayout>
        <div>Content</div>
      </ResidentLayout>
    );

    expect(
      screen.getByRole('navigation', { name: /Resident Portal Navigation/i })
    ).toBeInTheDocument();

    // Branding relocated to sidebar
    expect(screen.getAllByText('SABTRACK').length).toBeGreaterThan(0);
    expect(screen.getByText(/Barangay Sabang · Lipa City/i)).toBeInTheDocument();

    // Barangay Desk card, hotline, and redundant headers are completely removed
    expect(screen.queryByText('Barangay Desk')).not.toBeInTheDocument();
    expect(screen.queryByText(/Hotline: \(043\) 756-1234/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Community Services')).not.toBeInTheDocument();
  });

  it('renders anchored authenticated user profile and sign-out action in the sidebar', async () => {
    render(
      <ResidentLayout>
        <div>Content</div>
      </ResidentLayout>
    );

    const userSection = screen.getByTestId('sidebar-user-section');
    expect(userSection).toBeInTheDocument();
    expect(screen.getByText('Faith Valencia')).toBeInTheDocument();
    expect(screen.getByText('Resident')).toBeInTheDocument();

    const profileLink = screen.getByRole('link', { name: /Open profile for Faith Valencia/i });
    expect(profileLink).toHaveAttribute('href', '/resident/profile');

    const signOutBtn = screen.getByRole('button', { name: /Sign out of SABTRACK/i });
    fireEvent.click(signOutBtn);

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/');
    });
  });

  it('supports collapsing and expanding the desktop sidebar with accessible submenu flyouts', () => {
    render(
      <ResidentLayout>
        <div>Content</div>
      </ResidentLayout>
    );

    const sidebar = screen.getByTestId('dashboard-sidebar');
    expect(sidebar).toHaveAttribute('data-collapsed', 'false');

    const collapseBtn = screen.getByRole('button', { name: /Collapse sidebar/i });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');

    // Collapse to compact icon rail
    fireEvent.click(collapseBtn);
    expect(sidebar).toHaveAttribute('data-collapsed', 'true');

    const expandBtn = screen.getByRole('button', { name: /Expand sidebar/i });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

    // Click collapsed My Reports button to open accessible submenu flyout
    const reportsTrigger = screen.getByRole('button', { name: 'My Reports' });
    fireEvent.click(reportsTrigger);
    expect(screen.getByRole('menu', { name: 'My Reports' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Submitted/i })).toBeInTheDocument();

    // Restore expanded state
    fireEvent.click(expandBtn);
    expect(sidebar).toHaveAttribute('data-collapsed', 'false');
  });

  it('toggles mobile/tablet drawer navigation via hamburger button', () => {
    render(
      <ResidentLayout>
        <div>Content</div>
      </ResidentLayout>
    );

    const toggleBtn = screen.getByRole('button', { name: /Toggle portal navigation/i });
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    expect(
      screen.queryByRole('navigation', { name: /Mobile Resident Portal Navigation/i })
    ).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('navigation', { name: /Mobile Resident Portal Navigation/i })
    ).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /Close navigation drawer/i });
    fireEvent.click(closeBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('navigation', { name: /Mobile Resident Portal Navigation/i })
    ).not.toBeInTheDocument();
  });

  it('renders dynamic unread notification badges, hides zero counts, and auto-expands active submenu route', async () => {
    mockPathname = '/resident/reports';
    render(
      <ResidentLayout>
        <div>Reports Content</div>
      </ResidentLayout>
    );

    await waitFor(() => {
      expect(screen.getAllByText('2').length).toBeGreaterThan(0);
      expect(screen.getAllByText('3').length).toBeGreaterThan(0);
    });

    // Zero unread counts do not render notification badges
    expect(screen.queryByText('0')).not.toBeInTheDocument();

    // Submenu for active /resident/reports route auto-expands
    expect(screen.getByRole('link', { name: /Submitted/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Resolved/i })).toBeInTheDocument();

    // Badges remain visible in collapsed desktop rail state
    fireEvent.click(screen.getByRole('button', { name: /Collapse sidebar/i }));
    expect(screen.getByTestId('dashboard-sidebar')).toHaveAttribute('data-collapsed', 'true');
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('3').length).toBeGreaterThan(0);
  });

  it('does not render DashboardFooter at the bottom of the resident content area', () => {
    render(
      <ResidentLayout>
        <div>Content</div>
      </ResidentLayout>
    );

    expect(screen.queryByTestId('dashboard-footer')).not.toBeInTheDocument();
  });

  it('toggles hierarchical parent submenus using collapsible chevron buttons', () => {
    render(
      <ResidentLayout>
        <div>Content</div>
      </ResidentLayout>
    );

    const toggleReports = screen.getByRole('button', { name: /Toggle My Reports submenu/i });
    expect(toggleReports).toBeInTheDocument();
    expect(toggleReports).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggleReports);
    expect(toggleReports).toHaveAttribute('aria-expanded', 'true');

    expect(screen.getByRole('link', { name: /Submitted/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Under Review/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /In Progress/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Resolved/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Rejected/i })).toBeInTheDocument();

    fireEvent.click(toggleReports);
    expect(toggleReports).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: /Under Review/i })).not.toBeInTheDocument();
  });
});
