import { UserRole } from './auth';

// User record representation displayed in administrative user management tables.
export interface AdminUserItem {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  area_id: number | null;
  area_name?: string | null;
  residential_location?: string | null;
  is_active: boolean;
  is_archived?: boolean;
  archived_at?: string | null;
  archived_by_name?: string | null;
  archive_reason?: string | null;
  restored_at?: string | null;
  restored_by_name?: string | null;
  restore_reason?: string | null;
  created_at: string;
}

export interface UserContributionSummary {
  announcements_count: number;
  reports_submitted_count: number;
  report_status_changes_count: number;
  claims_submitted_count: number;
  claims_reviewed_count: number;
  advisories_created_count: number;
  points_ledger_count: number;
  redemptions_submitted_count: number;
  redemptions_reviewed_count: number;
  article_awards_count: number;
  has_protected_records: boolean;
}

export interface UserAuditEntry {
  id: number;
  event_type: string;
  actor_name?: string | null;
  details?: string | null;
  created_at: string;
}

export interface UserDetailItem extends AdminUserItem {
  contributions: UserContributionSummary;
  audit_trail: UserAuditEntry[];
}

// Paginated API response for administrative user directories.
export interface UserListResponse {
  items: AdminUserItem[];
  total: number;
  pagination?: import('@/lib/pagination').PageInfo | null;
  counts?: {
    residents: number;
    personnel: number;
    deactivated: number;
    archived?: number;
  } | null;
}

// Payload schema for creating a new user or staff account.
export interface UserCreatePayload {
  email: string;
  password: string;
  full_name: string;
  role: UserRole;
  area_id?: number | null;
}
