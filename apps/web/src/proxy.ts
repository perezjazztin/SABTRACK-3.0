import { NextRequest, NextResponse } from 'next/server';

const SESSION_COOKIE_NAME = 'sabtrack_session';

export function getRequiredRolesForPath(pathname: string): string[] | null {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return ['BARANGAY_ADMIN'];
  }
  if (pathname === '/staff' || pathname.startsWith('/staff/')) {
    return ['BARANGAY_STAFF'];
  }
  if (pathname === '/resident' || pathname.startsWith('/resident/')) {
    return ['RESIDENT'];
  }
  return null;
}

export function getModuleNameForPath(pathname: string): string {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return 'Barangay Administrative Portal';
  }
  if (pathname === '/staff' || pathname.startsWith('/staff/')) {
    return 'Barangay Staff Operations Portal';
  }
  if (pathname === '/resident' || pathname.startsWith('/resident/')) {
    return 'Resident Environmental Portal';
  }
  return 'Protected Workspace';
}

function resolveServerApiBaseUrl(): string {
  const configured =
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://127.0.0.1:8000';
  return configured.replace(/\/+$/, '');
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requiredRoles = getRequiredRolesForPath(pathname);
  if (!requiredRoles) {
    return NextResponse.next();
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionToken) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  try {
    const apiBase = resolveServerApiBaseUrl();
    const authRes = await fetch(`${apiBase}/api/v1/auth/me`, {
      method: 'GET',
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
        accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (authRes.status === 401 || authRes.status === 403) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('expired', '1');
      return NextResponse.redirect(loginUrl);
    }

    if (authRes.ok) {
      const data = (await authRes.json()) as {
        user?: { role?: string; is_active?: boolean };
      };
      const user = data?.user;
      if (!user || user.is_active === false || !user.role) {
        const loginUrl = new URL('/login', request.url);
        loginUrl.searchParams.set('expired', '1');
        return NextResponse.redirect(loginUrl);
      }

      if (!requiredRoles.includes(user.role)) {
        const forbiddenUrl = new URL('/forbidden', request.url);
        forbiddenUrl.searchParams.set('required', requiredRoles.join(' or '));
        forbiddenUrl.searchParams.set('role', user.role);
        forbiddenUrl.searchParams.set('module', getModuleNameForPath(pathname));
        // Rewrite with HTTP 403 so the user sees the branded 403 Forbidden screen while preserving server enforcement
        return NextResponse.rewrite(forbiddenUrl, { status: 403 });
      }
    }
  } catch {
    // Allow client ProtectedRoute to render the branded service-unavailable state if API is down.
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/staff/:path*', '/resident/:path*'],
};
