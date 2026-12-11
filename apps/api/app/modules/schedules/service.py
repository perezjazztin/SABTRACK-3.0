from datetime import date, datetime, time, timedelta, timezone
from typing import Optional, List, Tuple, Dict
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import select, and_, or_

from app.modules.schedules.models import (
    Schedule,
    ScheduleAdvisory,
    ScheduleNotificationSubscription,
    DayOfWeek,
)
from app.modules.schedules.schemas import ScheduleCreate, ScheduleUpdate, ScheduleRead, AdvisoryCreate, AdvisoryRead
from app.modules.areas.models import Area
from app.modules.identity.models import User
from app.modules.notifications.service import email_service
from app.core.logging import logger


# Fetches collection schedules filtered optionally by area, day of week, or active status.
def get_schedules(
    db: Session,
    area_id: Optional[int] = None,
    day_of_week: Optional[DayOfWeek] = None,
    active_only: bool = True,
) -> List[ScheduleRead]:
    # Builds query joining Area model to avoid N+1 query overhead.
    stmt = (
        select(Schedule)
        .options(joinedload(Schedule.area))
        .order_by(Schedule.day_of_week, Schedule.start_time)
    )

    filters = []
    if active_only:
        filters.append(Schedule.is_active == True)
    if area_id is not None:
        filters.append(Schedule.area_id == area_id)
    if day_of_week is not None:
        filters.append(Schedule.day_of_week == day_of_week)

    # Applies combined query filters if present.
    if filters:
        stmt = stmt.where(and_(*filters))

    results = db.scalars(stmt).all()
    items = []
    for s in results:
        items.append(
            ScheduleRead(
                id=s.id,
                area_id=s.area_id,
                area_name=s.area.name if s.area else None,
                area_code=s.area.code if s.area else None,
                day_of_week=s.day_of_week,
                waste_type=s.waste_type,
                start_time=s.start_time,
                end_time=s.end_time,
                notes=s.notes,
                is_active=s.is_active,
                is_public=s.is_public,
                is_demo_data=s.is_demo_data,
                created_at=s.created_at,
                updated_at=s.updated_at,
            )
        )
    return items


# Persists a new pickup schedule after validating that the associated purok area exists.
def create_schedule(db: Session, payload: ScheduleCreate) -> ScheduleRead:
    # Verify area exists
    area = db.scalar(select(Area).where(Area.id == payload.area_id))
    if not area:
        raise ValueError(f"Area with id {payload.area_id} does not exist.")

    schedule = Schedule(
        area_id=payload.area_id,
        day_of_week=payload.day_of_week,
        waste_type=payload.waste_type,
        start_time=payload.start_time,
        end_time=payload.end_time,
        notes=payload.notes,
        is_public=payload.is_public,
        is_active=True,
        is_demo_data=True,
    )
    # Adds entity to unit of work and commits changes to database.
    db.add(schedule)
    db.commit()
    db.refresh(schedule)

    return ScheduleRead(
        id=schedule.id,
        area_id=schedule.area_id,
        area_name=area.name,
        area_code=area.code,
        day_of_week=schedule.day_of_week,
        waste_type=schedule.waste_type,
        start_time=schedule.start_time,
        end_time=schedule.end_time,
        notes=schedule.notes,
        is_active=schedule.is_active,
        is_public=schedule.is_public,
        is_demo_data=schedule.is_demo_data,
        created_at=schedule.created_at,
        updated_at=schedule.updated_at,
    )



