import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken, uploadEvidencePhoto } from '@/lib/api-client';

describe('Evidence upload recovery', () => {
  afterEach(() => {
    setCsrfToken(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('retries a browser-decodable photo once as a clean JPEG when the API rejects the original', async () => {
    setCsrfToken('test-csrf');
    const file = new File(['original'], 'photo.png', { type: 'image/png' });
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 120, height: 80, close }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ({ fillRect: vi.fn(), drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob(['clean'], { type: 'image/jpeg' }));
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { message: 'Uploaded file is corrupt or not a valid image.' },
      }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        filename: 'u1_evidence.jpg',
        file_url: '/api/v1/uploads/u1_evidence.jpg',
      }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(uploadEvidencePhoto(file)).resolves.toHaveProperty('filename', 'u1_evidence.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const original = fetchMock.mock.calls[0][1].body.get('file') as File;
    const retry = fetchMock.mock.calls[1][1].body.get('file') as File;
    expect(original.type).toBe('image/png');
    expect(retry.name).toBe('photo.jpg');
    expect(retry.type).toBe('image/jpeg');
    expect(close).toHaveBeenCalledOnce();
  });

  it('normalizes HEIC camera photos to JPEG before uploading', async () => {
    setCsrfToken('test-csrf');
    const file = new File(['heic-bytes'], 'camera.heic', { type: 'image/heic' });
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 120, height: 80, close }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ({ fillRect: vi.fn(), drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob(['clean-jpeg'], { type: 'image/jpeg' }));
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({
        filename: 'u1_camera.jpg',
        file_url: '/api/v1/uploads/u1_camera.jpg',
      }), { status: 201 })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(uploadEvidencePhoto(file)).resolves.toHaveProperty('filename', 'u1_camera.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const uploaded = fetchMock.mock.calls[0][1].body.get('file') as File;
    expect(uploaded.name).toBe('camera.jpg');
    expect(uploaded.type).toBe('image/jpeg');
    expect(close).toHaveBeenCalledOnce();
  });
});
