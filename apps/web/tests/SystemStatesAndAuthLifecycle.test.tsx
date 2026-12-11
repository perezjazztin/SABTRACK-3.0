import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import LoginPage from '@/app/login/page';
import GlobalError from '@/app/global-error';
import StaffPortalError from '@/app/staff/error';
import {
  EmptyState,
  NotFoundState,
  PortalNavigationSkeleton,
  SkeletonAnalyticsWorkspace,
  SkeletonCardList,
  SkeletonKpiGrid,
  SkeletonProfileWorkspace,
  SkeletonSchedulesWorkspace,
  SkeletonTableRows,
  SystemErrorState,
} from '@/components/ui/SystemStates';
import * as authContext from '@/lib/auth-context';
import type { User } from '@/types/auth';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockPrefetch = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    refresh: vi.fn(),
    prefetch: mockPrefetch,
  }),
  usePathname: () => '/login',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/verification/FaceCaptureModal', () => ({
  default: () => null,
}));

function buildAuthMock(overrides: Partial<ReturnType<typeof authContext.useAuth>> = {}) {
  return {
    user: null,
    permissions: [],
    loading: false,
    isLoggingOut: false,
    sessionExpired: false,
    authStatus: 'unauthenticated' as const,
    error: null,
    isAuthenticated: false,
    login: vi.fn(),
    loginWithFace: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    hasPermission: vi.fn(() => false),
    hasRole: vi.fn(() => false),
    refreshSession: vi.fn(),
    ...overrides,
  };
}