# Modifies attributes of an existing schedule record and refreshes ORM state.
def update_schedule(db: Session, schedule_id: int, payload: ScheduleUpdate) -> Tuple[Optional[ScheduleRead], bool]:
    """Updates an existing collection timetable entry."""
    schedule = db.get(Schedule, schedule_id)
    if not schedule:
        return None, False

    if payload.area_id is not None:
        area = db.get(Area, payload.area_id)
        if not area or not area.is_active:
            raise ValueError(f"Area with ID {payload.area_id} does not exist or is inactive.")
        schedule.area_id = payload.area_id

    if payload.day_of_week is not None:
        schedule.day_of_week = payload.day_of_week
    if payload.waste_type is not None:
        schedule.waste_type = payload.waste_type
    if payload.start_time is not None:
        schedule.start_time = payload.start_time.strip()
    if payload.end_time is not None:
        schedule.end_time = payload.end_time.strip()
    if payload.notes is not None:
        schedule.notes = payload.notes.strip() if payload.notes else None
    if payload.is_active is not None:
        schedule.is_active = payload.is_active
    operational_change = db.is_modified(schedule, include_collections=False)
    if payload.is_public is not None:
        schedule.is_public = payload.is_public

    db.add(schedule)
    db.commit()
    db.refresh(schedule)

    return ScheduleRead(
        id=schedule.id,
        area_id=schedule.area_id,
        area_name=schedule.area.name if schedule.area else None,
        area_code=schedule.area.code if schedule.area else None,
        day_of_week=schedule.day_of_week,
        waste_type=schedule.waste_type,
        start_time=schedule.start_time,
        end_time=schedule.end_time,
        notes=schedule.notes,
        is_active=schedule.is_active,
        is_public=schedule.is_public,
        is_demo_data=schedule.is_demo_data,
        created_at=schedule.created_at,
        updated_at=schedule.updated_at,
    ), operational_change

# Soft-deletes a schedule by setting active status to False instead of hard-deleting records.
def deactivate_schedule(db: Session, schedule_id: int) -> bool:
    schedule = db.scalar(select(Schedule).where(Schedule.id == schedule_id))
    if not schedule:
        return False
    schedule.is_active = False
    db.commit()
    return True


def get_advisories(
    db: Session,
    area_id: Optional[int] = None,
    active_only: bool = True,
) -> List[AdvisoryRead]:
    stmt = (
        select(ScheduleAdvisory)
        .options(
            joinedload(ScheduleAdvisory.area),
            joinedload(ScheduleAdvisory.creator),
        )
        .order_by(ScheduleAdvisory.created_at.desc())
    )

    filters = []
    if active_only:
        filters.append(ScheduleAdvisory.is_active == True)
    if area_id is not None:
        # Include area-specific advisories + barangay-wide (area_id is None)
        filters.append(or_(ScheduleAdvisory.area_id == area_id, ScheduleAdvisory.area_id.is_(None)))

    if filters:
        stmt = stmt.where(and_(*filters))

    results = db.scalars(stmt).all()
    items = []
    for a in results:
        items.append(
            AdvisoryRead(
                id=a.id,
                area_id=a.area_id,
                area_name=a.area.name if a.area else "Barangay-wide",
                title=a.title,
                message=a.message,
                advisory_type=a.advisory_type,
                effective_date=a.effective_date,
                created_by_name=a.creator.full_name if a.creator else "Barangay Official",
                is_active=a.is_active,
                is_public=a.is_public,
                created_at=a.created_at,
            )
        )
    return items


def create_advisory(db: Session, payload: AdvisoryCreate, user_id: int) -> AdvisoryRead:
    area_name = "Barangay-wide"
    if payload.area_id:
        area = db.scalar(select(Area).where(Area.id == payload.area_id))
        if not area:
            raise ValueError(f"Area with id {payload.area_id} does not exist.")
        area_name = area.name

    user = db.scalar(select(User).where(User.id == user_id))
    creator_name = user.full_name if user else "Barangay Official"

    advisory = ScheduleAdvisory(
        area_id=payload.area_id,
        title=payload.title,
        message=payload.message,
        advisory_type=payload.advisory_type,
        effective_date=payload.effective_date,
        is_public=payload.is_public,
        created_by_id=user_id,
        is_active=True,
        is_demo_data=True,
    )
    db.add(advisory)
    db.commit()
    db.refresh(advisory)

    return AdvisoryRead(
        id=advisory.id,
        area_id=advisory.area_id,
        area_name=area_name,
        title=advisory.title,
        message=advisory.message,
        advisory_type=advisory.advisory_type,
        effective_date=advisory.effective_date,
        created_by_name=creator_name,
        is_active=advisory.is_active,
        is_public=advisory.is_public,
        created_at=advisory.created_at,
    )


