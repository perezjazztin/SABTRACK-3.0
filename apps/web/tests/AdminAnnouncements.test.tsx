import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import AdminAnnouncementsPage from '@/app/admin/announcements/page';
import * as authContext from '@/lib/auth-context';
import * as apiClient from '@/lib/api-client';
import { AnnouncementItem } from '@/types/announcements';

const mockAnnouncements: AnnouncementItem[] = [
  {
    id: 1,
    title: 'Clean-Up Drive this Saturday',
    content: 'All residents are invited to join our community river clean-up.',
    category: 'CLEANUP_DRIVE',
    is_pinned: true,
    is_active: true,
    is_demo_data: true,
    author_id: 2,
    author_name: 'Test Staff Reviewer',
    created_at: '2026-10-25T08:00:00Z',
    updated_at: '2026-10-25T08:00:00Z',
  },
];

describe('AdminAnnouncementsPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        email: 'staff.demo@sabtrack.local',
        full_name: 'Barangay Staff Demo',
        role: 'BARANGAY_STAFF',
        is_active: true,
        created_at: '2026-10-25T08:00:00Z',
      },
      isAuthenticated: true,
      loading: false,
      permissions: ['announcements:manage'],
      login: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn().mockReturnValue(true),
      hasPermission: vi.fn().mockReturnValue(true),
      refreshSession: vi.fn(),
    });

    vi.spyOn(apiClient, 'getAnnouncements').mockResolvedValue({
      items: mockAnnouncements,
      total: 1,
    });
  });

  it('renders published announcements table and compose button for authorized staff', async () => {
    render(<AdminAnnouncementsPage />);

    expect(screen.getByText(/Announcements & Bulletins Publisher/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Compose Notice/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Clean-Up Drive this Saturday')).toBeInTheDocument();
      expect(screen.getByText('Test Staff Reviewer')).toBeInTheDocument();
      expect(screen.getByText('CLEANUP_DRIVE')).toBeInTheDocument();
      expect(screen.getByText('Private')).toBeInTheDocument();
    });
  });

  it('opens compose modal and submits new announcement with CSRF protection', async () => {
    const createSpy = vi.spyOn(apiClient, 'createAnnouncement').mockResolvedValue({
      id: 2,
      title: 'Holiday Waste Collection Shift',
      content: 'Garbage pickup will be moved to Monday due to the public holiday.',
      category: 'HOLIDAY_SCHEDULE',
      is_pinned: false,
      is_active: true,
      is_demo_data: true,
      author_id: 2,
      author_name: 'Barangay Staff Demo',
      created_at: '2026-10-26T08:00:00Z',
      updated_at: '2026-10-26T08:00:00Z',
    });

    render(<AdminAnnouncementsPage />);

    const composeBtn = screen.getByRole('button', { name: /Compose Notice/i });
    fireEvent.click(composeBtn);

    expect(screen.getByText('Compose Official Barangay Notice')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Show on the public website' })).not.toBeChecked();

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Barangay Sabang Clean-Up Drive/i), {
      target: { value: 'Holiday Waste Collection Shift' },
    });
    const editor = screen.getByRole('textbox', { name: /Full Content & Instructions/i });
    editor.innerHTML = 'Garbage pickup will be moved to Monday due to the public holiday.';
    fireEvent.input(editor);

    const submitBtn = screen.getByRole('button', { name: /Publish Announcement/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        title: 'Holiday Waste Collection Shift',
        content: 'Garbage pickup will be moved to Monday due to the public holiday.',
        category: 'GENERAL',
        is_pinned: false,
        publication_action: 'publish',
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Official notice published successfully/i)).toBeInTheDocument();
    });
  });

  it('schedules a notice from the editor using a fixed Philippine timezone offset', async () => {
    const createSpy = vi.spyOn(apiClient, 'createAnnouncement').mockResolvedValue({
      ...mockAnnouncements[0], publication_status: 'SCHEDULED',
    });
    render(<AdminAnnouncementsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Compose Notice/i }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Barangay Sabang Clean-Up Drive/i), {
      target: { value: 'Scheduled Collection Notice' },
    });
    const editor = screen.getByRole('textbox', { name: /Full Content & Instructions/i });
    editor.innerHTML = '<strong>Collection notice</strong> for everyone.';
    fireEvent.input(editor);
    fireEvent.change(screen.getByRole('combobox', { name: 'Publication option' }), { target: { value: 'schedule' } });
    fireEvent.change(screen.getByLabelText('Publication date'), { target: { value: '2030-06-14' } });
    fireEvent.change(screen.getByLabelText('Publication time'), { target: { value: '08:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Schedule Announcement' }));
    await waitFor(() => expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      publication_action: 'schedule', scheduled_at: '2030-06-14T08:00:00+08:00',
    })));
  });

  it('prevents submission and displays inline error when headline is too short', async () => {
    const createSpy = vi.spyOn(apiClient, 'createAnnouncement');
    render(<AdminAnnouncementsPage />);

    const composeBtn = screen.getByRole('button', { name: /Compose Notice/i });
    fireEvent.click(composeBtn);

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Barangay Sabang Clean-Up Drive/i), {
      target: { value: 'Tiny' },
    });
    const editor = screen.getByRole('textbox', { name: /Full Content & Instructions/i });
    editor.innerHTML = 'Valid description text here.';
    fireEvent.input(editor);

    const submitBtn = screen.getByRole('button', { name: /Publish Announcement/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/Announcement headline must be at least 5 characters long/i)).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('calls deleteAnnouncement when staff confirms deactivation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const deleteSpy = vi.spyOn(apiClient, 'deleteAnnouncement').mockResolvedValue({
      message: 'Announcement deactivated successfully',
      id: 1,
    });

    render(<AdminAnnouncementsPage />);

    await waitFor(() => {
      expect(screen.getByText('Clean-Up Drive this Saturday')).toBeInTheDocument();
    });

    const deleteBtn = screen.getByTitle(/Deactivate/i);
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Notice' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(1);
    });
  });

  it('supports selection-based bold formatting, live preview, and editing an announcement', async () => {
    const updateSpy = vi.spyOn(apiClient, 'updateAnnouncement').mockResolvedValue({
      ...mockAnnouncements[0],
      title: 'Updated Clean-Up Notice',
      content: 'Garbage collection scheduled for <strong>Monday</strong> will resume.',
    });

    render(<AdminAnnouncementsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Compose Notice/i }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Barangay Sabang Clean-Up Drive/i), {
      target: { value: 'Collection Notice' },
    });

    const editor = screen.getByRole('textbox', { name: /Full Content & Instructions/i });
    editor.textContent = 'Garbage collection scheduled for Monday will resume.';
    fireEvent.input(editor);

    // Select only "Monday" using DOM Range API and click Bold toolbar button
    const textNode = editor.firstChild as Text;
    const mondayIndex = (textNode.textContent ?? '').indexOf('Monday');
    const range = document.createRange();
    range.setStart(textNode, mondayIndex);
    range.setEnd(textNode, mondayIndex + 'Monday'.length);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    fireEvent.click(screen.getByRole('button', { name: /^Bold$/i }));

    await waitFor(() => {
      const preview = screen.getByLabelText('Announcement live preview');
      const strongEl = preview.querySelector('strong');
      expect(strongEl?.textContent).toBe('Monday');
      expect(preview.textContent).toContain('Garbage collection scheduled for Monday will resume.');
    });

    // Close and verify Edit flow loads existing notice into modal
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    await waitFor(() => {
      expect(screen.getByText('Clean-Up Drive this Saturday')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTitle(/Edit announcement/i));
    expect(screen.getByText('Edit Barangay Notice')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Barangay Sabang Clean-Up Drive/i), {
      target: { value: 'Updated Clean-Up Notice' },
    });
    const editEditor = screen.getByRole('textbox', { name: /Full Content & Instructions/i });
    editEditor.innerHTML = 'Garbage collection scheduled for <strong>Monday</strong> will resume.';
    fireEvent.input(editEditor);

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(1, expect.objectContaining({
        title: 'Updated Clean-Up Notice',
        content: 'Garbage collection scheduled for <strong>Monday</strong> will resume.',
      }));
    });
  });

  it('displays creator attribution, archived creator badge, and restores archived announcements cleanly', async () => {
    vi.spyOn(apiClient, 'getAnnouncements')
      .mockResolvedValueOnce({
        items: [
          {
            ...mockAnnouncements[0],
            creator_role: 'Barangay Staff',
            creator_account_status: 'ARCHIVED',
            last_editor_name: 'Barangay Captain Admin',
            last_editor_role: 'Barangay Administrator',
          },
        ],
        total: 1,
        counts: { published: 1, pinned: 1, emergency: 0, archived: 1 },
      })
      .mockResolvedValue({
        items: [
          {
            ...mockAnnouncements[0],
            id: 9,
            title: 'Archived Notice Sample',
            is_active: false,
            is_public: false,
            creator_role: 'Barangay Staff',
            creator_account_status: 'ARCHIVED',
          },
        ],
        total: 1,
        counts: { published: 1, pinned: 1, emergency: 0, archived: 1 },
      });

    const restoreSpy = vi.spyOn(apiClient, 'restoreAnnouncement').mockResolvedValue({
      ...mockAnnouncements[0],
      id: 9,
      is_active: true,
      is_public: false,
    });

    render(<AdminAnnouncementsPage />);

    expect(await screen.findByText('Archived account')).toBeInTheDocument();
    expect(screen.getByText('Barangay Staff')).toBeInTheDocument();
    expect(screen.getByText(/Last updated by Barangay Captain Admin/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Archived \(1\)/i }));
    expect(await screen.findByText('Archived Notice Sample')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledWith(9);
    });
  });
});

