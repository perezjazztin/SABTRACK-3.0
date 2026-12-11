from datetime import datetime
from typing import Literal, Optional, List
from pydantic import BaseModel, Field, ConfigDict, AwareDatetime, field_validator, model_validator
from app.core.pagination import PageInfo

from app.modules.announcements.models import AnnouncementCategory
from app.modules.announcements.sanitizer import (
    announcement_html_to_plain_text,
    sanitize_announcement_html,
    sanitize_announcement_title,
)


def _validate_announcement_title(value: str) -> str:
    clean = sanitize_announcement_title(value)
    if len(clean) < 5:
        raise ValueError("Announcement headline must be at least 5 characters long.")
    if len(clean) > 200:
        raise ValueError("Announcement headline cannot exceed 200 characters.")
    return clean


def _validate_announcement_content(value: str) -> str:
    sanitized = sanitize_announcement_html(value)
    plain = announcement_html_to_plain_text(sanitized)
    if len(plain) < 10:
        raise ValueError("Announcement content must contain at least 10 readable characters.")
    if len(sanitized) > 5000:
        raise ValueError("Formatted announcement content exceeds the 5,000-character storage limit.")
    return sanitized


class PublicationOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publication_action: Literal["draft", "schedule", "publish"] | None = None
    scheduled_at: AwareDatetime | None = None

    @field_validator("scheduled_at", mode="before")
    @classmethod
    def require_datetime(cls, value):
        if isinstance(value, str):
            try:
                return datetime.fromisoformat(value.replace("Z", "+00:00"))
            except ValueError as error:
                raise ValueError("Enter a valid ISO publication date and time with a timezone.") from error
        if value is not None and not isinstance(value, (str, datetime)):
            raise ValueError("Enter a publication date and time with a timezone.")
        return value

    @model_validator(mode="after")
    def validate_schedule(self):
        if (self.publication_action == "schedule") != (self.scheduled_at is not None):
            raise ValueError("Specify a publication date and time when scheduling.")
        return self


def _draft_title(value: str) -> str:
    clean = sanitize_announcement_title(value)
    if not clean:
        raise ValueError("Enter an announcement headline.")
    return clean


def _draft_content(value: str) -> str:
    clean = sanitize_announcement_html(value)
    if len(clean) > 5000:
        raise ValueError("Formatted announcement content exceeds the 5,000-character storage limit.")
    return clean


class AnnouncementCreate(PublicationOptions):
    title: str = Field(..., max_length=200, description="Headline of the announcement")
    content: str = Field(default="", max_length=5000, description="Full formatted or plain-text details")
    category: AnnouncementCategory = Field(default=AnnouncementCategory.GENERAL, description="Advisory topic")
    is_pinned: bool = Field(default=False, description="Whether to feature this at the top of the bulletin")
    is_public: bool = False

    @field_validator("title")
    @classmethod
    def sanitize_title(cls, value: str) -> str:
        return _draft_title(value)

    @field_validator("content")
    @classmethod
    def sanitize_content(cls, value: str) -> str:
        return _draft_content(value)


# Request schema for updating an active announcement without re-broadcasting alerts.
class AnnouncementUpdate(PublicationOptions):
    title: Optional[str] = Field(default=None, max_length=200)
    content: Optional[str] = Field(default=None, max_length=5000)
    expected_updated_at: AwareDatetime | None = None
    category: Optional[AnnouncementCategory] = None
    is_pinned: Optional[bool] = None
    is_public: Optional[bool] = None

    @field_validator("title")
    @classmethod
    def sanitize_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _draft_title(value)

    @field_validator("content")
    @classmethod
    def sanitize_content(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _draft_content(value)


class AnnouncementLifecycleReasonRequest(BaseModel):
    """Optional or required remarks recorded when archiving or restoring an announcement."""
    reason: Optional[str] = Field(default=None, max_length=500)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


# Response schema returning announcement details with lifecycle & role-scoped attribution.
class AnnouncementRead(BaseModel):
    id: int
    title: str
    content: str
    category: AnnouncementCategory
    is_pinned: bool
    is_active: bool
    is_public: bool
    is_demo_data: bool
    author_id: Optional[int] = None
    author_name: str
    published_by: str = "Barangay Sabang"
    creator_role: Optional[str] = None
    creator_account_status: Optional[Literal["ACTIVE", "DEACTIVATED", "ARCHIVED", "UNAVAILABLE"]] = None
    last_editor_name: Optional[str] = None
    last_editor_role: Optional[str] = None
    published_by_name: Optional[str] = None
    published_at: Optional[datetime] = None
    publication_status: Literal["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"] = "PUBLISHED"
    scheduled_at: Optional[datetime] = None
    scheduled_by_name: Optional[str] = None
    schedule_review_reason: Optional[str] = None
    archived_at: Optional[datetime] = None
    archived_by_name: Optional[str] = None
    archive_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# Envelope schema returning paginated announcement list.
class AnnouncementListResponse(BaseModel):
    items: List[AnnouncementRead]
    total: int
    pagination: PageInfo | None = None
    counts: dict[str, int] | None = None
