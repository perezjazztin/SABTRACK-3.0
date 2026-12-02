export type PersonnelBasePath = '/admin' | '/staff';

/**
 * Returns the canonical portal root path for a given user role.
 */
export function getPortalBasePath(role?: string | null): '/admin' | '/staff' | '/resident' {
  if (role === 'BARANGAY_ADMIN') return '/admin';
  if (role === 'BARANGAY_STAFF') return '/staff';
  return '/resident';
}

/**
 * Resolves the active personnel portal prefix (/staff or /admin) from pathname or user role.
 */
export function getPersonnelBasePath(
  pathname?: string | null,
  role?: string | null
): PersonnelBasePath {
  if (pathname === '/staff' || pathname?.startsWith('/staff/')) return '/staff';
  if (pathname === '/admin' || pathname?.startsWith('/admin/')) return '/admin';
  return role === 'BARANGAY_STAFF' ? '/staff' : '/admin';
}
