from datetime import date, datetime, timezone
from enum import Enum
from typing import Optional
from sqlalchemy import (
    String,
    Text,
    Date,
    DateTime,
    Boolean,
    Integer,
    ForeignKey,
    false,
    Enum as SQLEnum,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


# Days of the week for scheduling waste pickup routines.
class DayOfWeek(str, Enum):
    MONDAY = "MONDAY"
    TUESDAY = "TUESDAY"
    WEDNESDAY = "WEDNESDAY"
    THURSDAY = "THURSDAY"
    FRIDAY = "FRIDAY"
    SATURDAY = "SATURDAY"
    SUNDAY = "SUNDAY"


# Waste segregation streams collected according to Republic Act 9003 guidelines.
class WasteType(str, Enum):
    BIODEGRADABLE = "BIODEGRADABLE"
    NON_BIODEGRADABLE = "NON_BIODEGRADABLE"
    RECYCLABLE = "RECYCLABLE"
    SPECIAL_HAZARDOUS = "SPECIAL_HAZARDOUS"


# Routine collection timetable mapping pickup days and waste types to specific puroks.
class Schedule(Base):
    """Weekly garbage collection schedule tied to a configurable area/purok."""
    __tablename__ = "schedules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    area_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("areas.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    day_of_week: Mapped[DayOfWeek] = mapped_column(
        SQLEnum(DayOfWeek, native_enum=False, length=20),
        nullable=False,
        index=True,
    )
    waste_type: Mapped[WasteType] = mapped_column(
        SQLEnum(WasteType, native_enum=False, length=30),
        nullable=False,
        index=True,
    )
    start_time: Mapped[str] = mapped_column(String(20), nullable=False)  # e.g. "06:00 AM"
    end_time: Mapped[str] = mapped_column(String(20), nullable=False)    # e.g. "09:00 AM"
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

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

    area = relationship("Area")


# Classification for real-time schedule interruptions and service bulletins.
class AdvisoryType(str, Enum):
    DELAY = "DELAY"
    ROUTE_CHANGE = "ROUTE_CHANGE"
    SPECIAL_COLLECTION = "SPECIAL_COLLECTION"
    HOLIDAY_SUSPENSION = "HOLIDAY_SUSPENSION"


# Real-time advisory alerts for collection delays, truck maintenance, or weather disruptions.
class ScheduleAdvisory(Base):
    """Barangay collection delay, truck breakdown, or route modification notice."""
    __tablename__ = "schedule_advisories"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    area_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("areas.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )  # NULL implies barangay-wide advisory
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    advisory_type: Mapped[AdvisoryType] = mapped_column(
        SQLEnum(AdvisoryType, native_enum=False, length=30),
        default=AdvisoryType.DELAY,
        nullable=False,
    )
    effective_date: Mapped[str] = mapped_column(String(30), nullable=False)  # e.g. "2026-10-25"
    created_by_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    area = relationship("Area")
    creator = relationship("User")


# Persistent resident email reminder subscription for weekly collection schedules.
class ScheduleNotificationSubscription(Base):
    """Stores resident reminder subscriptions for day-before and day-of collection emails."""
    __tablename__ = "schedule_notification_subscriptions"
    __table_args__ = (
        UniqueConstraint("schedule_id", "recipient_email", name="uq_schedule_notif_sub_schedule_email"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    schedule_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("schedules.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    recipient_email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    resident_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    # Tracks target collection date (YYYY-MM-DD) already notified to prevent duplicate sends.
    last_day_before_sent_for_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    last_on_day_sent_for_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)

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

    schedule = relationship("Schedule")
    user = relationship("User")
