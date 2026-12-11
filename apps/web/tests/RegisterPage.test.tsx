import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import RegisterPage from '@/app/register/page';
import * as apiClient from '@/lib/api-client';

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
}));

describe('RegisterPage Component with Integrated Identity Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requires consent and keeps account details and final verification gated', () => {
    render(<RegisterPage />);

    // Brand and Page Headings
    expect(screen.getByRole('heading', { name: /Register as a Resident/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^SABTRACK$/i })).toBeInTheDocument();

    const progress = screen.getByRole('list', { name: /Registration progress/i });
    expect(progress.querySelector('[aria-current="step"]')).toHaveTextContent('Government ID');
    expect(screen.getByTestId('biometric-consent-checkbox')).not.toBeChecked();
    expect(screen.getByTestId('id-upload-input')).toBeDisabled();
    expect(screen.getByRole('button', { name: /Scan with camera/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Scan & Process ID/i })).toBeDisabled();
    expect(screen.queryByTestId('personal-info-section')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Proceed to Final Verification/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create Resident Account/i })).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Sign in/i })).toBeInTheDocument();
  });

  it('completes four-step verified registration with limitations disclosure and Final Verification', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob(['captured frame'], { type: 'image/jpeg' }));
    });

    vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
      temp_verification_id: 'temp_sess_999',
      extracted_data: {
        full_name: 'JUAN DELA CRUZ',
        dob: '1995-08-15',
        age: 31,
        address: 'BARANGAY SABANG',
        id_number_masked: '****-****-0842',
        id_type: 'PHILIPPINE_NATIONAL_ID',
      },
      message: 'ID scanned successfully.',
    });

    const verify = vi.spyOn(apiClient, 'verifyFaceBiometrics').mockResolvedValue({
      verification_token: 'valid_token_0842',
      match_score: 0.95,
      status: 'VERIFIED',
      message: 'Face verified successfully.',
      limitations_notice:
        'Automated OCR and facial matching do not guarantee that a government-issued ID is authentic.',
    });

    const mockRegister = vi.spyOn(apiClient, 'registerResident').mockResolvedValue({
      id: 99,
      email: 'juan.delacruz@sabtrack.local',
      full_name: 'JUAN DELA CRUZ',
      role: 'RESIDENT',
      area_id: 1,
      is_active: true,
      created_at: new Date().toISOString(),
    });

    render(<RegisterPage />);

    // Give RA 10173 biometric and ID consent.
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    // Upload and scan the ID.
    const fileInput = screen.getByTestId('id-upload-input');
    const dummyFile = new File(['mock_id_content'], 'id.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dummyFile] } });
    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Start Face Verification/i })).toBeInTheDocument();
      expect(screen.queryByTestId('personal-info-section')).not.toBeInTheDocument();
      expect(screen.getByTestId('ocr-extracted-summary')).toHaveTextContent('JUAN DELA CRUZ');
      expect(screen.getByTestId('ocr-extracted-summary')).toHaveTextContent('****-****-0842');
      expect(screen.queryByRole('button', { name: /Proceed to Final Verification/i })).not.toBeInTheDocument();
    });

    // Start face verification and complete the guided poses.
    fireEvent.click(screen.getByRole('button', { name: /Start Face Verification/i }));
    for (let step = 1; step <= 5; step++) {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`Capture Pose \\(${step}/6\\)`, 'i') }));
    }
    fireEvent.click(await screen.findByRole('button', { name: /Capture Face Photo/i }));

    expect(await screen.findByText(/Face Matches ID Photograph/i)).toBeInTheDocument();
    expect(verify).toHaveBeenCalledWith(
      'temp_sess_999', expect.any(Blob), expect.arrayContaining([expect.any(Blob)]),
    );
    expect(verify.mock.calls[0][2]).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: /Continue to account details/i }));
    expect(screen.getByTestId('personal-info-section')).toBeInTheDocument();
    expect(screen.getByDisplayValue('JUAN DELA CRUZ')).toBeInTheDocument();
    expect(screen.getByDisplayValue('****-****-0842')).toBeInTheDocument();

    // Complete account details, then check that an edit preserves the draft.
    fireEvent.change(screen.getByLabelText(/Resident ID number/i), {
      target: { value: 'sab-2026-0912' },
    });
    expect((screen.getByLabelText(/Resident ID number/i) as HTMLInputElement).value).toBe('SAB-2026-0912');

    const email = screen.getByLabelText(/Email address/i);
    fireEvent.change(email, { target: { value: 'juan.delacruz' } });
    fireEvent.blur(email);
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    fireEvent.change(email, { target: { value: 'juan.delacruz@sabtrack.local' } });
    // Dependent dropdowns: Sector 2 filters to Sector 2 subdivisions (not Sector 1's Centro)
    const sectorSelect = screen.getByLabelText(/Purok \/ Sector/i);
    const streetSelect = screen.getByLabelText(/Street or subdivision/i);
    expect(streetSelect).toBeDisabled();
    fireEvent.change(sectorSelect, { target: { value: '3' } });
    expect(streetSelect).not.toBeDisabled();
    expect(screen.getByRole('option', { name: 'Monte Claro' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Centro' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Specific residential address/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Your selected area will personalize your collection schedules and waste reporting/i)).toBeInTheDocument();

    // Direct submit without street selection is blocked
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'ValidResidentPass2026!' },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm password$/i), {
      target: { value: 'ValidResidentPass2026!' },
    });
    expect(screen.getByRole('button', { name: /Proceed to Final Verification/i })).toBeDisabled();
    fireEvent.submit(streetSelect.closest('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('Please select your street or subdivision.');

    // Switching to Main Thoroughfare (1) auto-selects General Luna St., or selecting Monte Claro in Sector 2 works
    fireEvent.change(streetSelect, { target: { value: 'Monte Claro' } });
    fireEvent.change(sectorSelect, { target: { value: '1' } });
    expect(streetSelect).toHaveValue('General Luna St.');
    fireEvent.change(sectorSelect, { target: { value: '3' } });
    expect(streetSelect).toHaveValue('');
    fireEvent.change(streetSelect, { target: { value: 'Monte Claro' } });

    // Proceed to review and check that it shows the submitted values.
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Final Verification/i }));

    await waitFor(() => {
      expect(screen.getByTestId('final-verification-section')).toBeInTheDocument();
      expect(screen.getByTestId('verification-limitations')).toHaveTextContent(
        /do not guarantee that a government-issued ID is authentic/i
      );
    });

    expect(screen.getByTestId('final-verification-section')).toHaveTextContent('Sector 2 (Tuesday & Friday)');
    expect(screen.getByTestId('final-verification-section')).toHaveTextContent('Monte Claro');
    expect(screen.queryByDisplayValue('ValidResidentPass2026!')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Resident Account/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Edit personal info/i }));
    expect(screen.getByLabelText(/^Password$/i)).toHaveValue('ValidResidentPass2026!');
    expect(screen.getByLabelText(/Email address/i)).toHaveValue('juan.delacruz@sabtrack.local');
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Final Verification/i }));

    // Accept final privacy & limitations consent
    const privacyCheckboxes = screen.getAllByRole('checkbox');
    fireEvent.click(privacyCheckboxes[privacyCheckboxes.length - 1]);

    // Submit the reviewed form.
    const submitBtn = screen.getByRole('button', { name: /Create Resident Account/i });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({
        email: 'juan.delacruz@sabtrack.local',
        full_name: 'JUAN DELA CRUZ',
        password: 'ValidResidentPass2026!',
        area_id: 3,
        residential_location: 'Monte Claro',
        resident_id_num: 'SAB-2026-0912',
        verification_token: 'valid_token_0842',
      });
    });

    expect(localStorage.getItem('sabtrack_registered_resident_id')).toBeNull();
    expect(screen.getByText(/Resident identity verified and account registered successfully/i)).toBeInTheDocument();
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/login?email=juan.delacruz%40sabtrack.local&registered=true'));
  });
});
