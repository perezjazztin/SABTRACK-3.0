import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy as middleware, getRequiredRolesForPath } from '@/proxy';

function makeRequest(path: string, sessionCookie?: string): NextRequest {
  const headers = new Headers();
  if (sessionCookie) {
    headers.set('cookie', `sabtrack_session=${sessionCookie}`);
  }
  return new NextRequest(new URL(`http://localhost:3000${path}`), { headers });
}

describe('Next.js Server-Side Middleware Authorization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('maps protected routes strictly to their authorized roles', () => {
    expect(getRequiredRolesForPath('/admin')).toEqual(['BARANGAY_ADMIN']);
    expect(getRequiredRolesForPath('/admin/users')).toEqual(['BARANGAY_ADMIN']);
    expect(getRequiredRolesForPath('/staff')).toEqual(['BARANGAY_STAFF']);
    expect(getRequiredRolesForPath('/staff/reports')).toEqual(['BARANGAY_STAFF']);
    expect(getRequiredRolesForPath('/resident')).toEqual(['RESIDENT']);
    expect(getRequiredRolesForPath('/login')).toBeNull();
  });

  it('redirects unauthenticated requests without session cookie to /login', async () => {
    for (const path of ['/admin', '/admin/users', '/staff', '/resident']) {
      const res = await middleware(makeRequest(path));
      expect(res.status).toBe(307);
      const location = res.headers.get('location') || '';
      expect(location).toContain('/login');
      expect(location).toContain(`redirect=${encodeURIComponent(path)}`);
    }
  });

  it('redirects invalid or expired sessions (401) to /login?expired=1', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(JSON.stringify({ detail: 'Invalid session' }), { status: 401 })
    );

    const res = await middleware(makeRequest('/admin/users', 'stale-token'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login?expired=1');
  });

  it('blocks BARANGAY_STAFF from /admin and /admin/users with HTTP 403 rewrite', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ user: { id: 2, role: 'BARANGAY_STAFF', is_active: true } }),
          { status: 200 }
        )
    );

    const resAdmin = await middleware(makeRequest('/admin', 'staff-token'));
    expect(resAdmin.status).toBe(403);
    expect(resAdmin.headers.get('x-middleware-rewrite')).toContain('/forbidden');

    const resUsers = await middleware(makeRequest('/admin/users', 'staff-token'));
    expect(resUsers.status).toBe(403);
    expect(resUsers.headers.get('x-middleware-rewrite')).toContain('/forbidden');
  });

  it('blocks RESIDENT from /admin and /staff with HTTP 403 rewrite', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ user: { id: 3, role: 'RESIDENT', is_active: true } }),
          { status: 200 }
        )
    );

    for (const path of ['/admin', '/admin/reports', '/staff', '/staff/reports']) {
      const res = await middleware(makeRequest(path, 'resident-token'));
      expect(res.status).toBe(403);
      expect(res.headers.get('x-middleware-rewrite')).toContain('/forbidden');
    }
  });

  it('blocks BARANGAY_ADMIN from /staff and /resident with HTTP 403 rewrite', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ user: { id: 1, role: 'BARANGAY_ADMIN', is_active: true } }),
          { status: 200 }
        )
    );

    for (const path of ['/staff', '/resident']) {
      const res = await middleware(makeRequest(path, 'admin-token'));
      expect(res.status).toBe(403);
      expect(res.headers.get('x-middleware-rewrite')).toContain('/forbidden');
    }
  });

  it('allows each role into its own portal route', async () => {
    const cases: Array<[string, string]> = [
      ['BARANGAY_ADMIN', '/admin/users'],
      ['BARANGAY_STAFF', '/staff/reports'],
      ['RESIDENT', '/resident/reports'],
    ];

    for (const [role, path] of cases) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ user: { id: 10, role, is_active: true } }),
          { status: 200 }
        )
      );
      const res = await middleware(makeRequest(path, 'valid-token'));
      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
    }
  });

  it('keeps protected routes closed when session verification is unavailable', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce(new Response('upstream unavailable', { status: 502 }));

    for (const route of ['/admin/missing', '/resident/missing']) {
      const response = await middleware(makeRequest(route, 'unverified-token'));
      expect(response.status).toBe(503);
      expect(response.headers.get('x-middleware-rewrite')).toBe('http://localhost:3000/service-unavailable');
    }
  });
});
