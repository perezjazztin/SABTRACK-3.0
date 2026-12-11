import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AnnouncementDetails, Announcements } from '@/components/public-services/Announcements';
import { CollectionSchedules } from '@/components/public-services/CollectionSchedules';
import * as api from '@/lib/api-client';
import type { PublicAnnouncement } from '@/types/public-services';

const announcement: PublicAnnouncement = {
  id: 42,
  title: 'Saturday cleanup',
  content: 'Bring gloves. Meet at the barangay hall for the full briefing.',
  category: 'CLEANUP_DRIVE',
  is_pinned: false,
  created_at: '2026-12-11T18:00:00Z',
};

describe('Public services', () => {
  afterEach(() => vi.restoreAllMocks());

  it('filters schedules and retains barangay-wide advisories when an area is selected', async () => {
    vi.spyOn(api, 'getPublicCollectionSchedules').mockResolvedValue({
      schedules: [
        { id: 1, area_id: 1, area_name: 'Purok One', day_of_week: 'MONDAY', waste_type: 'RECYCLABLE', start_time: '06:00 AM', end_time: '09:00 AM' },
        { id: 2, area_id: 2, area_name: 'Purok Two', day_of_week: 'FRIDAY', waste_type: 'BIODEGRADABLE', start_time: '07:00 AM', end_time: '11:00 AM' },
      ],
      advisories: [
        { id: 3, area_id: null, area_name: null, title: 'Holiday pickup cancelled', message: 'Pickup resumes next week.', advisory_type: 'HOLIDAY_SUSPENSION', effective_date: 'December 25' },
        { id: 4, area_id: 1, area_name: 'Purok One', title: 'Truck delayed', message: 'Expect a one-hour delay.', advisory_type: 'DELAY', effective_date: 'December 14' },
      ],
    });
    render(<CollectionSchedules />);
    expect(screen.getByRole('status', { name: 'Loading records' })).toBeInTheDocument();
    const area = await screen.findByLabelText('Service area');
    expect(area).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'Monday' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Friday' })).toBeInTheDocument();
    fireEvent.change(area, { target: { value: '2' } });
    expect(screen.queryByRole('heading', { name: 'Monday' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Friday' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Truck delayed' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Holiday pickup cancelled' })).toBeInTheDocument();
  });

  it('shows urgent notices and formats publication dates in Manila time', async () => {
    vi.spyOn(api, 'getPublicAnnouncementPage').mockResolvedValue({
      items: [announcement, { ...announcement, id: 43, title: 'Storm warning', content: 'Collection paused.', category: 'EMERGENCY' }],
      total: 2,
    });
    render(<Announcements />);
    expect(await screen.findByRole('heading', { name: 'Urgent and featured notices' })).toBeInTheDocument();
    expect(screen.getByLabelText('Category')).toHaveValue('');
    expect(screen.getByLabelText('Search announcements')).toHaveValue('');
    expect(screen.getAllByText('December 12, 2026', { selector: 'time' })).toHaveLength(2);
  });

  it('combines announcement search and category and provides a direct detail link', async () => {
    vi.spyOn(api, 'getPublicAnnouncementPage').mockImplementation(async ({ category }) => category
      ? { items: [], total: 0 }
      : { items: [announcement], total: 1 });
    render(<Announcements />);
    await screen.findByRole('heading', { name: 'Saturday cleanup' });
    fireEvent.change(screen.getByLabelText('Search announcements'), { target: { value: 'Gloves' } });
    expect(screen.getByRole('link', { name: 'Read full notice: Saturday cleanup' })).toHaveAttribute('href', '/announcements/42');
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'EMERGENCY' } });
    expect(await screen.findByText('No announcements match your search or category.')).toBeInTheDocument();
  });

  it('loads full details and drops withdrawn content when the page refreshes its data', async () => {
    vi.spyOn(api, 'getPublicAnnouncement')
      .mockResolvedValueOnce(announcement)
      .mockRejectedValue(new api.ApiClientError('Announcement not found.', 404));
    render(<AnnouncementDetails id="42" />);
    expect(await screen.findByText(announcement.content)).toBeInTheDocument();
    fireEvent.focus(window);
    expect(await screen.findByText(/announcement is no longer available/)).toBeInTheDocument();
    expect(screen.queryByText(announcement.content)).not.toBeInTheDocument();
  });

  it('offers a retry after a connection error and shows the empty feed after recovery', async () => {
    const request = vi.spyOn(api, 'getPublicAnnouncementPage')
      .mockRejectedValueOnce(new api.ApiClientError('Offline', 0))
      .mockResolvedValue({ items: [], total: 0 });
    render(<Announcements />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach SABTRACK');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No public announcements are available yet.')).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('shows a service error without exposing the backend message', async () => {
    vi.spyOn(api, 'getPublicCollectionSchedules')
      .mockRejectedValue(new api.ApiClientError('Private database exception', 503));
    render(<CollectionSchedules />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Public information is temporarily unavailable.');
    expect(screen.queryByText(/Private database exception/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('distinguishes a schedule feed with no public records from a connection failure', async () => {
    vi.spyOn(api, 'getPublicCollectionSchedules').mockResolvedValue({ schedules: [], advisories: [] });
    render(<CollectionSchedules />);
    expect(await screen.findByText('No public collection schedules are available yet.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
