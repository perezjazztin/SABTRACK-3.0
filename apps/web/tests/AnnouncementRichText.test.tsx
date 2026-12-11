import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RichTextContent } from '@/components/announcements/RichTextContent';
import LoginPage from '@/app/login/page';
import ResidentAnnouncementsPage from '@/app/resident/announcements/page';
import * as apiClient from '@/lib/api-client';
import * as authContext from '@/lib/auth-context';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe('RichTextContent XSS safety & formatting', () => {
  it('renders allowed bold, italic, underline, and lists while neutralizing scripts and event handlers', () => {
    const { container } = render(
      <RichTextContent
        content={
          '<p>Collection on <strong onclick="alert(1)">Monday</strong> is <em>shifted</em> and <u>confirmed</u>.</p>' +
          '<ul><li>Segregate organics</li></ul>' +
          '<script>alert("xss")</script><img src="x" onerror="alert(2)" />' +
          '<a href="javascript:alert(3)">Unsafe Link</a>'
        }
      />,
    );

    expect(container.querySelector('strong')?.textContent).toBe('Monday');
    expect(container.querySelector('strong')?.getAttribute('onclick')).toBeNull();
    expect(container.querySelector('em')?.textContent).toBe('shifted');
    expect(container.querySelector('u')?.textContent).toBe('confirmed');
    expect(container.querySelectorAll('ul li')).toHaveLength(1);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).not.toContain('alert("xss")');
    expect(container.textContent).toContain('Unsafe Link');
  });
});

describe('Authentication page announcement isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: null,
      permissions: [],
      loading: false,
      error: null,
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('keeps LoginPage free of announcement banners and avoids fetching public announcements', () => {
    const publicAnnouncementSpy = vi.spyOn(apiClient, 'getPublicAnnouncements');
    const publicAnnouncementPageSpy = vi.spyOn(apiClient, 'getPublicAnnouncementPage');

    const { container } = render(<LoginPage />);

    expect(screen.getByRole('heading', { name: /Welcome back/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Account Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Sign In$/i })).toBeInTheDocument();

    expect(publicAnnouncementSpy).not.toHaveBeenCalled();
    expect(publicAnnouncementPageSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Urgent Advisory/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Important Notice/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Read full notice/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /All public announcements/i })).not.toBeInTheDocument();
    expect(container.querySelectorAll('aside')).toHaveLength(1); // Only AuthShell brand aside
  });
});

describe('ResidentAnnouncementsPage Urgent Advisory & Rich Formatting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 5,
        email: 'resident@sabtrack.local',
        full_name: 'Juan Dela Cruz',
        role: 'RESIDENT',
        is_active: true,
        created_at: '2026-10-01T00:00:00Z',
      },
      isAuthenticated: true,
      loading: false,
      permissions: ['announcements:view'],
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn().mockReturnValue(true),
      refreshSession: vi.fn(),
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('renders urgent red-flag badge and formatted bold content cleanly', async () => {
    vi.spyOn(apiClient, 'getAnnouncements').mockResolvedValue({
      items: [
        {
          id: 12,
          title: 'Hazardous Flood Advisory',
          content: '<p>Please keep bins secured on <strong>Monday</strong> due to rising water.</p>',
          category: 'EMERGENCY',
          is_pinned: false,
          is_active: true,
          is_public: true,
          is_demo_data: true,
          author_id: 2,
          author_name: 'Barangay Secretary',
          created_at: '2026-12-11T08:00:00Z',
          updated_at: '2026-12-11T08:00:00Z',
        },
      ],
      total: 1,
    });

    render(<ResidentAnnouncementsPage />);

    expect(await screen.findByText('Urgent Advisory')).toBeInTheDocument();
    expect(screen.getByText('Hazardous Flood Advisory')).toBeInTheDocument();
    expect(screen.getByText('Monday').tagName).toBe('STRONG');
  });
});
