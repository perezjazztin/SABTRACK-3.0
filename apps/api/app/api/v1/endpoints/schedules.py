import re
import uuid
from typing import List, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from app.modules.notifications.service import email_service
from app.modules.notifications.user_notifications import (
    create_notifications_for_users,
    get_active_user_ids_by_roles,
    resolve_entity_notifications,
)
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import disable_cache, get_current_user, require_permission, verify_csrf
from app.core.security import Permission, UserRole
from app.core.logging import logger
from app.core.websocket import ws_manager
from app.modules.identity.models import User
from app.modules.areas.models import Area
from app.modules.public_services.schemas import PublicVisibility
from app.modules.schedules.models import DayOfWeek, Schedule, ScheduleAdvisory
from app.modules.schedules.schemas import (
    ScheduleCreate,
    ScheduleUpdate,
    ScheduleRead,
    ScheduleListResponse,
    AdvisoryCreate,
    AdvisoryRead,
    AdvisoryListResponse,
    ScheduleNotificationRequest,
    ScheduleNotificationResponse,
)
from app.modules.schedules.service import (
    create_schedule,
    update_schedule,
    get_schedules,
    deactivate_schedule,
    create_advisory,
    get_advisories,
    deactivate_advisory,
    subscribe_schedule_reminder,
)

router = APIRouter(dependencies=[Depends(disable_cache)])

_REMINDER_EMAIL_PATTERN = re.compile(
    r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@"
    r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
)


# GET endpoint listing collection schedules filtered optionally by purok or weekday.
@router.get(
    "",
    response_model=ScheduleListResponse,
    summary="List active collection schedules",
    dependencies=[Depends(get_current_user)],
)
def list_schedules_endpoint(
    area_id: Optional[int] = Query(None, description="Filter by operational area/purok ID"),
    day_of_week: Optional[int] = Query(None, ge=0, le=6, description="Filter by day (0=Monday..6=Sunday)"),
    db: Session = Depends(get_db),
):
    """Retrieve all recurring collection schedules, filterable by area or day."""
    day = list(DayOfWeek)[day_of_week] if day_of_week is not None else None
    items = get_schedules(db, area_id=area_id, day_of_week=day, active_only=True)
    return ScheduleListResponse(items=items, total=len(items))


@router.post(
    "",
    response_model=ScheduleRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create collection schedule (Admin only)",
    dependencies=[Depends(verify_csrf)],
)
def create_schedule_endpoint(
    payload: ScheduleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.SCHEDULES_MANAGE)),
):
    """Create a new collection timetable slot for an area. Requires `schedules:manage` permission."""
    try:
        schedule = create_schedule(db, payload)
        recipient_ids = get_active_user_ids_by_roles(
            db,
            [UserRole.RESIDENT, UserRole.BARANGAY_STAFF],
            exclude_user_id=current_user.id,
            resident_area_id=schedule.area_id,
        )
        create_notifications_for_users(
            db,
            recipient_ids,
            module="schedules",
            sub_key=None,
            event_type="SCHEDULE_CREATED",
            entity_type="schedule",
            entity_id=schedule.id,
            dedup_key=f"schedule_created:{schedule.id}",
            title=f"New Collection Schedule: {schedule.day_of_week.value.title()}",
            message=f"{schedule.area_name or 'Barangay Sabang'} · {schedule.waste_type.value.replace('_', ' ').title()} ({schedule.start_time} - {schedule.end_time})",
        )
        ws_manager.broadcast_sync({"type": "SCHEDULE_CREATED", "entity": "schedules"}, authenticated_only=True)
        return schedule
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put(
    "/{schedule_id}",
    response_model=ScheduleRead,
    status_code=status.HTTP_200_OK,
    summary="Update collection schedule (Admin only)",
    dependencies=[Depends(verify_csrf)],
)
def update_schedule_endpoint(
    schedule_id: int,
    payload: ScheduleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.SCHEDULES_MANAGE)),
):
    """Update an existing collection timetable entry. Requires `schedules:manage` permission."""
    try:
        schedule, operational_change = update_schedule(db, schedule_id, payload)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    if not schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Schedule with ID {schedule_id} not found.",
        )
    if not operational_change:
        ws_manager.broadcast_sync({"type": "SCHEDULE_VISIBILITY_UPDATED", "entity": "schedules"}, authenticated_only=True)
        return schedule

    recipient_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.RESIDENT, UserRole.BARANGAY_STAFF],
        exclude_user_id=current_user.id,
        resident_area_id=schedule.area_id,
    )
    create_notifications_for_users(
        db,
        recipient_ids,
        module="schedules",
        sub_key=None,
        event_type="SCHEDULE_UPDATED",
        entity_type="schedule",
        entity_id=schedule.id,
        dedup_key=f"schedule_updated:{schedule.id}:{uuid.uuid4().hex[:10]}",
        title=f"Schedule Updated: {schedule.day_of_week.value.title()}",
        message=f"{schedule.area_name or 'Barangay Sabang'} · {schedule.waste_type.value.replace('_', ' ').title()} ({schedule.start_time} - {schedule.end_time})",
    )
    ws_manager.broadcast_sync({"type": "SCHEDULE_UPDATED", "entity": "schedules", "id": schedule_id}, authenticated_only=True)
    return schedule


