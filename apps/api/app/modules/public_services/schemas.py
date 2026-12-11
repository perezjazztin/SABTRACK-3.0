from datetime import datetime, timezone

from pydantic import BaseModel, field_validator

from app.modules.announcements.models import AnnouncementCategory
from app.modules.announcements.sanitizer import sanitize_announcement_html, sanitize_announcement_title
from app.modules.schedules.models import AdvisoryType, DayOfWeek, WasteType


class PublicVisibility(BaseModel):
    is_public: bool


class PublicSchedule(BaseModel):
    id: int
    area_id: int
    area_name: str
    day_of_week: DayOfWeek
    waste_type: WasteType
    start_time: str
    end_time: str


class PublicAdvisory(BaseModel):
    id: int
    area_id: int | None
    area_name: str | None
    title: str
    message: str
    advisory_type: AdvisoryType
    effective_date: str


class PublicCollectionSchedules(BaseModel):
    schedules: list[PublicSchedule]
    advisories: list[PublicAdvisory]


class PublicAnnouncement(BaseModel):
    id: int
    title: str
    content: str
    category: AnnouncementCategory
    is_pinned: bool
    published_by: str = "Barangay Sabang"
    created_at: datetime
    published_at: datetime | None = None

    @field_validator("title")
    @classmethod
    def sanitize_title(cls, value: str) -> str:
        return sanitize_announcement_title(value)

    @field_validator("content")
    @classmethod
    def sanitize_content(cls, value: str) -> str:
        return sanitize_announcement_html(value)

    @field_validator("created_at", "published_at")
    @classmethod
    def ensure_publication_timezone(cls, value: datetime | None) -> datetime | None:
        return value if value is None or value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
