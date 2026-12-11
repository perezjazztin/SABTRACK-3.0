import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, getCsrfToken, scanGovernmentId, setCsrfToken } from '@/lib/api-client';
import { AUTH_SYNC_STORAGE_KEY } from '@/lib/session-sync';

describe('API recovery feedback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem(AUTH_SYNC_STORAGE_KEY);
    setCsrfToken(null);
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

  it('does not clear the new session when an old request returns unauthorized', async () => {
    let respond!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => { respond = resolve; });
    vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(response);
    const event = vi.spyOn(window, 'dispatchEvent');
    window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, 'previous');
    const request = apiFetch('/api/v1/reports/my');
    window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, 'current');
    setCsrfToken('current-csrf');
    respond(new Response(null, { status: 401 }));
    await expect(request).rejects.toMatchObject({ statusCode: 401 });
    expect(event).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'sabtrack:session-expired' }));
    expect(getCsrfToken()).toBe('current-csrf');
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
