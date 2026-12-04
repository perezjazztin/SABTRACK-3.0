from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Sequence
from sqlalchemy.orm import Session
from sqlalchemy import select, and_, or_, desc

from app.core.security import UserRole
from app.core.websocket import ws_manager
from app.modules.identity.models import User
from app.modules.notifications.models import UserNotification
from app.modules.notifications.schemas import (
    MarkReadRequest,
    MarkReadResponse,
    NotificationListResponse,
    NotificationSummaryResponse,
    UserNotificationRead,
)


def get_active_user_ids_by_roles(
    db: Session,
    roles: Sequence[UserRole],
    *,
    exclude_user_id: Optional[int] = None,
    resident_area_id: Optional[int] = None,
) -> List[int]:
    """Return IDs of active users matching the requested roles and optional area scoping."""
    stmt = select(User.id).where(User.is_active == True, User.role.in_(list(roles)))
    if exclude_user_id is not None:
        stmt = stmt.where(User.id != exclude_user_id)
    if resident_area_id is not None:
        stmt = stmt.where(
            or_(
                User.role != UserRole.RESIDENT,
                User.area_id == resident_area_id,
                User.area_id.is_(None),
            )
        )
    return list(db.scalars(stmt).all())


def _emit_user_notifications_updated(
    user_ids: Iterable[int],
    *,
    event_type: str = "NOTIFICATION_UPDATED",
    module: Optional[str] = None,
) -> None:
    ids = sorted({int(uid) for uid in user_ids if uid is not None})
    if not ids:
        return
    payload: Dict[str, Any] = {
        "type": event_type,
        "entity": "notifications",
    }
    if module:
        payload["module"] = module
    ws_manager.send_to_users_sync(ids, payload)


def create_notifications_for_users(
    db: Session,
    recipient_ids: Iterable[int],
    *,
    module: str,
    event_type: str,
    entity_type: str,
    entity_id: Any,
    dedup_key: str,
    title: str,
    message: Optional[str] = None,
    sub_key: Optional[str] = None,
    sub_key_by_user: Optional[Dict[int, Optional[str]]] = None,
    supersede_existing_unread: bool = False,
    commit: bool = True,
) -> List[int]:
    """Persist per-user notifications with deduplication and push real-time WS updates."""
    unique_ids = sorted({int(uid) for uid in recipient_ids if uid is not None})
    if not unique_ids:
        return []

    entity_id_str = str(entity_id)
    now = datetime.now(timezone.utc)

    if supersede_existing_unread:
        prior_unread = db.scalars(
            select(UserNotification).where(
                UserNotification.recipient_id.in_(unique_ids),
                UserNotification.entity_type == entity_type,
                UserNotification.entity_id == entity_id_str,
                UserNotification.is_read == False,
            )
        ).all()
        for row in prior_unread:
            row.is_read = True
            row.read_at = now

    existing_recipients = set(
        db.scalars(
            select(UserNotification.recipient_id).where(
                UserNotification.recipient_id.in_(unique_ids),
                UserNotification.dedup_key == dedup_key,
            )
        ).all()
    )

    created_recipient_ids: List[int] = []
    for uid in unique_ids:
        if uid in existing_recipients:
            continue
        resolved_sub = (
            sub_key_by_user.get(uid, sub_key) if sub_key_by_user is not None else sub_key
        )
        db.add(
            UserNotification(
                recipient_id=uid,
                module=module,
                sub_key=resolved_sub,
                event_type=event_type,
                entity_type=entity_type,
                entity_id=entity_id_str,
                dedup_key=dedup_key,
                title=title[:200],
                message=message,
                is_read=False,
                created_at=now,
            )
        )
        created_recipient_ids.append(uid)

    if commit and (created_recipient_ids or supersede_existing_unread):
        db.commit()
        if created_recipient_ids:
            _emit_user_notifications_updated(
                created_recipient_ids,
                event_type="NOTIFICATION_CREATED",
                module=module,
            )

    return created_recipient_ids


def resolve_entity_notifications(
    db: Session,
    *,
    entity_type: str,
    entity_id: Any,
    sub_key: Optional[str] = None,
    recipient_ids: Optional[Iterable[int]] = None,
    commit: bool = True,
) -> int:
    """Mark matching unread notifications for an entity as read (e.g., on item triage/deletion)."""
    stmt = select(UserNotification).where(
        UserNotification.entity_type == entity_type,
        UserNotification.entity_id == str(entity_id),
        UserNotification.is_read == False,
    )
    if sub_key is not None:
        stmt = stmt.where(UserNotification.sub_key == sub_key)
    if recipient_ids is not None:
        ids = [int(uid) for uid in recipient_ids]
        if not ids:
            return 0
        stmt = stmt.where(UserNotification.recipient_id.in_(ids))

    rows = db.scalars(stmt).all()
    if not rows:
        return 0

    now = datetime.now(timezone.utc)
    affected_users = set()
    for row in rows:
        row.is_read = True
        row.read_at = now
        affected_users.add(row.recipient_id)

    if commit:
        db.commit()
        _emit_user_notifications_updated(affected_users, event_type="NOTIFICATION_READ")
    return len(rows)


