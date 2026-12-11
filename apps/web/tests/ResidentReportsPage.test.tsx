import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import ResidentReportsPage from '@/app/resident/reports/page';
import * as apiClient from '@/lib/api-client';
import * as authContext from '@/lib/auth-context';
import { OTHER_SABANG_LOCATION } from '@/lib/sabang-locations';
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
    incident_location: 'Monte Claro',
    location_text: 'Block 5, beside the basketball court',
    area_id: 3,
    area_name: 'Sector 2 (Tuesday & Friday)',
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
    window.localStorage.clear();
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue(null);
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
    expect(screen.getByLabelText(/Incident street or subdivision/i)).toHaveValue('Monte Claro');
    expect(screen.getByLabelText(/Specific location \/ landmark/i)).toHaveValue(mockReports[0].location_text);
    fireEvent.change(title, { target: { value: 'Corrected report title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save report changes' }));
    expect(await screen.findByText('Report #1 updated.')).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith(1, expect.objectContaining({
      title: 'Corrected report title',
      incident_location: 'Monte Claro',
      location_text: mockReports[0].location_text,
      photo_url: undefined,
    }));
  });

  it('requires withdrawal confirmation and removes the report after the server accepts it', async () => {
    const withdraw = vi.spyOn(apiClient, 'changeReportDisposition').mockImplementation(async () => {
      const items = mockReports.slice(1);
      vi.mocked(apiClient.getMyReports).mockResolvedValue({ items, total: items.length });
      return { ...mockReports[0], disposition: 'WITHDRAWN', can_edit: false };
    });
    render(<ResidentReportsPage />);
    fireEvent.click(await screen.findByLabelText('Actions for report #1'));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }));
    const dialog = screen.getByRole('dialog', { name: 'Withdraw report' });
    expect(withdraw).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'DUPLICATE' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Withdraw report' }));
    expect(await screen.findByText('Report #1 withdrawn.')).toBeInTheDocument();
    expect(withdraw).toHaveBeenCalledWith(1, 'withdraw', expect.objectContaining({ reason: 'DUPLICATE' }));
    await waitFor(() => expect(screen.queryByLabelText('Actions for report #1')).not.toBeInTheDocument());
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

    // Fill structured location and textual fields
    fireEvent.change(screen.getByLabelText(/Incident street or subdivision/i), {
      target: { value: 'Monte Claro' },
    });
    fireEvent.change(screen.getByLabelText(/Specific location \/ landmark/i), {
      target: { value: 'Block 5, beside the basketball court' },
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
        incident_location: 'Monte Claro',
        location_text: 'Block 5, beside the basketball court',
        photo_url: '/api/v1/uploads/evidence-photo-999.jpg',
      });
      expect(
        screen.getByText(/Your report was successfully submitted to Barangay Sabang officials!/i)
      ).toBeInTheDocument();
    });
  });

  it('preselects saved residential area, requires specific location, and lets resident report in another area', async () => {
    window.localStorage.setItem(
      'sabtrack_resident_profile_prefs:10',
      JSON.stringify({ streetAddress: 'Block 5, Monte Claro' })
    );
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue({
      user: {
        id: 10,
        email: 'resident@sabtrack.test',
        full_name: 'Faith Valencia',
        role: 'RESIDENT',
        area_id: 3,
        is_active: true,
        created_at: '2026-10-01T00:00:00Z',
      },
      permissions: [],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasPermission: vi.fn(),
      hasRole: vi.fn(),
      refreshSession: vi.fn(),
    });
    vi.spyOn(apiClient, 'uploadEvidencePhoto').mockResolvedValue({
      file_url: '/api/v1/uploads/evidence-photo-101.jpg',
      filename: 'evidence-photo-101.jpg',
    });
    const createSpy = vi.spyOn(apiClient, 'createReport').mockResolvedValueOnce({
      ...mockReports[0],
      id: 3,
      incident_location: 'General Luna St.',
      area_id: 1,
      area_name: 'General Luna St.',
      location_text: 'Beside the public waiting shed',
    });

    const { container } = render(<ResidentReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'New report' }));

    const dropdown = screen.getByLabelText(/Incident street or subdivision/i) as HTMLSelectElement;
    expect(dropdown.value).toBe('Monte Claro');
    expect(screen.getByText(/Preselected from your saved area\./i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Specific location \/ landmark/i)).toHaveValue('');
    expect(screen.queryByRole('option', { name: /All Barangay Sabang/i })).not.toBeInTheDocument();

    // Attach photo, enter title/details, leave specific location whitespace -> rejected
    fireEvent.change(screen.getByLabelText(/Report title/i), { target: { value: 'Overflow at shed' } });
    fireEvent.change(screen.getByLabelText('Details *'), { target: { value: 'Garbage bags piled beside public shed.' } });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [new File(['img'], 'shed.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByText(/Photo Uploaded & Sanitized/i)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Specific location \/ landmark/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit report/i }));
    expect(await screen.findAllByText('Please specify the exact location or nearby landmark of the incident.')).toBeTruthy();
    expect(createSpy).not.toHaveBeenCalled();

    // Switch to another Barangay Sabang street and fill specific landmark
    fireEvent.change(dropdown, { target: { value: 'General Luna St.' } });
    expect(screen.getByText(/your registered residential area will not change/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Specific location \/ landmark/i), {
      target: { value: 'Beside the public waiting shed' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit report/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        category: 'UNCOLLECTED_GARBAGE',
        title: 'Overflow at shed',
        description: 'Garbage bags piled beside public shed.',
        incident_location: 'General Luna St.',
        location_text: 'Beside the public waiting shed',
        photo_url: '/api/v1/uploads/evidence-photo-101.jpg',
      });
    });
    // Saved profile address remains unchanged
    expect(window.localStorage.getItem('sabtrack_resident_profile_prefs:10')).toContain('Monte Claro');
  });

  it('shows placeholder without arbitrary preselection when user lacks saved area and supports unlisted locations', async () => {
    vi.spyOn(authContext, 'useOptionalAuth').mockReturnValue({
      user: {
        id: 22,
        email: 'noarea@sabtrack.test',
        full_name: 'No Area Resident',
        role: 'RESIDENT',
        area_id: null,
        is_active: true,
        created_at: '2026-10-01T00:00:00Z',
      },
      permissions: [],
      loading: false,
      error: null,
      isAuthenticated: true,
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasPermission: vi.fn(),
      hasRole: vi.fn(),
      refreshSession: vi.fn(),
    });
    vi.spyOn(apiClient, 'uploadEvidencePhoto').mockResolvedValue({
      file_url: '/api/v1/uploads/evidence-photo-202.jpg',
      filename: 'evidence-photo-202.jpg',
    });
    const createSpy = vi.spyOn(apiClient, 'createReport').mockResolvedValueOnce({
      ...mockReports[0],
      id: 4,
      incident_location: OTHER_SABANG_LOCATION,
      area_id: null,
      area_name: null,
      location_text: 'Sitio Boundary creek path',
    });

    const { container } = render(<ResidentReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'New report' }));

    const dropdown = screen.getByLabelText(/Incident street or subdivision/i) as HTMLSelectElement;
    expect(dropdown.value).toBe('');

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [new File(['img'], 'other.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByText(/Photo Uploaded & Sanitized/i)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Report title/i), { target: { value: 'Dumping at creek edge' } });
    fireEvent.change(screen.getByLabelText('Details *'), { target: { value: 'Bags left beside unlisted boundary path.' } });
    fireEvent.change(screen.getByLabelText(/Specific location \/ landmark/i), { target: { value: 'Sitio Boundary creek path' } });

    // Submitting without selecting incident street/subdivision is rejected
    fireEvent.click(screen.getByRole('button', { name: /Submit report/i }));
    expect(await screen.findAllByText('Please select the incident street or subdivision.')).toBeTruthy();
    expect(createSpy).not.toHaveBeenCalled();

    // Selecting unlisted option requires specific landmark and submits cleanly
    fireEvent.change(dropdown, { target: { value: OTHER_SABANG_LOCATION } });
    expect(screen.getByText(/SABTRACK only accepts incidents within Barangay Sabang/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Submit report/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
        incident_location: OTHER_SABANG_LOCATION,
        location_text: 'Sitio Boundary creek path',
      }));
    });
  });
});