@router.delete(
    "/{schedule_id}",
    status_code=status.HTTP_200_OK,
    summary="Deactivate collection schedule (Admin only)",
    dependencies=[Depends(verify_csrf)],
)
def delete_schedule_endpoint(
    schedule_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.SCHEDULES_MANAGE)),
):
    """Deactivate an existing collection timetable entry. Requires `schedules:manage` permission."""
    success = deactivate_schedule(db, schedule_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Schedule with ID {schedule_id} not found.",
        )
    recipient_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.RESIDENT, UserRole.BARANGAY_STAFF],
        exclude_user_id=current_user.id,
    )
    create_notifications_for_users(
        db,
        recipient_ids,
        module="schedules",
        sub_key=None,
        event_type="SCHEDULE_DEACTIVATED",
        entity_type="schedule",
        entity_id=schedule_id,
        dedup_key=f"schedule_deactivated:{schedule_id}",
        title="Collection Schedule Updated",
        message=f"Collection timetable slot #{schedule_id} was deactivated.",
    )
    ws_manager.broadcast_sync({"type": "SCHEDULE_DEACTIVATED", "entity": "schedules", "id": schedule_id}, authenticated_only=True)
    return {"message": "Schedule deactivated successfully", "id": schedule_id}


@router.post(
    "/{schedule_id}/notify",
    response_model=ScheduleNotificationResponse,
    status_code=status.HTTP_200_OK,
    summary="Subscribe to email reminders for a collection schedule",
    dependencies=[Depends(verify_csrf)],
)
def subscribe_schedule_notification_endpoint(
    schedule_id: int,
    payload: ScheduleNotificationRequest,
    db: Session = Depends(get_db),
    session_user: User = Depends(get_current_user),
):
    """Register an email address to receive collection day reminders for a schedule slot."""
    target_email = payload.email.strip().lower() if payload.email and payload.email.strip() else None

    if not target_email:
        target_email = session_user.email.strip().lower()

    if not target_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid recipient email address is required to receive collection schedule reminders.",
        )

    if len(target_email.partition("@")[0]) > 64 or not _REMINDER_EMAIL_PATTERN.fullmatch(target_email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The provided email address format is invalid.",
        )

    schedule = db.get(Schedule, schedule_id)
    if not schedule or not schedule.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Collection schedule with ID {schedule_id} was not found or is inactive.",
        )

    area_name = schedule.area.name if schedule.area else "All Barangay Sectors"

    _, reminder_stage, target_date, confirmation_processed = subscribe_schedule_reminder(
        db=db,
        schedule=schedule,
        recipient_email=target_email,
        user_id=session_user.id,
        resident_name=session_user.full_name,
    )

    logger.info(
        "Schedule reminder notification registered: Schedule #%s (%s, %s, %s) -> %s [stage=%s, next=%s]",
        schedule.id,
        schedule.day_of_week.value,
        schedule.waste_type.value,
        area_name,
        target_email,
        reminder_stage,
        target_date.isoformat(),
    )

    preview_saved = confirmation_processed and email_service.delivery_mode_for(target_email) == "dev_simulator"
    if preview_saved:
        message = "Subscription saved for the day before and on the day of collection. Confirmation saved as a local email preview only."
    elif confirmation_processed:
        message = (
            f"Reminder notification registered for {target_email} the day before and on the day of "
            f"{schedule.day_of_week.value} pickup. Confirmation email submitted for delivery."
        )
    else:
        message = "Subscription saved, but SABTRACK could not send the confirmation email."

    return ScheduleNotificationResponse(
        message=message,
        confirmation_sent=confirmation_processed and not preview_saved,
        schedule_id=schedule.id,
        recipient_email=target_email,
        day_of_week=schedule.day_of_week.value,
        waste_type=schedule.waste_type.value,
        collection_time=f"{schedule.start_time} - {schedule.end_time}",
        area_name=area_name,
    )


@router.get(
    "/advisories",
    response_model=AdvisoryListResponse,
    summary="List active collection delay/suspension advisories",
    dependencies=[Depends(get_current_user)],
)
def list_advisories_endpoint(
    area_id: Optional[int] = Query(None, description="Filter by area ID"),
    db: Session = Depends(get_db),
):
    """Retrieve active route modification or delay advisories."""
    items = get_advisories(db, area_id=area_id, active_only=True)
    return AdvisoryListResponse(items=items, total=len(items))


