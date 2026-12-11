import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import RegisterPage from '@/app/register/page';
import * as apiClient from '@/lib/api-client';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

async function completeGuidedFaceCapture() {
  for (let step = 1; step <= 5; step++) {
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(`Capture Pose \\(${step}/6\\)`, 'i') })
    );
  }
  fireEvent.click(await screen.findByRole('button', { name: /Capture Face Photo/i }));
}

describe('RegisterPage Integrated Identity Verification Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    localStorage.clear();

    // Mock mediaDevices for direct ID camera scanning
    Object.defineProperty(global.navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
      writable: true,
      configurable: true,
    });
  });

  it('displays supported government IDs, requires consent and shows only the ID step before verification', () => {
    render(<RegisterPage />);

    // Supported government IDs
    expect(screen.getAllByText(/Philippine National ID/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Driver's License/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Passport/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/UMID/i).length).toBeGreaterThan(0);

    // Options for both file upload and direct camera scanning
    expect(screen.getByRole('button', { name: /Choose ID File/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scan with Camera/i })).toBeInTheDocument();

    // Consent checkbox must be checked before upload/camera works
    expect(screen.getByTestId('biometric-consent-checkbox')).toBeInTheDocument();
    expect(screen.queryByTestId('personal-info-section')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Continue to account details/i })).not.toBeInTheDocument();
  });

  it('allows user to delete a chosen ID image', async () => {
    render(<RegisterPage />);

    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    const fileInput = screen.getByTestId('id-upload-input');
    const dummyFile = new File(['mock_id_data'], 'philsys_sample.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dummyFile] } });

    expect(await screen.findByText('philsys_sample.png')).toBeInTheDocument();
    const deleteBtn = screen.getByRole('button', { name: /Delete ID image/i });
    expect(deleteBtn).toBeInTheDocument();

    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(screen.queryByText('philsys_sample.png')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Delete ID image/i })).not.toBeInTheDocument();
    });
  });

  it('scans ID via camera, displays extracted data, and prefills account details after face match', async () => {
    vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
      temp_verification_id: 'camera_sess_456',
      extracted_data: {
        full_name: 'MARIA CLARA DE LOS SANTOS',
        dob: '1998-05-20',
        age: 28,
        address: 'PUROK 3, BARANGAY SABANG',
        id_number_masked: '****-****-9876',
        id_type: 'PHILIPPINE_NATIONAL_ID',
      },
      message: 'ID scanned successfully.',
    });

    vi.spyOn(apiClient, 'verifyFaceBiometrics').mockResolvedValue({
      verification_token: 'verified_cam_tok',
      match_score: 0.94,
      status: 'VERIFIED',
      message: 'Face match confirmed.',
    });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    // Click "Scan with Camera" to open direct ID camera modal
    fireEvent.click(screen.getByRole('button', { name: /Scan with Camera/i }));
    expect(await screen.findByRole('heading', { name: /Scan Government ID with Camera/i })).toBeInTheDocument();

    // Capture front ID photo
    const captureFront = screen.getByRole('button', { name: /Capture ID Photo/i });
    await waitFor(() => expect(captureFront).toBeEnabled());
    fireEvent.click(captureFront);
    await waitFor(() => {
      expect(screen.getByText('id_camera_scan.jpg')).toBeInTheDocument();
    });

    // Scan & Process ID
    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    const summary = await screen.findByTestId('ocr-extracted-summary');
    fireEvent.click(screen.getByText(/Details read from your Philippine National ID/i));
    expect(summary).toHaveTextContent('MARIA CLARA DE LOS SANTOS');
    expect(summary).toHaveTextContent('1998-05-20 (28 yrs)');
    expect(summary).toHaveTextContent('PUROK 3, BARANGAY SABANG');
    expect(summary).toHaveTextContent('****-****-9876');
    expect(screen.queryByTestId('personal-info-section')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Start Face Verification/i }));
    await completeGuidedFaceCapture();
    fireEvent.click(await screen.findByRole('button', { name: /Continue to account details/i }));
    expect(screen.getByLabelText(/Full legal name/i)).toHaveValue('MARIA CLARA DE LOS SANTOS');
    expect(screen.getByLabelText(/Resident ID number/i)).toHaveValue('****-****-9876');
    expect(screen.getByLabelText(/Purok \/ Sector/i)).toHaveValue('3');
  });


  it('handles ID scan failure gracefully and provides retry controls', async () => {
    const scanSpy = vi
      .spyOn(apiClient, 'scanGovernmentId')
      .mockRejectedValueOnce(new Error('ID image is too blurry. Please upload a clear photo.'))
      .mockResolvedValueOnce({
        temp_verification_id: 'retry_ok_sess',
        extracted_data: {
          full_name: 'JUAN DELA CRUZ',
          dob: '1995-08-15',
          age: 31,
          address: 'PUROK 1, SABANG',
          id_number_masked: '****-****-1234',
          id_type: 'PHILIPPINE_NATIONAL_ID',
        },
        message: 'ID scanned successfully.',
      });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    const fileInput = screen.getByTestId('id-upload-input');
    const dummyFile = new File(['blurry_id'], 'id.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dummyFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    await waitFor(() => {
      const errBox = screen.getByTestId('id-scan-error');
      expect(errBox).toHaveTextContent(/ID image is too blurry/i);
      expect(screen.getByRole('button', { name: /Retry ID Scan/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Upload Different ID/i })).toBeInTheDocument();
    });

    // Retry scan directly
    fireEvent.click(screen.getByRole('button', { name: /Retry ID Scan/i }));
    await waitFor(() => {
      expect(scanSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('id-scan-error')).not.toBeInTheDocument();
    });
  });

  it('allows user to re-verify after completing verification', async () => {
    vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
      temp_verification_id: 'temp_sess_123',
      extracted_data: {
        full_name: 'JUAN DELA CRUZ',
        dob: '1995-08-15',
        age: 31,
        address: 'PUROK 2, SABANG',
        id_number_masked: '****-****-3456',
        id_type: 'PHILIPPINE_NATIONAL_ID',
      },
      message: 'ID scanned successfully.',
    });

    vi.spyOn(apiClient, 'verifyFaceBiometrics').mockResolvedValue({
      verification_token: 'valid_token_abc',
      match_score: 0.91,
      status: 'VERIFIED',
      message: 'Face verified successfully.',
    });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    // Upload & Scan
    const fileInput = screen.getByTestId('id-upload-input');
    const dummyFile = new File(['mock_id'], 'id.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dummyFile] } });
    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    // Face capture
    fireEvent.click(await screen.findByRole('button', { name: /Start Face Verification/i }));
    await completeGuidedFaceCapture();

    // Verified state
    await waitFor(() => {
      expect(screen.getByTestId('face-match-notification')).toHaveTextContent(/Face Matches ID Photograph/i);
      expect(screen.getByRole('button', { name: /Re-verify/i })).toBeInTheDocument();
    });

    // Click Re-verify to reset -> Final Verification becomes locked again
    fireEvent.click(screen.getByRole('button', { name: /Re-verify/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Scan & Process ID/i })).toBeInTheDocument();
      expect(screen.queryByTestId('face-match-notification')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Continue to account details/i })).not.toBeInTheDocument();
    });
  });

  it('supports capturing and uploading both front and back of ID, and manages each independently', async () => {
    const scanSpy = vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
      temp_verification_id: 'front_back_sess_789',
      extracted_data: {
        full_name: 'ROBERTO SILVA',
        dob: '1992-03-14',
        age: 34,
        address: 'PUROK 5, ZONE CENTRAL',
        id_number_masked: '****-****-4321',
        id_type: 'PHILIPPINE_NATIONAL_ID',
      },
      message: 'ID scanned successfully.',
    });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    expect(screen.getByRole('group', { name: /Front of ID Required/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Back of ID Optional/i })).toBeInTheDocument();

    const frontInput = screen.getByTestId('id-upload-input');
    const frontFile = new File(['front_data'], 'front_id.png', { type: 'image/png' });
    fireEvent.change(frontInput, { target: { files: [frontFile] } });
    expect(await screen.findByText('front_id.png')).toBeInTheDocument();

    const backInput = screen.getByTestId('id-upload-back-input');
    const backFile = new File(['back_data'], 'back_id.png', { type: 'image/png' });
    fireEvent.change(backInput, { target: { files: [backFile] } });
    expect(await screen.findByText('back_id.png')).toBeInTheDocument();
    expect(screen.getByText(/Front & Back IDs ready to scan/i)).toBeInTheDocument();

    const deleteBackBtn = screen.getByRole('button', { name: /Delete back ID image/i });
    fireEvent.click(deleteBackBtn);

    await waitFor(() => {
      expect(screen.queryByText('back_id.png')).not.toBeInTheDocument();
      expect(screen.getByText('front_id.png')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Take Back Photo/i }));
    expect(await screen.findByRole('heading', { name: /Scan Government ID with Camera/i })).toBeInTheDocument();
    expect(screen.getByText('Back of Official ID')).toBeInTheDocument();

    const captureBack = screen.getByRole('button', { name: /Capture Back ID Photo/i });
    await waitFor(() => expect(captureBack).toBeEnabled());
    fireEvent.click(captureBack);
    await waitFor(() => {
      expect(screen.getByText('id_camera_scan_back.jpg')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    await waitFor(() => {
      expect(scanSpy).toHaveBeenCalledTimes(1);
      const [calledFront, calledType, calledBack] = scanSpy.mock.calls[0];
      expect(calledFront.name).toBe('front_id.png');
      expect(calledType).toBe('PHILIPPINE_NATIONAL_ID');
      expect(calledBack?.name).toBe('id_camera_scan_back.jpg');
    });
  });

  it('displays ID type mismatch error and allows switching ID type to re-scan', async () => {
    const scanSpy = vi
      .spyOn(apiClient, 'scanGovernmentId')
      .mockRejectedValueOnce(
        new Error(
          "ID type mismatch: The uploaded document appears to be a Driver's License (LTO), which does not match your selected ID type (Philippine National ID (PhilSys))."
        )
      )
      .mockResolvedValueOnce({
        temp_verification_id: 'temp_dl_matched',
        extracted_data: {
          full_name: 'CARLOS MENDOZA',
          dob: '1992-03-10',
          age: 34,
          address: 'SABANG, LIPA CITY',
          id_number_masked: '****-****-7766',
          id_type: 'DRIVERS_LICENSE',
          detected_id_type: 'DRIVERS_LICENSE',
          detected_id_label: "Driver's License (LTO)",
        },
        message: 'Government ID scanned successfully.',
      });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    const fileInput = screen.getByTestId('id-upload-input');
    const dlFile = new File(['mock_dl'], 'dl.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [dlFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));
    await waitFor(() => {
      expect(screen.getByTestId('id-scan-error')).toHaveTextContent(/ID type mismatch/i);
    });

    fireEvent.change(screen.getByLabelText(/Select Government ID Type/i), {
      target: { value: 'DRIVERS_LICENSE' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    await waitFor(() => {
      expect(scanSpy).toHaveBeenCalledTimes(2);
      expect(scanSpy.mock.calls[1][1]).toBe('DRIVERS_LICENSE');
      expect(screen.getByText(/Details read from your Driver's License \(LTO\)/i)).toBeInTheDocument();
    });
  });

  it('asks before opening the face camera and provides guided instructions after a successful ID scan', async () => {
    vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
      temp_verification_id: 'auto_cam_sess_001',
      extracted_data: {
        full_name: 'ELENA RUIZ',
        dob: '1994-06-11',
        age: 32,
        address: 'PUROK 1, SABANG',
        id_number_masked: '****-****-1122',
        id_type: 'PHILIPPINE_NATIONAL_ID',
      },
      message: 'ID scanned successfully.',
    });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    const fileInput = screen.getByTestId('id-upload-input');
    const idFile = new File(['mock_id'], 'id.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [idFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    const startCamera = await screen.findByRole('button', { name: /Start Face Verification/i });
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(startCamera);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Facial Liveness Verification/i })).toBeInTheDocument();
      expect(screen.getByText(/Move closer to the camera/i)).toBeInTheDocument();
      expect(screen.getByText(/Move slightly farther away/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Ensure that the entire face is visible/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Maintain proper lighting during capture/i)).toBeInTheDocument();
    });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled();
  });

  it('displays match/mismatch notifications, keeps Final Verification gated on failures, and allows repeat capture', async () => {
    vi.spyOn(apiClient, 'scanGovernmentId').mockResolvedValue({
      temp_verification_id: 'temp_face_flow_001',
      extracted_data: {
        full_name: 'ANA REYES',
        dob: '1997-02-11',
        age: 29,
        address: 'PUROK 4, SABANG',
        id_number_masked: '****-****-1122',
        id_type: 'PHILIPPINE_NATIONAL_ID',
      },
      message: 'Government ID scanned successfully.',
    });

    const verifySpy = vi
      .spyOn(apiClient, 'verifyFaceBiometrics')
      .mockRejectedValueOnce(
        new apiClient.ApiClientError(
          'Captured facial image is unclear: Captured face image is blurry or unclear. Please hold steady and repeat the face capture.',
          422
        )
      )
      .mockRejectedValueOnce(
        new apiClient.ApiClientError(
          'Face does not match the person shown on the uploaded ID.',
          400
        )
      )
      .mockResolvedValueOnce({
        verification_token: 'verified_tok_repeat',
        match_score: 0.93,
        status: 'VERIFIED',
        message: 'Face match confirmed: Your captured facial image matches the person shown on your uploaded ID.',
        details: 'Facial geometry matches ID portrait.',
      });

    render(<RegisterPage />);
    fireEvent.click(screen.getByTestId('biometric-consent-checkbox'));

    // Scan the ID and start the face camera explicitly
    const fileInput = screen.getByTestId('id-upload-input');
    fireEvent.change(fileInput, {
      target: { files: [new File(['mock_id'], 'id.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Scan & Process ID/i }));

    fireEvent.click(await screen.findByRole('button', { name: /Start Face Verification/i }));

    // 1. First capture is unclear (422) -> displays unclear notification + retry options; Final Verification stays gated
    await completeGuidedFaceCapture();

    await waitFor(() => {
      const notification = screen.getByTestId('face-match-notification');
      expect(notification).toHaveTextContent(/Captured Image Is Unclear/i);
      expect(screen.getByRole('button', { name: /Repeat Face Capture/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Re-upload \/ Rescan ID/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Continue to account details/i })).not.toBeInTheDocument();
    });

    // 2. Repeat capture -> mismatch (400) -> displays mismatch notification; Final Verification stays gated
    fireEvent.click(screen.getByRole('button', { name: /Repeat Face Capture/i }));
    await completeGuidedFaceCapture();

    await waitFor(() => {
      const notification = screen.getByTestId('face-match-notification');
      expect(notification).toHaveTextContent(/Face Does Not Match ID Photograph/i);
      expect(screen.queryByRole('button', { name: /Continue to account details/i })).not.toBeInTheDocument();
    });

    // 3. Repeat capture -> match (200) -> unlocks Final Verification
    fireEvent.click(screen.getByRole('button', { name: /Repeat Face Capture/i }));
    await completeGuidedFaceCapture();

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledTimes(3);
      const notification = screen.getByTestId('face-match-notification');
      expect(notification).toHaveTextContent(/Face Matches ID Photograph/i);
      expect(screen.getByRole('button', { name: /Continue to account details/i })).toBeEnabled();
    });
  });
});
