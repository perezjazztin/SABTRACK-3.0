// Enumerates bulletin categories for public barangay announcements and advisories.
export type AnnouncementCategory =
  | 'GENERAL'
  | 'CLEANUP_DRIVE'
  | 'HOLIDAY_SCHEDULE'
  | 'EMERGENCY'
  | 'POLICY_UPDATE';

export type CreatorAccountStatus = 'ACTIVE' | 'DEACTIVATED' | 'ARCHIVED' | 'UNAVAILABLE';
export type PublicationStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';
export type PublicationAction = 'draft' | 'schedule' | 'publish';
export type AnnouncementPriority = 'URGENT' | 'PINNED' | 'STANDARD';

// Represents an announcement item with author attribution, pin priority, and lifecycle flags.
export interface AnnouncementItem {
  id: number;
  title: string;
  content: string;
  category: AnnouncementCategory;
  is_pinned: boolean;
  is_active: boolean;
  is_public?: boolean;
  is_demo_data: boolean;
  author_id: number | null;
  author_name: string;
  published_by?: string;
  creator_role?: string | null;
  creator_account_status?: CreatorAccountStatus | null;
  last_editor_name?: string | null;
  last_editor_role?: string | null;
  published_by_name?: string | null;
  published_at?: string | null;
  publication_status?: PublicationStatus;
  scheduled_at?: string | null;
  scheduled_by_name?: string | null;
  schedule_review_reason?: string | null;
  archived_at?: string | null;
  archived_by_name?: string | null;
  archive_reason?: string | null;
  created_at: string;
  updated_at: string;
}

// Response payload containing a paginated list of announcements.
export interface AnnouncementListResponse {
  items: AnnouncementItem[];
  total: number;
  pagination?: import('@/lib/pagination').PageInfo | null;
  counts?: { published: number; pinned: number; emergency: number; archived?: number; draft?: number; scheduled?: number } | null;
}

// Request payload for publishing a new bulletin or emergency advisory.
export interface AnnouncementCreatePayload {
  title: string;
  content: string;
  category: AnnouncementCategory;
  is_pinned?: boolean;
  is_public?: boolean;
  publication_action?: PublicationAction;
  scheduled_at?: string;
}

// Request payload for updating an existing announcement without re-sending publication emails.
export interface AnnouncementUpdatePayload {
  title?: string;
  content?: string;
  category?: AnnouncementCategory;
  is_pinned?: boolean;
  is_public?: boolean;
  publication_action?: PublicationAction;
  scheduled_at?: string;
  expected_updated_at?: string;
}
