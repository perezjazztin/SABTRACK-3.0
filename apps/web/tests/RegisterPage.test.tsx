import { describe, it, expect, vi, beforeEach } from 'vitest';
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

  it('requires consent, shows Personal Information, and gates Final Verification before verification', () => {
    render(<RegisterPage />);

    // Brand and Page Headings
    expect(screen.getByRole('heading', { name: /Register as a Resident/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^SABTRACK$/i })).toBeInTheDocument();

    // Stepper removed from register page
    expect(screen.queryByTestId('verification-stepper')).not.toBeInTheDocument();

    // Consent-based verification gate
    const consentCheckbox = screen.getByTestId('biometric-consent-checkbox');
    expect(consentCheckbox).not.toBeChecked();
    expect(screen.getByTestId('id-upload-input')).toBeDisabled();
    expect(screen.getByRole('button', { name: /Scan with Camera/i })).toBeDisabled();

    // Personal Information is visible at registration, while Final Verification & account creation stay gated
    expect(screen.getByTestId('personal-info-section')).toBeInTheDocument();
    expect(screen.getByLabelText(/Full legal name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Resident ID number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Proceed to Final Verification/i })).toBeDisabled();
    expect(screen.getByTestId('final-verification-locked-hint')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create Resident Account/i })).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Sign in/i })).toBeInTheDocument();
  });

  it('completes full 6-step verified registration with limitations disclosure and Final Verification', async () => {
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

    vi.spyOn(apiClient, 'verifyFaceBiometrics').mockResolvedValue({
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

    // Step 0: Give RA 10173 biometric & ID consent
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    // Step 1 & 2: Upload and scan ID
    const fileInput = screen.getByTestId('id-upload-input');
    const dummyFile = new File(['mock_id_content'], 'id.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dummyFile] } });
    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Start Face Verification/i })).toBeInTheDocument();
      // Personal Information & OCR summary are shown immediately after Scan & Process ID
      expect(screen.getByTestId('personal-info-section')).toBeInTheDocument();
      expect(screen.getByTestId('ocr-extracted-summary')).toBeInTheDocument();
      expect(screen.getByDisplayValue('JUAN DELA CRUZ')).toBeInTheDocument();
      expect(screen.getByDisplayValue('****-****-0842')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Proceed to Final Verification/i })).toBeDisabled();
    });

    // Step 3 & 4: Start face verification & complete guided pose steps
    fireEvent.click(screen.getByRole('button', { name: /Start Face Verification/i }));
    for (let step = 1; step <= 5; step++) {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`Capture Pose \\(${step}/6\\)`, 'i') }));
    }
    fireEvent.click(await screen.findByRole('button', { name: /Capture Face Photo/i }));

    // Verified badge & Step 5 (Personal Information) unlock AFTER face matching succeeds
    await waitFor(() => {
      expect(screen.getByText(/Verified \(95%\)/i)).toBeInTheDocument();
      expect(screen.getByTestId('personal-info-section')).toBeInTheDocument();
      expect(screen.getByTestId('ocr-extracted-summary')).toBeInTheDocument();
      expect(screen.getByDisplayValue('JUAN DELA CRUZ')).toBeInTheDocument();
      expect(screen.getByDisplayValue('****-****-0842')).toBeInTheDocument();
    });

    // Step 5: Complete Personal Information fields (auto-capitalizes Resident ID)
    fireEvent.change(screen.getByLabelText(/Resident ID number/i), {
      target: { value: 'sab-2026-0912' },
    });
    expect((screen.getByLabelText(/Resident ID number/i) as HTMLInputElement).value).toBe('SAB-2026-0912');

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'juan.delacruz@sabtrack.local' },
    });
    fireEvent.change(screen.getByLabelText(/Purok \/ Barangay Zone/i), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'ValidResidentPass2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: 'ValidResidentPass2026!' },
    });

    // Proceed to Step 6: Final Verification
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Final Verification/i }));

    await waitFor(() => {
      expect(screen.getByTestId('final-verification-section')).toBeInTheDocument();
      expect(screen.getByTestId('verification-limitations')).toHaveTextContent(
        /do not guarantee that a government-issued ID is authentic/i
      );
    });

    // Accept final privacy & limitations consent
    const privacyCheckboxes = screen.getAllByRole('checkbox');
    fireEvent.click(privacyCheckboxes[privacyCheckboxes.length - 1]);

    // Step 6: Submit form
    const submitBtn = screen.getByRole('button', { name: /Create Resident Account/i });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({
        email: 'juan.delacruz@sabtrack.local',
        full_name: 'JUAN DELA CRUZ',
        password: 'ValidResidentPass2026!',
        area_id: 1,
        resident_id_num: 'SAB-2026-0912',
        verification_token: 'valid_token_0842',
      });
    });

    expect(localStorage.getItem('sabtrack_registered_resident_id')).toBe('SAB-2026-0912');
    expect(screen.getByText(/Resident identity verified and account registered successfully/i)).toBeInTheDocument();
  });
});
