from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.pagination import pagination_params
from app.core.deps import disable_cache, get_current_user, require_permission, verify_csrf
from app.core.security import Permission, has_permission
from app.core.websocket import ws_manager
from app.modules.identity.models import User
from app.modules.notifications.user_notifications import resolve_entity_notifications
from app.modules.announcements.publication import PublicationDelivery, deliver_publication
from app.modules.announcements.schemas import (
    AnnouncementCreate,
    AnnouncementLifecycleReasonRequest,
    AnnouncementUpdate,
    AnnouncementRead,
    AnnouncementListResponse,
    AnnouncementCategory,
)
from app.modules.announcements.service import (
    AnnouncementFilter,
    AnnouncementPriority,
    archive_announcement,
    create_announcement,
    restore_announcement,
    update_announcement,
    get_announcements,
)

from app.modules.public_services.schemas import PublicVisibility

router = APIRouter(dependencies=[Depends(disable_cache)])


def _deliver_when_published(background_tasks: BackgroundTasks, delivery: PublicationDelivery | None) -> None:
    if delivery is not None:
        if settings.VERCEL:
            deliver_publication(delivery)
        else:
            background_tasks.add_task(deliver_publication, delivery)


# GET endpoint listing published barangay announcements with optional category filtering.
@router.get(
    "",
    response_model=AnnouncementListResponse,
    summary="List active official barangay announcements",
)
def list_announcements_endpoint(
    category: Optional[AnnouncementCategory] = Query(None, description="Filter by category"),
    active_only: bool = Query(True, description="Filter only active announcements"),
    status_filter: AnnouncementFilter | None = Query(
        None,
        description="Filter publication or archival state",
    ),
    search: str | None = Query(None, max_length=200),
    priority: AnnouncementPriority | None = None,
    management: bool = False,
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve the portal feed. Archived records and internal attribution require `announcements:manage`."""
    can_manage = has_permission(current_user.role, Permission.ANNOUNCEMENTS_MANAGE)
    if (not active_only or status_filter in {"ARCHIVED", "ALL", "DRAFT", "SCHEDULED"}) and not can_manage:
        raise HTTPException(status_code=403, detail="Announcement management permission required.")
    return get_announcements(
        db,
        category=category,
        active_only=active_only,
        status_filter=status_filter,
        priority=priority,
        search=search,
        paging=paging,
        management=management and can_manage,
        include_internal_attribution=can_manage,
    )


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
    announcement, delivery = create_announcement(db, payload, current_user.id)
    _deliver_when_published(background_tasks, delivery)

    return announcement


@router.patch(
    "/{announcement_id}",
    response_model=AnnouncementRead,
    summary="Update active announcement details (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def update_announcement_endpoint(
    announcement_id: int,
    payload: AnnouncementUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    """Update an active barangay announcement without altering creator identity or re-broadcasting."""
    updated, delivery = update_announcement(db, announcement_id, payload, editor_id=current_user.id)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active announcement not found.",
        )
    _deliver_when_published(background_tasks, delivery)
    if delivery is None and updated.publication_status == "PUBLISHED":
        ws_manager.broadcast_sync(
            {"type": "ANNOUNCEMENT_UPDATED", "entity": "announcements", "id": announcement_id},
            authenticated_only=True,
        )
    return updated


@router.patch(
    "/{announcement_id}/public-visibility",
    response_model=PublicVisibility,
    dependencies=[Depends(verify_csrf)],
)
def set_announcement_public_visibility(
    announcement_id: int,
    payload: PublicVisibility,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    updated, _ = update_announcement(
        db, announcement_id, AnnouncementUpdate(is_public=payload.is_public), editor_id=current_user.id,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Active announcement not found.")
    if updated.publication_status == "PUBLISHED":
        ws_manager.broadcast_sync(
            {"type": "ANNOUNCEMENT_VISIBILITY_UPDATED", "entity": "announcements"}, authenticated_only=True,
        )
    return payload


@router.post(
    "/{announcement_id}/archive",
    response_model=AnnouncementRead,
    summary="Archive announcement cleanly (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def archive_announcement_endpoint(
    announcement_id: int,
    payload: Optional[AnnouncementLifecycleReasonRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    """Archive an announcement while retaining historical creator attribution."""
    reason = payload.reason if payload else None
    archived = archive_announcement(
        db,
        announcement_id,
        actor_id=current_user.id,
        reason=reason,
    )
    if archived is None:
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
    }, authenticated_only=True)
    return archived


@router.post(
    "/{announcement_id}/restore",
    response_model=AnnouncementRead,
    summary="Restore archived announcement (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def restore_announcement_endpoint(
    announcement_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    """Restore an archived announcement to portal feed while keeping public visibility disabled until authorized."""
    restored = restore_announcement(db, announcement_id, actor_id=current_user.id)
    if restored is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Archived announcement not found.",
        )
    if restored.publication_status == "PUBLISHED":
        ws_manager.broadcast_sync({
            "type": "ANNOUNCEMENT_UPDATED",
            "entity": "announcements",
            "id": announcement_id,
        }, authenticated_only=True)
    return restored


@router.delete(
    "/{announcement_id}",
    status_code=status.HTTP_200_OK,
    summary="Deactivate / archive announcement (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def delete_announcement_endpoint(
    announcement_id: int,
    reason: Optional[str] = Query(None, max_length=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.ANNOUNCEMENTS_MANAGE)),
):
    """Deactivate and archive an announcement cleanly. Requires `announcements:manage` permission."""
    archived = archive_announcement(
        db,
        announcement_id,
        actor_id=current_user.id,
        reason=reason,
    )
    if archived is None:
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
    }, authenticated_only=True)
    return {"message": "Announcement deactivated successfully", "id": announcement_id}
