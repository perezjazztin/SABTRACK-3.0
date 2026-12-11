import type { Metadata } from 'next';
import { Announcements } from '@/components/public-services/Announcements';

export const metadata: Metadata = { title: 'Announcements' };

export default function AnnouncementsPage() {
  return <Announcements />;
}
