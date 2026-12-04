import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, scanGovernmentId } from '@/lib/api-client';

describe('API recovery feedback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps gateway and transport diagnostics out of the user-facing message', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'SQLAlchemy failed at /private/db' }), { status: 503 }))
      .mockRejectedValueOnce(new TypeError('Failed at https://internal-service.example/api'));
    await expect(apiFetch('/example')).rejects.toMatchObject({
      statusCode: 503,
      message: 'This service is temporarily unavailable. Try again in a moment.',
    });
    await expect(apiFetch('/example')).rejects.toMatchObject({
      statusCode: 0,
      message: 'Could not connect to SABTRACK. Check your connection and try again.',
    });
  });

  it('retains actionable validation without serializing submitted values', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
      detail: [{ msg: 'Enter a valid date.', input: 'sensitive value' }, { input: 'another secret' }],
    }), { status: 422 }));
    await expect(apiFetch('/example')).rejects.toMatchObject({ statusCode: 422, message: 'Enter a valid date.' });
  });

  it('uses the backend retry timer and handles a non-JSON multipart gateway error', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '37' } }))
      .mockResolvedValueOnce(new Response('<h1>Gateway Timeout</h1>', { status: 504 }));
    await expect(apiFetch('/example')).rejects.toMatchObject({ statusCode: 429, retryAfterSeconds: 37 });
    const file = new File(['test'], 'example.png', { type: 'image/png' });
    await expect(scanGovernmentId(file, 'PHILIPPINE_NATIONAL_ID')).rejects.toMatchObject({
      statusCode: 504,
      message: 'The service took too long to respond. Check your connection before trying again.',
    });
  });
});
