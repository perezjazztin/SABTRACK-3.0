import type { AnnouncementItem } from './announcements';
import type { AdvisoryItem, ScheduleItem } from './schedules';

export type PublicAnnouncement = Pick<
  AnnouncementItem, 'id' | 'title' | 'content' | 'category' | 'is_pinned' | 'created_at' | 'published_at'
> & { published_by?: string };

export type PublicSchedule = Pick<
  ScheduleItem, 'id' | 'area_id' | 'day_of_week' | 'waste_type' | 'start_time' | 'end_time'
> & { area_name: string };

export type PublicAdvisory = Pick<
  AdvisoryItem, 'id' | 'title' | 'message' | 'advisory_type' | 'effective_date'
> & { area_id: number | null; area_name: string | null };

export interface PublicCollectionSchedules {
  schedules: PublicSchedule[];
  advisories: PublicAdvisory[];
}
