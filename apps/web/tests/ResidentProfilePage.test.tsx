import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import ResidentProfilePage from '@/app/resident/profile/page';
import * as apiClient from '@/lib/api-client';
import * as authContext from '@/lib/auth-context';

describe('ResidentProfilePage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        email: 'resident.demo@sabtrack.local',
        full_name: 'Faith A. Valencia',
        role: 'RESIDENT',
        is_active: true,
        area_id: 3,
        area_name: 'Sector 2 (Tuesday & Friday)',
        residential_location: 'Monte Claro',
        created_at: '2026-01-15T08:00:00Z',
      },
      permissions: [],
      error: null,
      isAuthenticated: true,
      loading: false,
      isLoggingOut: false,
      sessionExpired: false,
      authStatus: 'authenticated',
      login: vi.fn(),
      loginWithFace: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    vi.spyOn(apiClient, 'getMyPointsSummary').mockResolvedValue({
      total_points: 240,
      tier: 'Green Champion',
      verified_activities_count: 5,
      ledger_history: [],
      recent_claims: [],
    });

    vi.spyOn(apiClient, 'getMyReports').mockResolvedValue({
      items: [
        {
          id: 1,
          user_id: 1,
          area_id: 2,
          report_type: 'ILLEGAL_DUMPING',
          description: 'Accumulated waste near canal',
          photo_url: null,
          status: 'RESOLVED',
          resolution_notes: 'Waste collected by truck team',
          is_demo_data: true,
          created_at: '2026-02-10T00:00:00Z',
          updated_at: '2026-02-11T00:00:00Z',
        },
        {
          id: 2,
          user_id: 1,
          area_id: 2,
          report_type: 'MISSED_COLLECTION',
          description: 'Biodegradable bin was skipped',
          photo_url: null,
          status: 'SUBMITTED',
          resolution_notes: null,
          is_demo_data: true,
          created_at: '2026-02-20T00:00:00Z',
          updated_at: '2026-02-20T00:00:00Z',
        },
      ],
      total: 2,
    });
  });

  it('does not invent points or report counts after a failed refresh', async () => {
    vi.mocked(apiClient.getMyPointsSummary).mockRejectedValueOnce(new Error('Offline'));
    vi.mocked(apiClient.getMyReports).mockRejectedValueOnce(new Error('Offline'));
    render(<ResidentProfilePage />);
    expect(await screen.findByText('Report breakdown unavailable')).toBeInTheDocument();
    expect(screen.queryByText('150')).toBeNull();
    expect(screen.queryByText('Green Champion')).toBeNull();
  });

  it('renders resident identity header, citizen ID, and verified status', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Faith A. Valencia' })).toBeInTheDocument();
    });

    expect(screen.getAllByText(/resident\.demo@sabtrack\.local/).length).toBeGreaterThan(0);
    expect(screen.getByText('Verified citizen')).toBeInTheDocument();
    expect(screen.getByText('SAB-2026-0001')).toBeInTheDocument();
    expect(screen.getByText(/Barangay Sabang, Lipa City/)).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Clearance valid for 2026')).toBeInTheDocument();
  });

  it('renders dynamic KPI metrics from points summary and reports track record', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('240')).toBeInTheDocument();
      expect(screen.getByText('Green Champion')).toBeInTheDocument();
    });

    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText(/1 resolved · 1 active/)).toBeInTheDocument();
    expect(screen.getByText('98.5%')).toBeInTheDocument();
  });

  it('renders detailed household demographics and collection route details', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getAllByText(/Monte Claro — Sector 2/).length).toBeGreaterThan(0);
    });

    expect(screen.getByText(/4 registered family members/)).toBeInTheDocument();
    expect(screen.getByText(/Waste classification/)).toBeInTheDocument();
    expect(screen.getByText(/Monte Claro · 6:00 AM – 10:00 AM/)).toBeInTheDocument();
  });

  it('renders contact information, emergency desk, and civic hotlines', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Mobile number')).toBeInTheDocument();
    });

    expect(screen.getByText(/\+63 917 890 1234/)).toBeInTheDocument();
    expect(screen.getByText(/\(043\) 756-1234/)).toBeInTheDocument();
  });

  it('renders civic eco-badges and community recognitions', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Model Segregator 2026')).toBeInTheDocument();
    });

    expect(screen.getByText('Vigilant Citizen')).toBeInTheDocument();
    expect(screen.getByText('Organic Composter')).toBeInTheDocument();
    expect(screen.getByText('Bayanihan Volunteer')).toBeInTheDocument();
    expect(screen.getByText('4 badges earned')).toBeInTheDocument();
  });

  it('renders RA 10173 data privacy compliance and EXIF GPS scrubbing assurance', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('RA 10173 compliance')).toBeInTheDocument();
    });

    expect(screen.getByText('Photo location scrubbing')).toBeInTheDocument();
    expect(screen.getByText('Session and CSRF defense')).toBeInTheDocument();
    expect(screen.getByText(/dpo@sabang-lipa\.gov\.ph/)).toBeInTheDocument();
  });

  it('opens edit modal, updates contact number and preferences, and displays confirmation toast', async () => {
    render(<ResidentProfilePage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Edit details/i })).toBeInTheDocument();
    });

    const editBtn = screen.getByRole('button', { name: /Edit details/i });
    fireEvent.click(editBtn);

    expect(screen.getByText('Edit your details')).toBeInTheDocument();

    const phoneInput = screen.getByPlaceholderText('+63 9XX XXX XXXX');
    fireEvent.change(phoneInput, { target: { value: '+63 999 111 2222' } });

    const submitBtn = screen.getByRole('button', { name: /Save changes/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/Your details and notification settings were saved\./i)
      ).toBeInTheDocument();
    });

    expect(screen.getByText('+63 999 111 2222')).toBeInTheDocument();
  });

  it('validates, saves, and resets the display name separately from the verified name', async () => {
    const session = authContext.useAuth();
    const saveDisplayName = vi.spyOn(apiClient, 'updateDisplayName').mockImplementation(async (_accountId, displayName) => {
      session.user!.display_name = displayName;
      return { display_name: displayName };
    });
    render(<ResidentProfilePage />);

    fireEvent.click(await screen.findByRole('button', { name: /Edit details/i }));
    const displayName = screen.getByRole('textbox', { name: /Display Name/i });
    expect(screen.getByLabelText('Verified legal name')).toBeDisabled();
    expect(screen.getByLabelText('Verified legal name')).toHaveValue('Faith A. Valencia');
    fireEvent.change(displayName, { target: { value: '<b>Alias</b>' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use 2 to 32 characters');
    expect(saveDisplayName).not.toHaveBeenCalled();

    fireEvent.change(displayName, { target: { value: '  Niño  Verde ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(saveDisplayName).toHaveBeenLastCalledWith(1, 'Niño Verde');
    expect(session.refreshSession).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: /Edit details/i }));
    expect(screen.getByRole('textbox', { name: /Display Name/i })).toHaveValue('Niño Verde');
    fireEvent.change(screen.getByRole('textbox', { name: /Display Name/i }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(saveDisplayName).toHaveBeenLastCalledWith(1, null);
  });

  it('prepopulates and updates residential location via dependent sector and street dropdowns', async () => {
    const session = authContext.useAuth();
    const saveLocation = vi
      .spyOn(apiClient, 'updateResidentialLocation')
      .mockImplementation(async (_id, areaId, residentialLocation) => {
        session.user!.area_id = areaId;
        session.user!.residential_location = residentialLocation;
        return session.user!;
      });

    render(<ResidentProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: /Edit details/i }));

    const sectorSelect = screen.getByLabelText(/Purok \/ Sector/i);
    const streetSelect = screen.getByLabelText(/Street or subdivision/i);
    expect(sectorSelect).toHaveValue('3');
    expect(streetSelect).toHaveValue('Monte Claro');
    expect(
      screen.getByText(/Updating your residential location will also update your default collection schedule/i)
    ).toBeInTheDocument();

    // Changing sector clears incompatible street and blocks saving until a replacement street is selected
    fireEvent.change(sectorSelect, { target: { value: '2' } });
    expect(streetSelect).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please select your street or subdivision.');
    expect(saveLocation).not.toHaveBeenCalled();

    // Select valid Sector 1 street and save without needing optional street address
    fireEvent.change(streetSelect, { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/Specific street or house reference/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    await waitFor(() => {
      expect(saveLocation).toHaveBeenCalledWith(1, 2, 'Centro');
      expect(session.refreshSession).toHaveBeenCalledWith(false);
    });
  });

  it('allows legacy accounts without standardized street to update contact details without blocking', async () => {
    const session = authContext.useAuth();
    session.user!.area_id = null;
    session.user!.area_name = null;
    session.user!.residential_location = null;
    const saveLocation = vi.spyOn(apiClient, 'updateResidentialLocation');

    render(<ResidentProfilePage />);
    expect((await screen.findAllByText(/Not set yet/i)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Edit details/i }));
    fireEvent.change(screen.getByPlaceholderText('+63 9XX XXX XXXX'), { target: { value: '+63 918 222 3333' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    await waitFor(() => {
      expect(screen.getByText(/Your details and notification settings were saved\./i)).toBeInTheDocument();
    });
    expect(saveLocation).not.toHaveBeenCalled();
  });
});