def _queue_advisory_emails(
    db: Session,
    background_tasks: BackgroundTasks,
    recipient_ids: List[int],
    advisory: AdvisoryRead,
    *,
    is_cancelled: bool,
) -> None:
    """Snapshots active recipient emails and queues advisory email dispatch in background."""
    if not recipient_ids:
        return
    recipients = [
        (row.email, row.full_name)
        for row in db.execute(
            select(User.email, User.full_name).where(
                User.id.in_(recipient_ids),
                User.is_active == True,  # noqa: E712
            )
        ).all()
        if row.email
    ]
    if not recipients:
        return
    advisory_type = getattr(advisory.advisory_type, "value", str(advisory.advisory_type))
    advisory_kwargs = dict(
        recipients=recipients,
        advisory_id=advisory.id,
        title=advisory.title,
        message=advisory.message,
        advisory_type=advisory_type,
        area_name=advisory.area_name,
        effective_date=advisory.effective_date,
        author_name=advisory.created_by_name,
        is_cancelled=is_cancelled,
    )
    if settings.VERCEL:
        email_service.send_advisory_broadcast(**advisory_kwargs)
    else:
        background_tasks.add_task(email_service.send_advisory_broadcast, **advisory_kwargs)


@router.post(
    "/advisories",
    response_model=AdvisoryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Broadcast schedule advisory (Admin only)",
    dependencies=[Depends(verify_csrf)],
)
def create_advisory_endpoint(
    payload: AdvisoryCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.SCHEDULES_MANAGE)),
):
    """Publish a collection delay, route modification, or advisory notice."""
    try:
        advisory = create_advisory(db, payload, current_user.id)
        recipient_ids = get_active_user_ids_by_roles(
            db,
            [UserRole.RESIDENT, UserRole.BARANGAY_STAFF],
            exclude_user_id=current_user.id,
            resident_area_id=advisory.area_id,
        )
        create_notifications_for_users(
            db,
            recipient_ids,
            module="schedules",
            sub_key=None,
            event_type="ADVISORY_BROADCAST",
            entity_type="advisory",
            entity_id=advisory.id,
            dedup_key=f"advisory:{advisory.id}",
            title=advisory.title,
            message=advisory.message[:240],
        )
        ws_manager.broadcast_sync({"type": "ADVISORY_BROADCAST", "entity": "schedules", "id": advisory.id}, authenticated_only=True)
        _queue_advisory_emails(db, background_tasks, recipient_ids, advisory, is_cancelled=False)
        return advisory
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.patch(
    "/advisories/{advisory_id}/public-visibility",
    response_model=PublicVisibility,
    dependencies=[Depends(verify_csrf), Depends(require_permission(Permission.SCHEDULES_MANAGE))],
)
def set_advisory_public_visibility(
    advisory_id: int,
    payload: PublicVisibility,
    db: Session = Depends(get_db),
):
    advisory = db.get(ScheduleAdvisory, advisory_id)
    if advisory is None or not advisory.is_active:
        raise HTTPException(status_code=404, detail="Active collection advisory not found.")
    advisory.is_public = payload.is_public
    db.commit()
    ws_manager.broadcast_sync({"type": "ADVISORY_VISIBILITY_UPDATED", "entity": "schedules"}, authenticated_only=True)
    return payload


@router.delete(
    "/advisories/{advisory_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete/deactivate route advisory (Admin only)",
    dependencies=[Depends(verify_csrf)],
)
def delete_advisory_endpoint(
    advisory_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.SCHEDULES_MANAGE)),
):
    """Deactivate an active route advisory and notify affected users via in-app alert and email."""
    advisory = deactivate_advisory(db, advisory_id)
    if not advisory:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Advisory with ID {advisory_id} not found.",
        )

    resolve_entity_notifications(
        db,
        entity_type="advisory",
        entity_id=advisory_id,
    )
    recipient_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.RESIDENT, UserRole.BARANGAY_STAFF],
        exclude_user_id=current_user.id,
        resident_area_id=advisory.area_id,
    )
    create_notifications_for_users(
        db,
        recipient_ids,
        module="schedules",
        sub_key=None,
        event_type="ADVISORY_REMOVED",
        entity_type="advisory",
        entity_id=advisory.id,
        dedup_key=f"advisory_removed:{advisory.id}",
        title=f"Advisory Removed: {advisory.title}",
        message=f"{advisory.area_name or 'Barangay-wide'} · This route advisory has been cleared.",
    )
    ws_manager.broadcast_sync({"type": "ADVISORY_DEACTIVATED", "entity": "schedules", "id": advisory_id}, authenticated_only=True)
    _queue_advisory_emails(db, background_tasks, recipient_ids, advisory, is_cancelled=True)
    return {"message": "Route advisory removed successfully", "id": advisory_id}


@router.get("/areas", summary="List operational areas for scheduling", dependencies=[Depends(get_current_user)])
def list_schedule_areas_endpoint(db: Session = Depends(get_db)):
    """Retrieve all active barangay areas/puroks."""
    areas = db.scalars(select(Area).where(Area.is_active == True).order_by(Area.name)).all()
    return [{"id": a.id, "code": a.code, "name": a.name, "description": a.description} for a in areas]
