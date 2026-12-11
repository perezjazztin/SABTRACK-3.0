import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { Header } from '@/components/Header';
import * as authContext from '@/lib/auth-context';

const mockPush = vi.fn();
let mockPathname = '/';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  usePathname: () => mockPathname,
}));

describe('Header Component Navigation & Role Isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/';
  });

  it('opens Public Services after Contact and supports Escape, outside press, and link selection', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: null, isAuthenticated: false, loading: false, login: vi.fn(),
      register: vi.fn(), logout: vi.fn(), hasRole: vi.fn(), hasPermission: vi.fn(), refreshSession: vi.fn(),
    });
    render(<Header />);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const trigger = within(nav).getByRole('button', { name: 'Public Services' });
    expect(Array.from(nav.querySelectorAll('[data-nav]'), (item) => item.textContent))
      .toEqual(['Home', 'How it works', 'About', 'Contact', 'Public Services']);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    const schedules = within(nav).getByRole('link', { name: 'Collection Schedules' });
    expect(schedules).toHaveAttribute('href', '/collection-schedules');
    schedules.focus();
    fireEvent.keyDown(schedules, { key: 'Escape' });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    const announcements = within(nav).getByRole('link', { name: 'Announcements' });
    expect(announcements).toHaveAttribute('href', '/announcements');
    fireEvent.click(announcements);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('marks the current service in mobile navigation and links back to the landing sections', () => {
    mockPathname = '/announcements/42';
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: null, isAuthenticated: false, loading: false, login: vi.fn(),
      register: vi.fn(), logout: vi.fn(), hasRole: vi.fn(), hasPermission: vi.fn(), refreshSession: vi.fn(),
    });
    render(<Header />);
    const toggle = screen.getByRole('button', { name: 'Toggle navigation menu' });
    fireEvent.click(toggle);
    const mobile = within(document.getElementById('mobile-menu')!);
    expect(mobile.getByRole('link', { name: 'Announcements' })).toHaveAttribute('aria-current', 'page');
    expect(mobile.getByRole('link', { name: 'Collection Schedules' })).toHaveAttribute('href', '/collection-schedules');
    expect(mobile.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/#contact');
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it.each(['/login', '/register'])('shows the public navigation and service links on %s', (path) => {
    mockPathname = path;
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: null, isAuthenticated: false, loading: false, login: vi.fn(),
      logout: vi.fn(), hasRole: vi.fn(), hasPermission: vi.fn(), refreshSession: vi.fn(),
    });
    render(<Header />);
    const primary = within(screen.getByRole('navigation', { name: 'Primary' }));
    fireEvent.click(primary.getByRole('button', { name: 'Public Services' }));
    expect(primary.getByRole('link', { name: 'Collection Schedules' })).toHaveAttribute('href', '/collection-schedules');
    expect(primary.getByRole('link', { name: 'Announcements' })).toHaveAttribute('href', '/announcements');
    expect(primary.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/#contact');
  });

  it('renders HOME, ABOUT, CONTACT US, and LOGIN when user is NOT logged in', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: null,
      isAuthenticated: false,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    render(<Header />);

    // Public links must be visible
    expect(screen.getByRole('link', { name: /^HOME$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^ABOUT$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^CONTACT/i })).toBeInTheDocument();

    // Register & Login must be visible
    expect(screen.getByRole('link', { name: /LOGIN/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /REGISTER/i })).toBeInTheDocument();
  });

  it('when logged in as RESIDENT: only shows Resident Portal description and prevents portal switching', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'res-1',
        email: 'resident.demo@sabtrack.local',
        full_name: 'Faith Valencia',
        role: 'RESIDENT',
        is_active: true,
      },
      isAuthenticated: true,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    render(<Header />);

    // Public links removed
    expect(screen.queryByRole('link', { name: /^HOME$/i })).not.toBeInTheDocument();

    // Resident Portal must be present
    expect(screen.getByRole('link', { name: /Resident Portal/i })).toBeInTheDocument();

    // Must NOT be able to switch to Admin Console
    expect(screen.queryByRole('link', { name: /Admin Console/i })).not.toBeInTheDocument();

    // No redundant standalone "RESIDENT" badge
    expect(screen.queryByText(/^RESIDENT$/i)).not.toBeInTheDocument();

    // Sign out button must be present
    expect(screen.getByRole('button', { name: /SIGN OUT/i })).toBeInTheDocument();
  });

  it('when logged in as BARANGAY_ADMIN: only shows Admin Console description and prevents portal switching', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'admin.demo@sabtrack.local',
        full_name: 'Admin User',
        role: 'BARANGAY_ADMIN',
        is_active: true,
      },
      isAuthenticated: true,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    render(<Header />);

    // Admin Console must be present
    expect(screen.getByRole('link', { name: /Admin Console/i })).toBeInTheDocument();

    // Must NOT be able to switch to Resident Portal
    expect(screen.queryByRole('link', { name: /Resident Portal/i })).not.toBeInTheDocument();

    // Sign out button must be present
    expect(screen.getByRole('button', { name: /SIGN OUT/i })).toBeInTheDocument();
  });

  it('when logged in as BARANGAY_STAFF: only shows Staff Console description and prevents portal switching', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'staff-1',
        email: 'staff.demo@sabtrack.local',
        full_name: 'Staff Reviewer',
        role: 'BARANGAY_STAFF',
        is_active: true,
      },
      isAuthenticated: true,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    render(<Header />);

    // Staff Console must be present, NOT Admin Console
    expect(screen.getByRole('link', { name: /Staff Console/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Admin Console/i })).not.toBeInTheDocument();

    // Must NOT be able to switch to Resident Portal
    expect(screen.queryByRole('link', { name: /Resident Portal/i })).not.toBeInTheDocument();

    // Sign out button must be present
    expect(screen.getByRole('button', { name: /SIGN OUT/i })).toBeInTheDocument();
  });

  it('calls the shared logout flow when signing out', async () => {
    const mockLogout = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'res-1',
        email: 'resident.demo@sabtrack.local',
        full_name: 'Faith Valencia',
        role: 'RESIDENT',
        is_active: true,
      },
      isAuthenticated: true,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: mockLogout,
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    render(<Header />);

    const signOutBtn = screen.getByRole('button', { name: /SIGN OUT/i });
    expect(signOutBtn).toBeInTheDocument();

    fireEvent.click(signOutBtn);

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
    });
  });

  it('does NOT render RealTimeClock on landing (/), /login, and /register and hides Header completely on portal routes', () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'resident.demo@sabtrack.local',
        full_name: 'Faith Valencia',
        role: 'RESIDENT',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      isAuthenticated: true,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    // 1. Landing page (/)
    mockPathname = '/';
    const { unmount: unmountHome } = render(<Header />);
    expect(screen.queryByTestId('realtime-clock')).not.toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    unmountHome();

    // 2. Login page (/login)
    mockPathname = '/login';
    const { unmount: unmountLogin } = render(<Header />);
    expect(screen.queryByTestId('realtime-clock')).not.toBeInTheDocument();
    unmountLogin();

    // 3. Register page (/register)
    mockPathname = '/register';
    const { unmount: unmountRegister } = render(<Header />);
    expect(screen.queryByTestId('realtime-clock')).not.toBeInTheDocument();
    unmountRegister();

    // 4. Portal routes (/resident and /admin): global top header & clock are completely removed
    mockPathname = '/resident';
    const { container: residentContainer, unmount: unmountResident } = render(<Header />);
    expect(residentContainer).toBeEmptyDOMElement();
    expect(screen.queryByTestId('realtime-clock')).not.toBeInTheDocument();
    unmountResident();

    mockPathname = '/admin/reports';
    const { container: adminContainer } = render(<Header />);
    expect(adminContainer).toBeEmptyDOMElement();
    expect(screen.queryByTestId('realtime-clock')).not.toBeInTheDocument();
  });
});
