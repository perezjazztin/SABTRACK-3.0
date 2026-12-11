import type { Metadata } from 'next';
import { AnnouncementDetails } from '@/components/public-services/Announcements';

export const metadata: Metadata = { title: 'Announcement' };

export default async function AnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AnnouncementDetails key={id} id={id} />;
}
