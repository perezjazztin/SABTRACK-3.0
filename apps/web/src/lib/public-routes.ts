export const PUBLIC_SERVICES = [
  { label: 'Collection Schedules', href: '/collection-schedules' },
  { label: 'Announcements', href: '/announcements' },
] as const;

export function isPublicServicePath(pathname: string, href?: string): boolean {
  if (href) return pathname === href || pathname.startsWith(href + '/');
  return PUBLIC_SERVICES.some((service) => isPublicServicePath(pathname, service.href));
}
