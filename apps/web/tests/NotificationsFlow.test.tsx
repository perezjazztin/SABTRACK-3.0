import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import ResidentLayout from '@/app/resident/layout';
import ResidentAnnouncementsPage from '@/app/resident/announcements/page';
import { MarkAllReadButton, UnreadDotPill } from '@/components/dashboard/UnreadControls';
import { NotificationSummary } from '@/types/notifications';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/resident/announcements',
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

describe('Dynamic Notification Badge & Read/Unread Flow', () => {
  let currentSummary: NotificationSummary;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();

    currentSummary = {
      total_unread: 3,
      module_counts: { announcements: 3 },
      sub_counts: {
        'announcements:CLEANUP_DRIVE': 2,
        'announcements:EMERGENCY': 1,
      },
      unread_entities: {
        announcement: ['101', '102', '103'],
      },
    };

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 55,
        email: 'resident@sabtrack.local',
        full_name: 'Maria Clara',
        role: 'RESIDENT',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      permissions: [],
      error: null,
      loading: false,
      isAuthenticated: true,
      hasRole: () => true,
      hasPermission: () => true,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      refreshSession: vi.fn(),
    });

    vi.spyOn(apiClient, 'getAnnouncements').mockResolvedValue({
      items: [
        {
          id: 101,
          title: 'Coastal Clean-up Saturday',
          content: 'Join Purok 1 clean-up at 6 AM.',
          category: 'CLEANUP_DRIVE',
          is_pinned: false,
          author_name: 'Captain Santos',
          created_at: '2026-12-01T08:00:00Z',
        },
        {
          id: 102,
          title: 'Riverbank Segregation Drive',
          content: 'Bring recyclables to the covered court.',
          category: 'CLEANUP_DRIVE',
          is_pinned: false,
          author_name: 'Captain Santos',
          created_at: '2026-12-01T09:00:00Z',
        },
        {
          id: 103,
          title: 'Typhoon Collection Shift',
          content: 'Collection delayed by 2 hours.',
          category: 'EMERGENCY',
          is_pinned: false,
          author_name: 'Captain Santos',
          created_at: '2026-12-01T10:00:00Z',
        },
      ],
      total: 3,
    });

    vi.spyOn(apiClient, 'getNotificationSummary').mockImplementation(async () => currentSummary);

    vi.spyOn(apiClient, 'markNotificationsRead').mockImplementation(async (payload) => {
      const entityId = String(payload.entity_id ?? '');
      const remaining = (currentSummary.unread_entities.announcement ?? []).filter(
        (id) => id !== entityId
      );
      const cleanupRemaining = remaining.filter((id) => id === '101' || id === '102').length;
      const emergencyRemaining = remaining.filter((id) => id === '103').length;

      currentSummary = {
        total_unread: remaining.length,
        module_counts: remaining.length > 0 ? { announcements: remaining.length } : {},
        sub_counts: {
          ...(cleanupRemaining > 0 ? { 'announcements:CLEANUP_DRIVE': cleanupRemaining } : {}),
          ...(emergencyRemaining > 0 ? { 'announcements:EMERGENCY': emergencyRemaining } : {}),
        },
        unread_entities: remaining.length > 0 ? { announcement: remaining } : {},
      };
      return { marked_count: 1, summary: currentSummary };
    });

    vi.spyOn(apiClient, 'markAllNotificationsRead').mockImplementation(async () => {
      currentSummary = {
        total_unread: 0,
        module_counts: {},
        sub_counts: {},
        unread_entities: {},
      };
      return { marked_count: 2, summary: currentSummary };
    });
  });

  it('decrements unread count on intentional read without auto-clearing or double-decrementing, and hides badges at zero', async () => {
    render(
      <ResidentLayout>
        <ResidentAnnouncementsPage />
      </ResidentLayout>
    );

    const nav = screen.getByRole('navigation', { name: /Resident Portal Navigation/i });

    // 1. Navigating to Announcements shows 3 unread notices without auto-marking them read
    await waitFor(() => {
      expect(within(nav).getAllByText('3').length).toBeGreaterThan(0);
      expect(screen.getByText('Coastal Clean-up Saturday')).toBeInTheDocument();
      expect(screen.getAllByText('New')).toHaveLength(3);
    });
    expect(apiClient.markNotificationsRead).not.toHaveBeenCalled();

    // Record count pill remains independent
    expect(screen.getByText('3 notices')).toBeInTheDocument();

    // 2. Resident reads 1 announcement -> count drops from 3 to 2
    const readButtons = screen.getAllByRole('button', { name: 'Read notice' });
    fireEvent.click(readButtons[0]);

    await waitFor(() => {
      expect(apiClient.markNotificationsRead).toHaveBeenCalledTimes(1);
      expect(apiClient.markNotificationsRead).toHaveBeenCalledWith({
        entity_type: 'announcement',
        entity_id: '101',
      });
      expect(within(nav).getAllByText('2').length).toBeGreaterThan(0);
      expect(screen.getAllByText('New')).toHaveLength(2);
    });

    // Record count still reports 3 total notices
    expect(screen.getByText('3 notices')).toBeInTheDocument();

    // Close modal & re-open the same notice -> must NOT call markNotificationsRead again
    fireEvent.click(screen.getByRole('button', { name: 'Close notice' }));
    const viewButtons = screen.getAllByRole('button', { name: 'View notice' });
    fireEvent.click(viewButtons[0]);
    expect(apiClient.markNotificationsRead).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close notice' }));

    // 3. Mark all remaining unread notices as read -> badge disappears at 0
    const markAllBtn = screen.getByRole('button', { name: /Mark all as read \(2\)/i });
    fireEvent.click(markAllBtn);

    await waitFor(() => {
      expect(apiClient.markAllNotificationsRead).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('button', { name: /Mark all as read/i })).not.toBeInTheDocument();
      expect(screen.queryByText('New')).not.toBeInTheDocument();
      expect(within(nav).queryByText('2')).not.toBeInTheDocument();
      expect(within(nav).queryByText('3')).not.toBeInTheDocument();
    });

    // Underlying notices remain intact
    expect(screen.getByText('3 notices')).toBeInTheDocument();
  });

  it('renders standalone UnreadDotPill and hides MarkAllReadButton outside NotificationProvider when count is zero', () => {
    render(
      <div>
        <UnreadDotPill label="Updated" />
        <MarkAllReadButton module="reports" />
      </div>
    );

    expect(screen.getByText('Updated')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark all as read/i })).not.toBeInTheDocument();
  });
});