def get_notification_summary(db: Session, user_id: int) -> NotificationSummaryResponse:
    """Compute unread notification totals grouped by module, submenu key, and entity."""
    unread_rows = db.execute(
        select(
            UserNotification.module,
            UserNotification.sub_key,
            UserNotification.entity_type,
            UserNotification.entity_id,
        ).where(
            UserNotification.recipient_id == user_id,
            UserNotification.is_read == False,
        )
    ).all()

    module_counts: Dict[str, int] = {}
    sub_counts: Dict[str, int] = {}
    unread_entities_sets: Dict[str, set[str]] = {}

    for module, sub_key, entity_type, entity_id in unread_rows:
        module_counts[module] = module_counts.get(module, 0) + 1
        if sub_key:
            compound = f"{module}:{sub_key}"
            sub_counts[compound] = sub_counts.get(compound, 0) + 1
        if entity_type not in unread_entities_sets:
            unread_entities_sets[entity_type] = set()
        unread_entities_sets[entity_type].add(str(entity_id))

    unread_entities: Dict[str, List[str]] = {
        k: sorted(v) for k, v in unread_entities_sets.items()
    }

    return NotificationSummaryResponse(
        total_unread=len(unread_rows),
        module_counts=module_counts,
        sub_counts=sub_counts,
        unread_entities=unread_entities,
    )


def list_user_notifications(
    db: Session,
    user_id: int,
    *,
    module: Optional[str] = None,
    sub_key: Optional[str] = None,
    unread_only: bool = False,
    limit: int = 100,
) -> NotificationListResponse:
    """List user-scoped notifications newest first alongside summary counts."""
    filters = [UserNotification.recipient_id == user_id]
    if module:
        filters.append(UserNotification.module == module)
    if sub_key:
        filters.append(UserNotification.sub_key == sub_key)
    if unread_only:
        filters.append(UserNotification.is_read == False)

    stmt = (
        select(UserNotification)
        .where(and_(*filters))
        .order_by(desc(UserNotification.created_at), desc(UserNotification.id))
        .limit(max(1, min(limit, 250)))
    )
    rows = db.scalars(stmt).all()
    items = [UserNotificationRead.model_validate(r) for r in rows]
    summary = get_notification_summary(db, user_id)
    return NotificationListResponse(items=items, summary=summary)


def mark_notification_read_by_id(
    db: Session,
    user_id: int,
    notification_id: int,
) -> Optional[MarkReadResponse]:
    """Mark a single notification owned by user_id as read (idempotent)."""
    notif = db.scalar(
        select(UserNotification).where(
            UserNotification.id == notification_id,
            UserNotification.recipient_id == user_id,
        )
    )
    if not notif:
        return None

    marked = 0
    if not notif.is_read:
        notif.is_read = True
        notif.read_at = datetime.now(timezone.utc)
        db.commit()
        marked = 1
        _emit_user_notifications_updated(
            [user_id],
            event_type="NOTIFICATION_READ",
            module=notif.module,
        )

    return MarkReadResponse(
        marked_count=marked,
        summary=get_notification_summary(db, user_id),
    )


def mark_notifications_read(
    db: Session,
    user_id: int,
    payload: MarkReadRequest,
) -> MarkReadResponse:
    """Mark matching unread notifications owned by user_id as read."""
    has_selector = any(
        [
            payload.notification_ids,
            payload.entity_type and payload.entity_id is not None,
            payload.module,
        ]
    )
    if not has_selector:
        return MarkReadResponse(
            marked_count=0,
            summary=get_notification_summary(db, user_id),
        )

    filters = [
        UserNotification.recipient_id == user_id,
        UserNotification.is_read == False,
    ]
    if payload.notification_ids:
        filters.append(UserNotification.id.in_(payload.notification_ids))
    if payload.entity_type:
        filters.append(UserNotification.entity_type == payload.entity_type)
    if payload.entity_id is not None:
        filters.append(UserNotification.entity_id == str(payload.entity_id))
    if payload.module:
        filters.append(UserNotification.module == payload.module)
    if payload.sub_key:
        filters.append(UserNotification.sub_key == payload.sub_key)

    rows = db.scalars(select(UserNotification).where(and_(*filters))).all()
    if not rows:
        return MarkReadResponse(
            marked_count=0,
            summary=get_notification_summary(db, user_id),
        )

    now = datetime.now(timezone.utc)
    for row in rows:
        row.is_read = True
        row.read_at = now

    db.commit()
    _emit_user_notifications_updated(
        [user_id],
        event_type="NOTIFICATION_READ",
        module=payload.module,
    )
    return MarkReadResponse(
        marked_count=len(rows),
        summary=get_notification_summary(db, user_id),
    )


def mark_all_notifications_read(
    db: Session,
    user_id: int,
    *,
    module: Optional[str] = None,
    sub_key: Optional[str] = None,
) -> MarkReadResponse:
    """Mark all unread notifications for user_id (optionally filtered by module/sub_key) as read."""
    filters = [
        UserNotification.recipient_id == user_id,
        UserNotification.is_read == False,
    ]
    if module:
        filters.append(UserNotification.module == module)
    if sub_key:
        filters.append(UserNotification.sub_key == sub_key)

    rows = db.scalars(select(UserNotification).where(and_(*filters))).all()
    if not rows:
        return MarkReadResponse(
            marked_count=0,
            summary=get_notification_summary(db, user_id),
        )

    now = datetime.now(timezone.utc)
    for row in rows:
        row.is_read = True
        row.read_at = now

    db.commit()
    _emit_user_notifications_updated(
        [user_id],
        event_type="NOTIFICATIONS_READ_ALL",
        module=module,
    )
    return MarkReadResponse(
        marked_count=len(rows),
        summary=get_notification_summary(db, user_id),
    )
