const AUTH_PATHS = ['/login', '/register', '/forgot-password'];

export function isAuthRoute(pathname: string | null) {
  return Boolean(pathname && AUTH_PATHS.some((path) => pathname === path || pathname.startsWith(path + '/')));
}
