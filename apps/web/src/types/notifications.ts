export interface UserNotificationItem {
  id: number;
  recipient_id: number;
  module: string;
  sub_key?: string | null;
  event_type: string;
  entity_type: string;
  entity_id: string;
  title: string;
  message?: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface NotificationSummary {
  total_unread: number;
  module_counts: Record<string, number>;
  sub_counts: Record<string, number>;
  unread_entities: Record<string, string[]>;
}

export interface NotificationListResponse {
  items: UserNotificationItem[];
  summary: NotificationSummary;
}

export interface MarkReadResponse {
  marked_count: number;
  summary: NotificationSummary;
}
