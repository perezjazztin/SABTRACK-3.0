import { describe, it, expect, vi, beforeEach } from 'vitest';
import { scanGovernmentId, verifyFaceBiometrics } from '@/lib/api-client';

describe('Verification API Client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('submits ID scan multipart request and returns extracted fields', async () => {
    const mockFile = new File(['mock_id_content'], 'id.png', { type: 'image/png' });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        temp_verification_id: 'temp_12345',
        extracted_data: {
          full_name: 'JUAN DELA CRUZ',
          dob: '1995-08-15',
          age: 31,
          address: 'BARANGAY SABANG',
          id_number_masked: '****-****-3456',
          id_type: 'PHILIPPINE_NATIONAL_ID',
        },
        message: 'ID scanned successfully.',
      }),
    });

    const res = await scanGovernmentId(mockFile, 'PHILIPPINE_NATIONAL_ID');
    expect(res.temp_verification_id).toBe('temp_12345');
    expect(res.extracted_data.full_name).toBe('JUAN DELA CRUZ');
    expect(res.extracted_data.age).toBe(31);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/identity-verification/scan-id'),
      expect.objectContaining({
        method: 'POST',
      })
    );
  });

  it('submits live face biometric snapshot and receives verification token', async () => {
    const mockBlob = new Blob(['mock_face_content'], { type: 'image/png' });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        verification_token: 'token_secret_998877',
        match_score: 0.88,
        status: 'VERIFIED',
        message: 'Face verified successfully.',
      }),
    });

    const originalId = new File(['mock_id_content'], 'id.png', { type: 'image/png' });
    const res = await verifyFaceBiometrics('temp_12345', mockBlob, undefined, originalId);
    const body = vi.mocked(global.fetch).mock.calls[0][1]?.body as FormData;
    expect(body.get('original_id')).toBe(originalId);
    expect(res.verification_token).toBe('token_secret_998877');
    expect(res.match_score).toBe(0.88);
    expect(res.status).toBe('VERIFIED');
  });

  it('submits additional pose facial images alongside primary snapshot when provided', async () => {
    const primaryBlob = new Blob(['primary_face'], { type: 'image/jpeg' });
    const extraBlobs = [
      new Blob(['left_face'], { type: 'image/jpeg' }),
      new Blob(['right_face'], { type: 'image/jpeg' }),
    ];

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        verification_token: 'token_multi_123',
        match_score: 0.93,
        status: 'VERIFIED',
        message: 'Face verified successfully.',
        captured_images_count: 3,
      }),
    });

    const originalId = new File(['mock_id_content'], 'id.png', { type: 'image/png' });
    const res = await verifyFaceBiometrics('temp_multi', primaryBlob, extraBlobs, originalId);
    expect(res.captured_images_count).toBe(3);

    const fetchCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = fetchCall[1].body as FormData;
    expect(body.get('live_face')).toBeTruthy();
    expect(body.getAll('additional_faces')).toHaveLength(2);
  });
});
