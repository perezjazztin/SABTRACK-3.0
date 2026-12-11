import type { Metadata } from 'next';
import { CollectionSchedules } from '@/components/public-services/CollectionSchedules';

export const metadata: Metadata = { title: 'Collection Schedules' };

export default function CollectionSchedulesPage() {
  return <CollectionSchedules />;
}
