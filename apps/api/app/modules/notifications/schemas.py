from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, ConfigDict


class UserNotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    recipient_id: int
    module: str
    sub_key: Optional[str] = None
    event_type: str
    entity_type: str
    entity_id: str
    title: str
    message: Optional[str] = None
    is_read: bool
    read_at: Optional[datetime] = None
    created_at: datetime


class NotificationSummaryResponse(BaseModel):
    total_unread: int
    module_counts: Dict[str, int]
    sub_counts: Dict[str, int]
    unread_entities: Dict[str, List[str]]


class NotificationListResponse(BaseModel):
    items: List[UserNotificationRead]
    summary: NotificationSummaryResponse


class MarkReadRequest(BaseModel):
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    module: Optional[str] = None
    sub_key: Optional[str] = None
    notification_ids: Optional[List[int]] = None


class MarkAllReadRequest(BaseModel):
    module: Optional[str] = None
    sub_key: Optional[str] = None


class MarkReadResponse(BaseModel):
    marked_count: int
    summary: NotificationSummaryResponse
