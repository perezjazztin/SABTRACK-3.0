import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import ResidentReportsPage from '@/app/resident/reports/page';
import * as apiClient from '@/lib/api-client';
import { WasteReport } from '@/types/reports';

vi.mock('@/lib/use-realtime-sync', () => ({
  useRealtimeSync: vi.fn(),
}));

const mockReports: WasteReport[] = [
  {
    id: 1,
    resident_id: 10,
    resident_name: 'Faith Valencia',
    category: 'UNCOLLECTED_GARBAGE',
    title: 'Uncollected Bags on Corner',
    description: 'Three large bags sitting on the street corner since yesterday morning.',
    location_text: 'Sitio Sampaguita, corner Main St',
    area_id: 1,
    area_name: 'Purok 1',
    latitude: null,
    longitude: null,
    photo_url: '/api/v1/uploads/demo-report-sample.jpg',
    status: 'SUBMITTED',
    can_edit: true,
    admin_notes: null,
    is_demo_data: true,
    created_at: '2026-10-25T08:00:00Z',
    updated_at: '2026-10-25T08:00:00Z',
    status_history: [
      {
        id: 1,
        previous_status: null,
        new_status: 'SUBMITTED',
        changed_by_name: 'Faith Valencia',
        changed_by_role: 'RESIDENT',
        remarks: 'Report initially submitted by resident.',
        created_at: '2026-10-25T08:00:00Z',
      },
    ],
  },
];

describe('ResidentReportsPage Mandatory Photo Upload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(apiClient, 'getMyReports').mockResolvedValue({
      items: mockReports,
      total: mockReports.length,
    });
  });

  it('renders submitted reports and displays attached photo link', async () => {
    render(<ResidentReportsPage />);

    await waitFor(() => {
      expect(screen.getByText('Uncollected Bags on Corner')).toBeInTheDocument();
      expect(screen.getByText('Sample evidence')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'View evidence photo for report #1' }).length).toBeGreaterThan(0);
    });
    fireEvent.error(screen.getByAltText('Photo evidence for report #1'));
    expect(screen.getByRole('img', { name: 'Evidence photo unavailable' })).toBeInTheDocument();
  });

  it('opens the existing form prefilled and keeps the current evidence when saving an edit', async () => {
    const save = vi.spyOn(apiClient, 'editReport').mockResolvedValue({ ...mockReports[0], title: 'Corrected report title' });
    render(<ResidentReportsPage />);
    fireEvent.click(await screen.findByLabelText('Actions for report #1'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit report' }));
    const title = screen.getByLabelText(/Report title/i);
    expect(title).toHaveValue(mockReports[0].title);
    expect(screen.getByLabelText(/Location \/ sitio/i)).toHaveValue(mockReports[0].location_text);
    fireEvent.change(title, { target: { value: 'Corrected report title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save report changes' }));
    expect(await screen.findByText('Report #1 updated.')).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith(1, expect.objectContaining({ title: 'Corrected report title', photo_url: undefined }));
  });

  it('requires withdrawal confirmation and removes the report after the server accepts it', async () => {
    const withdraw = vi.spyOn(apiClient, 'changeReportDisposition').mockResolvedValue({ ...mockReports[0], disposition: 'WITHDRAWN', can_edit: false });
    render(<ResidentReportsPage />);
    fireEvent.click(await screen.findByLabelText('Actions for report #1'));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    const dialog = screen.getByRole('dialog', { name: 'Withdraw report' });
    expect(withdraw).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'DUPLICATE' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Withdraw report' }));
    expect(await screen.findByText('Report #1 withdrawn.')).toBeInTheDocument();
    expect(withdraw).toHaveBeenCalledWith(1, 'withdraw', expect.objectContaining({ reason: 'DUPLICATE' }));
    expect(screen.queryByLabelText('Actions for report #1')).not.toBeInTheDocument();
  });

  it('opens interactive photo zoom modal when View Full Photo is clicked', async () => {
    render(<ResidentReportsPage />);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'View evidence photo for report #1' }).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'View evidence photo for report #1' })[0]);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getAllByText('Uncollected Bags on Corner').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/Report #1 Evidence Photo.*Illustrative demo image/)).toBeInTheDocument();
      expect(screen.getByText('100%')).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog');

    // Zooming in works in the modal
    const zoomInBtn = within(dialog).getByRole('button', { name: /Zoom In/i });
    fireEvent.click(zoomInBtn);
    expect(within(dialog).getByText('150%')).toBeInTheDocument();

    // Closing the modal
    const closeBtn = within(dialog).getByRole('button', { name: /Close photo viewer/i });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('opens submission form and indicates that photo evidence is required', async () => {
    render(<ResidentReportsPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New report' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'New report' }));

    expect(screen.getByRole('heading', { name: 'New waste report' })).toBeInTheDocument();
    expect(screen.getByText(/Photo evidence \*/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Kinakailangan ang larawan bilang patunay ng insidente bago ma-submit/i)
    ).toBeInTheDocument();

    // Submit button should be disabled when no photo has been attached
    const submitBtn = screen.getByRole('button', { name: /Submit report/i });
    expect(submitBtn).toBeDisabled();
  });

  it('allows submission when photo is uploaded and validates required fields', async () => {
    const createdReport: WasteReport = {
      id: 2,
      resident_id: 10,
      resident_name: 'Faith Valencia',
      category: 'ILLEGAL_DUMPING',
      title: 'Dumping near creek bed',
      description: 'Multiple sacks of commercial debris left overnight near the bridge.',
      location_text: 'Bridge, Purok 2',
      area_id: 2,
      area_name: 'Purok 2',
      latitude: null,
      longitude: null,
      photo_url: '/api/v1/uploads/evidence-photo-999.jpg',
      status: 'SUBMITTED',
      admin_notes: null,
      is_demo_data: true,
      created_at: '2026-10-26T09:00:00Z',
      updated_at: '2026-10-26T09:00:00Z',
      status_history: [],
    };

    const createSpy = vi.spyOn(apiClient, 'createReport').mockResolvedValueOnce(createdReport);
    vi.spyOn(apiClient, 'uploadEvidencePhoto').mockResolvedValueOnce({
      file_url: '/api/v1/uploads/evidence-photo-999.jpg',
      filename: 'evidence-photo-999.jpg',
    });

    const { container } = render(<ResidentReportsPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'New report' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'New report' }));

    // Fill textual fields
    fireEvent.change(screen.getByLabelText(/Location \/ sitio \/ landmark/i), {
      target: { value: 'Bridge, Purok 2' },
    });
    fireEvent.change(screen.getByLabelText(/Report title/i), {
      target: { value: 'Dumping near creek bed' },
    });
    fireEvent.change(screen.getByLabelText('Details *'), {
      target: { value: 'Multiple sacks of commercial debris left overnight near the bridge.' },
    });
    // Upload file
    const file = new File(['dummy-image-bytes'], 'creek-dumping.jpg', { type: 'image/jpeg' });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/Photo Uploaded & Sanitized/i)).toBeInTheDocument();
    });

    // Submit button should now be enabled
    const submitBtn = screen.getByRole('button', { name: /Submit report/i });
    expect(submitBtn).not.toBeDisabled();

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        category: 'UNCOLLECTED_GARBAGE',
        title: 'Dumping near creek bed',
        description: 'Multiple sacks of commercial debris left overnight near the bridge.',
        location_text: 'Bridge, Purok 2',
        photo_url: '/api/v1/uploads/evidence-photo-999.jpg',
      });
      expect(
        screen.getByText(/Your report was successfully submitted to Barangay Sabang officials!/i)
      ).toBeInTheDocument();
    });
  });
});
