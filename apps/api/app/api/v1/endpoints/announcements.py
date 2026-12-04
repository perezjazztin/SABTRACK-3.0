from typing import List, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import get_current_user, require_permission, verify_csrf
from app.core.security import Permission, UserRole
from app.core.websocket import ws_manager
from app.modules.identity.models import User
from app.modules.notifications.service import email_service
from app.modules.notifications.user_notifications import (
    create_notifications_for_users,
    get_active_user_ids_by_roles,
    resolve_entity_notifications,
)
from app.modules.announcements.schemas import (
    AnnouncementCreate,
    AnnouncementRead,
    AnnouncementListResponse,
    AnnouncementCategory,
)
from app.modules.announcements.service import (
    create_announcement,
    get_announcements,
    deactivate_announcement,
)

router = APIRouter()


# GET endpoint listing published barangay announcements with optional category filtering.
@router.get(
    "",
    response_model=AnnouncementListResponse,
    summary="List active official barangay announcements",
)
def list_announcements_endpoint(
    category: Optional[AnnouncementCategory] = Query(None, description="Filter by category"),
    active_only: bool = Query(True, description="Filter only active announcements"),
    db: Session = Depends(get_db),
):
    """Retrieve official announcements feed for public and resident viewing."""
    items = get_announcements(db, category=category, active_only=active_only)
    return AnnouncementListResponse(items=items, total=len(items))


@router.post(
    "",
    response_model=AnnouncementRead,
    status_code=status.HTTP_201_CREATED,
    summary="Publish official announcement (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def create_announcement_endpoint(
    payload: AnnouncementCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    """Publish a new barangay announcement. Requires `announcements:manage` permission."""
    announcement = create_announcement(db, payload, current_user.id)

    resident_ids = get_active_user_ids_by_roles(db, [UserRole.RESIDENT])
    create_notifications_for_users(
        db,
        resident_ids,
        module="announcements",
        sub_key=announcement.category.value,
        event_type="ANNOUNCEMENT_PUBLISHED",
        entity_type="announcement",
        entity_id=announcement.id,
        dedup_key=f"announcement:{announcement.id}",
        title=announcement.title,
        message=announcement.content[:240],
    )

    staff_admin_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN],
        exclude_user_id=current_user.id,
    )
    create_notifications_for_users(
        db,
        staff_admin_ids,
        module="announcements",
        sub_key=None,
        event_type="ANNOUNCEMENT_PUBLISHED",
        entity_type="announcement",
        entity_id=announcement.id,
        dedup_key=f"announcement:{announcement.id}",
        title=announcement.title,
        message=announcement.content[:240],
    )

    ws_manager.broadcast_sync({
        "type": "ANNOUNCEMENT_PUBLISHED",
        "entity": "announcements",
        "id": announcement.id,
    })

    # Snapshot active user recipients before the request DB session closes.
    recipients = [
        (row.email, row.full_name)
        for row in db.execute(
            select(User.email, User.full_name).where(User.is_active == True)  # noqa: E712
        ).all()
        if row.email
    ]
    if recipients:
        broadcast_kwargs = dict(
            recipients=recipients,
            announcement_id=announcement.id,
            title=announcement.title,
            content=announcement.content,
            category=announcement.category.value,
            author_name=announcement.author_name,
            is_pinned=announcement.is_pinned,
        )
        if settings.VERCEL:
            email_service.send_announcement_broadcast(**broadcast_kwargs)
        else:
            background_tasks.add_task(email_service.send_announcement_broadcast, **broadcast_kwargs)

    return announcement


@router.delete(
    "/{announcement_id}",
    status_code=status.HTTP_200_OK,
    summary="Deactivate announcement (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def delete_announcement_endpoint(
    announcement_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    """Deactivate an existing announcement. Requires `announcements:manage` permission."""
    success = deactivate_announcement(db, announcement_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Announcement with ID {announcement_id} not found.",
        )
    resolve_entity_notifications(
        db,
        entity_type="announcement",
        entity_id=announcement_id,
    )
    ws_manager.broadcast_sync({
        "type": "ANNOUNCEMENT_DEACTIVATED",
        "entity": "announcements",
        "id": announcement_id,
    })
    return {"message": "Announcement deactivated successfully", "id": announcement_id}