describe('SystemStates & Auth Lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
  });

  describe('ProtectedRoute lifecycle differentiation', () => {
    it('renders PortalNavigationSkeleton while loading without flashing Authentication Required', () => {
      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({ loading: true, authStatus: 'loading' })
      );

      render(
        <ProtectedRoute
          loadingMode="portal"
          moduleName="Collection Schedules"
          requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
        >
          <div>Protected Content</div>
        </ProtectedRoute>
      );

      expect(screen.getByRole('status', { name: /Loading Collection Schedules/i })).toBeInTheDocument();
      expect(screen.queryByText(/Authentication Required/i)).not.toBeInTheDocument();
      expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
    });

    it('renders signing-out feedback during logout without flashing Authentication Required', () => {
      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({ loading: false, isLoggingOut: true, authStatus: 'logging_out' })
      );

      render(
        <ProtectedRoute moduleName="Resident Dashboard" requiredRole="RESIDENT">
          <div>Protected Content</div>
        </ProtectedRoute>
      );

      expect(screen.getByRole('status')).toHaveTextContent(/Signing out securely/i);
      expect(screen.queryByText(/Authentication Required/i)).not.toBeInTheDocument();
      expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
    });

    it('renders session_expired notice when sessionExpired is true', () => {
      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({
          loading: false,
          isAuthenticated: false,
          sessionExpired: true,
          authStatus: 'session_expired',
        })
      );

      render(
        <ProtectedRoute moduleName="Barangay Analytics" requiredRole="BARANGAY_ADMIN">
          <div>Protected Content</div>
        </ProtectedRoute>
      );

      expect(screen.getByText(/Your session has expired/i)).toBeInTheDocument();
      const loginLink = screen.getByRole('link', { name: /Sign in to Your Account/i });
      expect(loginLink).toHaveAttribute('href', '/login?expired=1');
    });

    it('renders Authentication Required when unauthenticated without prior session', () => {
      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({
          loading: false,
          isAuthenticated: false,
          sessionExpired: false,
          authStatus: 'unauthenticated',
        })
      );

      render(
        <ProtectedRoute moduleName="Resident Reports" requiredRole="RESIDENT">
          <div>Protected Content</div>
        </ProtectedRoute>
      );

      expect(screen.getByText(/Authentication Required/i)).toBeInTheDocument();
      const loginLink = screen.getByRole('link', { name: /Sign in to Your Account/i });
      expect(loginLink).toHaveAttribute('href', '/login');
    });

    it('renders 403 role and capability guards cleanly with portal return links', () => {
      const residentUser: User = {
        id: 1,
        email: 'resident@sabtrack.local',
        full_name: 'Resident Test',
        role: 'RESIDENT',
        is_active: true,
        area_id: 1,
        created_at: '2026-01-01T00:00:00Z',
      };

      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({
          user: residentUser,
          isAuthenticated: true,
          authStatus: 'authenticated',
          hasRole: () => false,
        })
      );

      const { rerender } = render(
        <ProtectedRoute requiredRole="BARANGAY_ADMIN" moduleName="User Accounts">
          <div>Admin Only</div>
        </ProtectedRoute>
      );

      expect(screen.getByText(/403 — Access Forbidden/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Return to Authorized Portal/i })).toHaveAttribute(
        'href',
        '/resident'
      );

      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({
          user: { ...residentUser, role: 'BARANGAY_STAFF', email: 'staff@sabtrack.local' },
          isAuthenticated: true,
          authStatus: 'authenticated',
          hasRole: () => true,
          hasPermission: () => false,
        })
      );

      rerender(
        <ProtectedRoute
          requiredRole={['BARANGAY_STAFF', 'BARANGAY_ADMIN']}
          requiredPermission="analytics:read"
          moduleName="Business Analytics"
        >
          <div>Analytics Only</div>
        </ProtectedRoute>
      );

      expect(screen.getByText(/403 — Missing Permission/i)).toBeInTheDocument();
      expect(screen.queryByText('analytics:read')).not.toBeInTheDocument();
      expect(screen.getByText('Business Analytics')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Return to Authorized Dashboard/i })).toHaveAttribute(
        'href',
        '/staff'
      );
    });

    it('offers session recovery without redirecting or rendering protected content when verification is unavailable', () => {
      const refreshSession = vi.fn();
      vi.spyOn(authContext, 'useAuth').mockReturnValue(buildAuthMock({
        authStatus: 'unavailable',
        refreshSession,
      }));
      render(<ProtectedRoute requiredRole="RESIDENT"><div>Protected content</div></ProtectedRoute>);
      expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/could not verify your session/i);
      expect(mockReplace).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
      expect(refreshSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('LoginPage session handoff & redirect safety', () => {
    it('waits until session verification finishes before auto-redirecting', () => {
      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({ loading: true, authStatus: 'loading' })
      );

      render(<LoginPage />);

      expect(mockPush).not.toHaveBeenCalled();
      expect(mockPrefetch).not.toHaveBeenCalled();
      expect(screen.queryByText(/Opening Barangay Operations/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Opening Resident Environmental/i)).not.toBeInTheDocument();
    });

    it('shows branded workspace handoff and calls router.push once for authenticated admin', () => {
      const adminUser: User = {
        id: 2,
        email: 'admin@sabtrack.local',
        full_name: 'Admin User',
        role: 'BARANGAY_ADMIN',
        is_active: true,
        area_id: null,
        created_at: '2026-01-01T00:00:00Z',
      };

      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({
          user: adminUser,
          isAuthenticated: true,
          loading: false,
          authStatus: 'authenticated',
        })
      );

      const { rerender } = render(<LoginPage />);

      expect(screen.getByText(/Session verified/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Opening Barangay Operations & Governance Portal/i)
      ).toBeInTheDocument();
      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/admin');

      // Re-rendering in the same state does not trigger duplicate redirects
      rerender(<LoginPage />);
      expect(mockPush).toHaveBeenCalledTimes(1);
    });

    it('displays session expiration notice when ?expired=1 query param is present', () => {
      window.history.replaceState({}, '', '/login?expired=1');
      vi.spyOn(authContext, 'useAuth').mockReturnValue(
        buildAuthMock({ loading: false, isAuthenticated: false })
      );

      render(<LoginPage />);

      expect(
        screen.getByText(/Your previous session ended for security\. Please sign in again to continue\./i)
      ).toBeInTheDocument();
    });
  });

  describe('Reusable error, 404, empty, and skeleton components', () => {
    it('renders the global fallback without providers or private diagnostics', () => {
      const markup = renderToStaticMarkup(<GlobalError error={new Error('/internal/private/diagnostic')} />);
      expect(markup).toContain('<html');
      expect(markup).toContain('Unexpected system error');
      expect(markup).toContain('href="/"');
      expect(markup).not.toContain('/internal/private/diagnostic');
    });

    it('uses the App Router retry and offers staff dashboard recovery', () => {
      const retry = vi.fn();
      const reset = vi.fn();
      render(<StaffPortalError error={new Error('private diagnostic')} retry={retry} reset={reset} />);
      expect(screen.getByRole('link', { name: /Return to Overview/i })).toHaveAttribute('href', '/staff');
      expect(screen.queryByText('private diagnostic')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
      expect(retry).toHaveBeenCalledTimes(1);
      expect(reset).not.toHaveBeenCalled();
    });
    it('renders SystemErrorState with alert semantics and working retry handler', () => {
      const onRetry = vi.fn();
      render(
        <SystemErrorState
          code="503"
          kind="network"
          title="Backend connection timed out"
          message="Could not reach the Barangay API."
          onRetry={onRetry}
          homeHref="/admin"
          homeLabel="Return to Overview"
        />
      );

      expect(screen.getByRole('alert')).toHaveTextContent('Status 503');
      expect(screen.getByText('Backend connection timed out')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('link', { name: /Return to Overview/i })).toHaveAttribute('href', '/admin');
    });

    it('renders NotFoundState, EmptyState, and domain skeleton layouts accessibly', () => {
      const { container } = render(
        <div>
          <NotFoundState homeHref="/" portalHref="/resident" />
          <EmptyState
            title="No claims found"
            description="Submit a barangay clean-up proof to earn points."
            action={<button type="button">Submit Claim</button>}
          />
          <PortalNavigationSkeleton mode="content" label="Loading modules..." />
          <SkeletonKpiGrid columns={4} />
          <SkeletonCardList count={2} columns={2} />
          <SkeletonTableRows rows={3} columns={4} />
          <SkeletonSchedulesWorkspace />
          <SkeletonAnalyticsWorkspace />
          <SkeletonProfileWorkspace />
        </div>
      );

      expect(screen.getByText(/404 • Page Not Found/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Return to Portal/i })).toHaveAttribute('href', '/resident');
      expect(screen.getByText('No claims found')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Submit Claim/i })).toBeInTheDocument();
      expect(container.querySelectorAll('[role="status"]').length).toBeGreaterThanOrEqual(6);
    });
  });
});