def deactivate_advisory(db: Session, advisory_id: int) -> Optional[AdvisoryRead]:
    """Soft-deletes an active route advisory and returns its snapshot for notifications."""
    advisory = db.scalar(
        select(ScheduleAdvisory)
        .options(
            joinedload(ScheduleAdvisory.area),
            joinedload(ScheduleAdvisory.creator),
        )
        .where(ScheduleAdvisory.id == advisory_id, ScheduleAdvisory.is_active == True)
    )
    if not advisory:
        return None
    advisory.is_active = False
    db.commit()
    return AdvisoryRead(
        id=advisory.id,
        area_id=advisory.area_id,
        area_name=advisory.area.name if advisory.area else "Barangay-wide",
        title=advisory.title,
        message=advisory.message,
        advisory_type=advisory.advisory_type,
        effective_date=advisory.effective_date,
        created_by_name=advisory.creator.full_name if advisory.creator else "Barangay Official",
        is_active=advisory.is_active,
        is_public=advisory.is_public,
        created_at=advisory.created_at,
    )


DAY_TO_WEEKDAY: Dict[DayOfWeek, int] = {
    DayOfWeek.MONDAY: 0,
    DayOfWeek.TUESDAY: 1,
    DayOfWeek.WEDNESDAY: 2,
    DayOfWeek.THURSDAY: 3,
    DayOfWeek.FRIDAY: 4,
    DayOfWeek.SATURDAY: 5,
    DayOfWeek.SUNDAY: 6,
}


def manila_now() -> datetime:
    """Returns current timestamp in Barangay Sabang local time (Asia/Manila, UTC+8)."""
    try:
        return datetime.now(ZoneInfo("Asia/Manila"))
    except ZoneInfoNotFoundError:
        return datetime.now(timezone(timedelta(hours=8)))


def _is_past_collection_end(end_time_str: str, now_local: datetime) -> bool:
    """Checks if local time has already passed the schedule's collection end window."""
    raw = (end_time_str or "").strip()
    for fmt in ("%I:%M %p", "%H:%M:%S", "%H:%M"):
        try:
            end_t: time = datetime.strptime(raw, fmt).time()
            return now_local.time() > end_t
        except ValueError:
            continue
    return False


def _next_collection_date(day_of_week: DayOfWeek, start_from: date) -> date:
    """Computes the next calendar date >= start_from matching day_of_week."""
    target_wd = DAY_TO_WEEKDAY[day_of_week]
    delta = (target_wd - start_from.weekday()) % 7
    return start_from + timedelta(days=delta)


def subscribe_schedule_reminder(
    db: Session,
    schedule: Schedule,
    recipient_email: str,
    user_id: Optional[int] = None,
    resident_name: Optional[str] = None,
    now_local: Optional[datetime] = None,
) -> Tuple[ScheduleNotificationSubscription, str, date, bool]:
    """Save the subscription and send its first email before reporting the result."""
    clean_email = recipient_email.strip().lower()
    sub = db.scalar(
        select(ScheduleNotificationSubscription).where(
            ScheduleNotificationSubscription.schedule_id == schedule.id,
            ScheduleNotificationSubscription.recipient_email == clean_email,
        )
    )
    if not sub:
        sub = ScheduleNotificationSubscription(
            schedule_id=schedule.id,
            user_id=user_id,
            recipient_email=clean_email,
            resident_name=resident_name,
            is_active=True,
        )
        db.add(sub)
    else:
        sub.is_active = True
        if user_id is not None:
            sub.user_id = user_id
        if resident_name:
            sub.resident_name = resident_name

    current = now_local or manila_now()
    today = current.date()
    tomorrow = today + timedelta(days=1)
    target_wd = DAY_TO_WEEKDAY[schedule.day_of_week]

    if tomorrow.weekday() == target_wd:
        if sub.last_day_before_sent_for_date != tomorrow:
            stage, target_date = "DAY_BEFORE", tomorrow
        else:
            stage, target_date = "CONFIRMED", tomorrow
    elif today.weekday() == target_wd and not _is_past_collection_end(schedule.end_time, current):
        if sub.last_on_day_sent_for_date != today:
            stage, target_date = "ON_DAY", today
        else:
            stage, target_date = "CONFIRMED", today
    else:
        search_start = tomorrow if today.weekday() == target_wd else today
        stage, target_date = "CONFIRMED", _next_collection_date(schedule.day_of_week, search_start)

    db.commit()
    sent = email_service.send_schedule_reminder(
        to_email=clean_email,
        resident_name=resident_name,
        day_of_week=schedule.day_of_week.value,
        waste_type=schedule.waste_type.value,
        collection_time=f"{schedule.start_time} - {schedule.end_time}",
        area_name=schedule.area.name if schedule.area else "All Barangay Sectors",
        reminder_stage=stage,
        collection_date_str=target_date.strftime("%B %d, %Y"),
    )
    if sent and stage in ("DAY_BEFORE", "ON_DAY"):
        if stage == "DAY_BEFORE":
            sub.last_day_before_sent_for_date = target_date
        else:
            sub.last_on_day_sent_for_date = target_date
        db.commit()
    return sub, stage, target_date, sent


