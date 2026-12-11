from datetime import datetime, timezone
from enum import Enum
from sqlalchemy import (
    String,
    Text,
    DateTime,
    Boolean,
    Integer,
    Index,
    CheckConstraint,
    ForeignKey,
    false,
    Enum as SQLEnum,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.modules.identity.models import User


# Broad topical categories for barangay official announcements.
class AnnouncementCategory(str, Enum):
    GENERAL = "GENERAL"
    CLEANUP_DRIVE = "CLEANUP_DRIVE"
    HOLIDAY_SCHEDULE = "HOLIDAY_SCHEDULE"
    EMERGENCY = "EMERGENCY"
    POLICY_UPDATE = "POLICY_UPDATE"


class PublicationState(str, Enum):
    DRAFT = "DRAFT"
    SCHEDULED = "SCHEDULED"
    PUBLISHED = "PUBLISHED"


# Database model storing public bulletins, cleanup drives, and community advisories.
class Announcement(Base):
    """Official ecological, scheduling, and community announcements published by Barangay Sabang."""
    __tablename__ = "announcements"
    __table_args__ = (
        Index("ix_announcements_due_publication", "publication_state", "is_active", "scheduled_at"),
        CheckConstraint(
            "publication_state IN ('DRAFT', 'SCHEDULED', 'PUBLISHED') AND "
            "(publication_state != 'SCHEDULED' OR scheduled_at IS NOT NULL)",
            name="ck_announcements_publication_state",
        ),
    )

    # Primary key identifier.
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[AnnouncementCategory] = mapped_column(
        SQLEnum(AnnouncementCategory, native_enum=False, length=30),
        default=AnnouncementCategory.GENERAL,
        nullable=False,
        index=True,
    )
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Foreign key referencing the staff user who originally created the announcement.
    author_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    creator_name_snapshot: Mapped[str | None] = mapped_column(String(150), nullable=True)
    creator_role_snapshot: Mapped[str | None] = mapped_column(String(50), nullable=True)
    last_editor_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    last_editor_name_snapshot: Mapped[str | None] = mapped_column(String(150), nullable=True)
    last_editor_role_snapshot: Mapped[str | None] = mapped_column(String(50), nullable=True)
    published_by_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    published_by_name_snapshot: Mapped[str | None] = mapped_column(String(150), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    publication_state: Mapped[PublicationState] = mapped_column(
        SQLEnum(PublicationState, native_enum=False, length=12),
        default=PublicationState.PUBLISHED, server_default=PublicationState.PUBLISHED.value, nullable=False,
    )
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    scheduled_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", name="fk_announcements_scheduled_by", ondelete="SET NULL")
    )
    scheduled_by_name_snapshot: Mapped[str | None] = mapped_column(String(150))
    schedule_review_reason: Mapped[str | None] = mapped_column(String(250))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    archived_by_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    archive_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships linking original creator, last editor, publisher, and archiving actor.
    author = relationship("User", foreign_keys=[author_id])
    last_editor = relationship("User", foreign_keys=[last_editor_id])
    published_by = relationship("User", foreign_keys=[published_by_id])
    archived_by = relationship("User", foreign_keys=[archived_by_id])