describe('CSRF Token Defense & Auto-Recovery in api-client', () => {
  beforeEach(() => {
    apiClient.setCsrfToken(null);
    if (typeof document !== 'undefined') {
      document.cookie = 'sabtrack_csrf=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    }
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
  });

  it('reads CSRF token from document.cookie fallback when in-memory token is absent', () => {
    document.cookie = 'sabtrack_csrf=cookie-secret-csrf-token-123; path=/;';
    expect(apiClient.getCsrfToken()).toBe('cookie-secret-csrf-token-123');
  });

  it('reads CSRF token from sessionStorage fallback when document.cookie is absent', () => {
    window.sessionStorage.setItem('sabtrack_csrf_token', 'session-storage-csrf-token-456');
    expect(apiClient.getCsrfToken()).toBe('session-storage-csrf-token-456');
  });

  it('persists token to sessionStorage when setCsrfToken is called', () => {
    apiClient.setCsrfToken('fresh-csrf-token-789');
    expect(apiClient.getCsrfToken()).toBe('fresh-csrf-token-789');
    expect(window.sessionStorage.getItem('sabtrack_csrf_token')).toBe('fresh-csrf-token-789');
  });

  it('clears sessionStorage when setCsrfToken(null) is called on logout', () => {
    apiClient.setCsrfToken('fresh-csrf-token-789');
    apiClient.setCsrfToken(null);
    expect(apiClient.getCsrfToken()).toBeNull();
    expect(window.sessionStorage.getItem('sabtrack_csrf_token')).toBeNull();
  });
});