def dispatch_due_schedule_reminders(
    db: Session,
    now_local: Optional[datetime] = None,
) -> Dict[str, int]:
    """Dispatches due DAY_BEFORE and ON_DAY collection email reminders without duplicate sends."""
    current = now_local or manila_now()
    today = current.date()
    tomorrow = today + timedelta(days=1)

    stmt = (
        select(ScheduleNotificationSubscription)
        .join(Schedule, ScheduleNotificationSubscription.schedule_id == Schedule.id)
        .options(joinedload(ScheduleNotificationSubscription.schedule).joinedload(Schedule.area))
        .where(
            ScheduleNotificationSubscription.is_active == True,
            Schedule.is_active == True,
        )
    )
    subscriptions = db.scalars(stmt).all()

    day_before_sent = 0
    on_day_sent = 0

    try:
        for sub in subscriptions:
            sched = sub.schedule
            if not sched:
                continue

            target_wd = DAY_TO_WEEKDAY[sched.day_of_week]
            area_name = sched.area.name if sched.area else "All Barangay Sectors"
            collection_time = f"{sched.start_time} - {sched.end_time}"

            # 1. Day-before notification
            if tomorrow.weekday() == target_wd and sub.last_day_before_sent_for_date != tomorrow:
                try:
                    sent = email_service.send_schedule_reminder(
                        to_email=sub.recipient_email,
                        resident_name=sub.resident_name,
                        day_of_week=sched.day_of_week.value,
                        waste_type=sched.waste_type.value,
                        collection_time=collection_time,
                        area_name=area_name,
                        reminder_stage="DAY_BEFORE",
                        collection_date_str=tomorrow.strftime("%B %d, %Y"),
                    )
                    if sent:
                        sub.last_day_before_sent_for_date = tomorrow
                        day_before_sent += 1
                except Exception as exc:
                    logger.warning("Failed day-before reminder for %s: %s", sub.recipient_email, exc)

            # 2. On-day notification (only before collection window closes)
            if (
                today.weekday() == target_wd
                and sub.last_on_day_sent_for_date != today
                and not _is_past_collection_end(sched.end_time, current)
            ):
                try:
                    sent = email_service.send_schedule_reminder(
                        to_email=sub.recipient_email,
                        resident_name=sub.resident_name,
                        day_of_week=sched.day_of_week.value,
                        waste_type=sched.waste_type.value,
                        collection_time=collection_time,
                        area_name=area_name,
                        reminder_stage="ON_DAY",
                        collection_date_str=today.strftime("%B %d, %Y"),
                    )
                    if sent:
                        sub.last_on_day_sent_for_date = today
                        on_day_sent += 1
                except Exception as exc:
                    logger.warning("Failed on-day reminder for %s: %s", sub.recipient_email, exc)
    finally:
        if day_before_sent or on_day_sent:
            db.commit()
            logger.info(
                "Dispatched schedule reminders: day_before=%s, on_day=%s",
                day_before_sent,
                on_day_sent,
            )

    return {"day_before_sent": day_before_sent, "on_day_sent": on_day_sent}
