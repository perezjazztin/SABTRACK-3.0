import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import RegisterPage from '@/app/register/page';
import ForgotPasswordPage from '@/app/forgot-password/page';
import { evaluatePasswordPolicy } from '@/lib/password-policy';
import * as apiClient from '@/lib/api-client';

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
}));

async function advanceRegisterToAccountStep() {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
    callback(new Blob(['captured frame'], { type: 'image/jpeg' }));
  });

  vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
    temp_verification_id: 'temp_sess_pw',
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
    verification_token: 'valid_token_pw',
    match_score: 0.96,
    status: 'VERIFIED',
    message: 'Face verified successfully.',
  });

  render(<RegisterPage />);

  fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));
  const fileInput = screen.getByTestId('id-upload-input');
  const dummyFile = new File(['mock_id_content'], 'id.png', { type: 'image/png' });
  fireEvent.change(fileInput, { target: { files: [dummyFile] } });
  fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Start Face Verification/i })).toBeInTheDocument();
  });

  fireEvent.click(screen.getByRole('button', { name: /Start Face Verification/i }));
  for (let step = 1; step <= 5; step++) {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`Capture Pose \\(${step}/6\\)`, 'i') }));
  }
  fireEvent.click(await screen.findByRole('button', { name: /Capture Face Photo/i }));

  await screen.findByText(/Face Matches ID Photograph/i);
  fireEvent.click(screen.getByRole('button', { name: /Continue to account details/i }));

  fireEvent.change(screen.getByLabelText(/Resident ID number/i), {
    target: { value: 'SAB-2026-0999' },
  });
  fireEvent.change(screen.getByLabelText(/Email address/i), {
    target: { value: 'juan.pwtest@sabtrack.local' },
  });
  fireEvent.change(screen.getByLabelText(/Purok \/ Sector/i), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText(/Street or subdivision/i), {
    target: { value: 'Monte Claro' },
  });
}

describe('Password Policy Unit & UI Enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.pushState({}, '', '/register');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('evaluates all panelist test passwords accurately and separates compliance from strength', () => {
    expect(evaluatePasswordPolicy('aaaaaa')).toMatchObject({
      valid: false,
      strength: { label: 'Weak' },
    });
    expect(evaluatePasswordPolicy('Aaa1')).toMatchObject({
      valid: false,
      strength: { label: 'Weak' },
    });
    expect(evaluatePasswordPolicy('Aaaaaa')).toMatchObject({
      valid: false,
      strength: { label: 'Weak' },
    });
    expect(evaluatePasswordPolicy('aaaaa1')).toMatchObject({
      valid: false,
      strength: { label: 'Weak' },
    });
    expect(evaluatePasswordPolicy('AAAAA1')).toMatchObject({
      valid: false,
      strength: { label: 'Weak' },
    });

    const minCompliant = evaluatePasswordPolicy('Aaaaa1');
    expect(minCompliant.valid).toBe(true);
    expect(minCompliant.strength.label).toBe('Fair');
    expect(minCompliant.strength.label).not.toBe('Strong');

    expect(evaluatePasswordPolicy('ValidPass2026!')).toMatchObject({
      valid: true,
      strength: { label: 'Strong' },
    });
  });

  it('blocks weak passwords and mismatched confirmations in RegisterPage even on direct form submit', async () => {
    const registerSpy = vi.spyOn(apiClient, 'registerResident').mockResolvedValue({
      id: 100,
      email: 'juan.pwtest@sabtrack.local',
      full_name: 'JUAN DELA CRUZ',
      role: 'RESIDENT',
      area_id: null,
      is_active: true,
      created_at: new Date().toISOString(),
    });

    await advanceRegisterToAccountStep();

    const passwordInput = screen.getByLabelText(/^Password$/i);
    const confirmInput = screen.getByLabelText(/^Confirm password$/i);
    const proceedBtn = screen.getByRole('button', { name: /Proceed to Final Verification/i });
    const form = passwordInput.closest('form')!;

    for (const weakPw of ['aaaaaa', '9999999', 'Aaa1', 'Aaaaaa', 'aaaaa1', 'AAAAA1']) {
      fireEvent.change(passwordInput, { target: { value: weakPw } });
      fireEvent.change(confirmInput, { target: { value: weakPw } });

      expect(proceedBtn).toBeDisabled();

      // Simulate keyboard / disabled-button bypass attempt
      fireEvent.submit(form);
      expect(screen.getByRole('alert')).toHaveTextContent(/Password does not meet requirements/i);
      expect(screen.queryByTestId('final-verification-section')).not.toBeInTheDocument();
      expect(registerSpy).not.toHaveBeenCalled();
    }

    // Mismatched confirmation with valid password is also blocked
    fireEvent.change(passwordInput, { target: { value: 'Aaaaa1' } });
    fireEvent.change(confirmInput, { target: { value: 'Aaaaa2' } });
    expect(proceedBtn).toBeDisabled();
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);

    // Minimum compliant 6-char password succeeds
    fireEvent.change(confirmInput, { target: { value: 'Aaaaa1' } });
    expect(proceedBtn).not.toBeDisabled();
    fireEvent.click(proceedBtn);

    await waitFor(() => {
      expect(screen.getByTestId('final-verification-section')).toBeInTheDocument();
    });
  });

  it('enforces simplified password composition policy on ForgotPasswordPage reset form', async () => {
    window.history.pushState({}, '', '/forgot-password?token=valid_reset_token_1234567890');
    const resetSpy = vi.spyOn(apiClient, 'confirmPasswordReset').mockResolvedValue({
      message: 'Password has been reset successfully.',
    });

    render(<ForgotPasswordPage />);

    const newPwInput = screen.getByLabelText(/^New Password$/i);
    const confirmPwInput = screen.getByLabelText(/Confirm New Password/i);
    const resetBtn = screen.getByRole('button', { name: /^Reset Password$/i });
    const form = newPwInput.closest('form')!;

    fireEvent.change(newPwInput, { target: { value: 'aaaaaa' } });
    fireEvent.change(confirmPwInput, { target: { value: 'aaaaaa' } });
    expect(resetBtn).toBeDisabled();

    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/Password must include/i);
    expect(resetSpy).not.toHaveBeenCalled();

    fireEvent.change(newPwInput, { target: { value: 'Aaaaa1' } });
    fireEvent.change(confirmPwInput, { target: { value: 'Aaaaa1' } });
    expect(resetBtn).not.toBeDisabled();
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith('valid_reset_token_1234567890', 'Aaaaa1');
    });
  });
});
