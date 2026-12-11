from datetime import datetime, timezone
from typing import Literal, Optional

from sqlalchemy import desc, func, or_, select, update
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException

from app.core.pagination import paginate
from app.core.security import Permission, UserRole, has_permission
from app.modules.announcements.models import Announcement, AnnouncementCategory, PublicationState
from app.modules.announcements.publication import PublicationDelivery, stage_publication
from app.modules.announcements.sanitizer import sanitize_announcement_html, sanitize_announcement_title
from app.modules.announcements.schemas import (
    AnnouncementCreate,
    AnnouncementListResponse,
    AnnouncementRead,
    AnnouncementUpdate,
    _validate_announcement_content,
    _validate_announcement_title,
)
from app.modules.identity.models import SecurityAuditLog, User

AnnouncementFilter = Literal["ACTIVE", "PUBLISHED", "DRAFT", "SCHEDULED", "ARCHIVED", "ALL"]
AnnouncementPriority = Literal["URGENT", "PINNED", "STANDARD"]


def _format_role_label(role_value: object) -> Optional[str]:
    if role_value is None:
        return None
    raw = role_value.value if isinstance(role_value, UserRole) else str(role_value)
    mapping = {
        UserRole.BARANGAY_ADMIN.value: "Barangay Administrator",
        UserRole.BARANGAY_STAFF.value: "Barangay Staff",
        UserRole.RESIDENT.value: "Resident",
    }
    return mapping.get(raw, raw)


def _creator_account_status(author: Optional[User]) -> Literal["ACTIVE", "DEACTIVATED", "ARCHIVED", "UNAVAILABLE"]:
    if author is None:
        return "UNAVAILABLE"
    if author.is_archived:
        return "ARCHIVED"
    if not author.is_active:
        return "DEACTIVATED"
    return "ACTIVE"


def _to_announcement_read(
    announcement: Announcement,
    *,
    author_name: Optional[str] = None,
    include_internal_attribution: bool = True,
) -> AnnouncementRead:
    if not include_internal_attribution:
        return AnnouncementRead(
            id=announcement.id,
            title=sanitize_announcement_title(announcement.title),
            content=sanitize_announcement_html(announcement.content),
            category=announcement.category,
            is_pinned=announcement.is_pinned,
            is_active=announcement.is_active,
            is_public=announcement.is_public,
            is_demo_data=announcement.is_demo_data,
            author_id=None,
            author_name="Barangay Sabang",
            published_by="Barangay Sabang",
            published_at=_utc(announcement.published_at) if announcement.published_at else None,
            created_at=_utc(announcement.created_at),
            updated_at=_utc(announcement.updated_at),
        )

    resolved_creator = (
        announcement.creator_name_snapshot
        or author_name
        or (announcement.author.full_name if announcement.author else None)
        or "Creator unavailable"
    )
    resolved_creator_role = _format_role_label(
        announcement.creator_role_snapshot
        or (announcement.author.role if announcement.author else None)
    )
    resolved_editor = announcement.last_editor_name_snapshot or (
        announcement.last_editor.full_name if announcement.last_editor else None
    )
    resolved_editor_role = _format_role_label(
        announcement.last_editor_role_snapshot
        or (announcement.last_editor.role if announcement.last_editor else None)
    )
    resolved_publisher = (
        announcement.published_by_name_snapshot
        or (announcement.published_by.full_name if announcement.published_by else None)
    )
    resolved_archived_by = announcement.archived_by.full_name if announcement.archived_by else None

    return AnnouncementRead(
        id=announcement.id,
        title=sanitize_announcement_title(announcement.title),
        content=sanitize_announcement_html(announcement.content),
        category=announcement.category,
        is_pinned=announcement.is_pinned,
        is_active=announcement.is_active,
        is_public=announcement.is_public,
        is_demo_data=announcement.is_demo_data,
        author_id=announcement.author_id,
        author_name=resolved_creator,
        published_by="Barangay Sabang",
        creator_role=resolved_creator_role,
        creator_account_status=_creator_account_status(announcement.author),
        last_editor_name=resolved_editor,
        last_editor_role=resolved_editor_role,
        published_by_name=resolved_publisher,
        published_at=_utc(announcement.published_at) if announcement.published_at else None,
        publication_status=announcement.publication_state.value if announcement.is_active else "ARCHIVED",
        scheduled_at=_utc(announcement.scheduled_at) if announcement.scheduled_at else None,
        scheduled_by_name=announcement.scheduled_by_name_snapshot,
        schedule_review_reason=announcement.schedule_review_reason,
        archived_at=_utc(announcement.archived_at) if announcement.archived_at else None,
        archived_by_name=resolved_archived_by,
        archive_reason=announcement.archive_reason,
        created_at=_utc(announcement.created_at),
        updated_at=_utc(announcement.updated_at),
    )


def _announcement_query():
    return select(Announcement).options(
        joinedload(Announcement.author),
        joinedload(Announcement.last_editor),
        joinedload(Announcement.published_by),
        joinedload(Announcement.archived_by),
    )


# Queries announcements with eager creator/editor loading while staying independent of creator account status.
def get_announcements(
    db: Session,
    category: Optional[AnnouncementCategory] = None,
    active_only: bool = True,
    status_filter: AnnouncementFilter | None = None,
    priority: AnnouncementPriority | None = None,
    search: str | None = None,
    management: bool = False,
    include_internal_attribution: bool = True,
    paging: tuple[int, int] | None = None,
) -> AnnouncementListResponse:
    stmt = _announcement_query().order_by(
        desc(Announcement.is_pinned),
        desc(func.coalesce(Announcement.published_at, Announcement.created_at)),
        Announcement.id.desc(),
    )

    filters = []
    if status_filter == "ARCHIVED":
        filters.append(Announcement.is_active.is_(False))
    elif status_filter in ("DRAFT", "SCHEDULED"):
        filters.extend([Announcement.is_active.is_(True), Announcement.publication_state == status_filter])
    elif status_filter != "ALL" and (status_filter in ("ACTIVE", "PUBLISHED") or active_only):
        filters.extend([Announcement.is_active.is_(True), Announcement.publication_state == PublicationState.PUBLISHED])

    if category is not None:
        filters.append(Announcement.category == category)
    if priority == "URGENT":
        filters.append(Announcement.category == AnnouncementCategory.EMERGENCY)
    elif priority is not None:
        filters.extend([Announcement.category != AnnouncementCategory.EMERGENCY,
                        Announcement.is_pinned.is_(priority == "PINNED")])

    if search and (term := search.strip()):
        criteria = [
            Announcement.title.icontains(term, autoescape=True),
            Announcement.content.icontains(term, autoescape=True),
        ]
        if management and include_internal_attribution:
            criteria.append(Announcement.creator_name_snapshot.icontains(term, autoescape=True))
            criteria.append(Announcement.author.has(User.full_name.icontains(term, autoescape=True)))
        filters.append(or_(*criteria))

    stmt, info = paginate(db, stmt.where(*filters), paging)
    results = db.scalars(stmt).all()
    items = [
        _to_announcement_read(a, include_internal_attribution=include_internal_attribution)
        for a in results
    ]

    counts = None
    if info:
        active_scope = [Announcement.is_active.is_(True), Announcement.publication_state == PublicationState.PUBLISHED]
        if not management and category is not None:
            active_scope.append(Announcement.category == category)
        active_counts = dict(
            db.execute(
                select(
                    func.count().label("published"),
                    func.count().filter(Announcement.is_pinned.is_(True)).label("pinned"),
                    func.count()
                    .filter(Announcement.category == AnnouncementCategory.EMERGENCY)
                    .label("emergency"),
                ).where(*active_scope)
            )
            .one()
            ._mapping
        )
        if include_internal_attribution:
            active_counts.update(db.execute(select(
                func.count().filter(Announcement.is_active.is_(False)).label("archived"),
                func.count().filter(Announcement.is_active.is_(True),
                                    Announcement.publication_state == PublicationState.DRAFT).label("draft"),
                func.count().filter(Announcement.is_active.is_(True),
                                    Announcement.publication_state == PublicationState.SCHEDULED).label("scheduled"),
            )).one()._mapping)
        counts = active_counts

    return AnnouncementListResponse(
        items=items,
        total=info.total if info else len(items),
        pagination=info,
        counts=counts,
    )


def _lock_manager(db: Session, user_id: int | None) -> User | None:
    if user_id is None:
        return None
    user = db.scalar(
        select(User).where(User.id == user_id).with_for_update(read=True, of=User)
        .execution_options(populate_existing=True)
    )
    if user and user.is_active and not user.is_archived and has_permission(user.role, Permission.ANNOUNCEMENTS_MANAGE):
        return user
    return None


def _require_manager(db: Session, user_id: int) -> User:
    user = _lock_manager(db, user_id)
    if user is None:
        raise HTTPException(403, "Announcement management permission required.")
    return user


def _lock_announcement(db: Session, announcement_id: int, *, skip_locked: bool = False) -> Announcement | None:
    if db.get_bind().dialect.name == "sqlite":
        db.execute(update(Announcement).where(Announcement.id == announcement_id).values(id=Announcement.id))
    return db.scalar(
        _announcement_query().where(Announcement.id == announcement_id)
        .with_for_update(of=Announcement, skip_locked=skip_locked)
        .execution_options(populate_existing=True)
    )


def _utc(value: datetime) -> datetime:
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _validate_publishable(title: str, content: str) -> None:
    try:
        _validate_announcement_title(title)
        _validate_announcement_content(content)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


def _audit(db: Session, announcement: Announcement, event: str, actor_id: int | None, detail: str = "") -> None:
    db.add(SecurityAuditLog(
        actor_id=actor_id, event_type=event,
        details=f"Announcement #{announcement.id}. {detail}",
    ))


def _apply_action(
    db: Session, announcement: Announcement, action: str, actor: User,
    scheduled_at: datetime | None = None,
) -> PublicationDelivery | None:
    if action == "draft":
        if announcement.publication_state == PublicationState.SCHEDULED:
            announcement.publication_state = PublicationState.DRAFT
            _audit(db, announcement, "ANNOUNCEMENT_SCHEDULE_CANCELLED", actor.id,
                   f"Scheduled for {announcement.scheduled_at.isoformat()}.")
        return None
    if action == "schedule":
        prior = announcement.scheduled_at
        announcement.publication_state = PublicationState.SCHEDULED
        announcement.scheduled_at = scheduled_at
        announcement.scheduled_by_id = actor.id
        announcement.scheduled_by_name_snapshot = actor.full_name
        announcement.schedule_review_reason = None
        _audit(db, announcement, "ANNOUNCEMENT_SCHEDULED", actor.id,
               f"Scheduled for {scheduled_at.isoformat()}. Prior scheduled time: {prior}.")
        return None
    return _publish(db, announcement, actor, automatic=False)


def _publish(db: Session, announcement: Announcement, actor: User, *, automatic: bool) -> PublicationDelivery:
    announcement.publication_state = PublicationState.PUBLISHED
    announcement.published_at = datetime.now(timezone.utc)
    announcement.published_by_id = None if automatic else actor.id
    announcement.published_by_name_snapshot = "System (scheduled publication)" if automatic else actor.full_name
    announcement.schedule_review_reason = None
    _audit(db, announcement, "ANNOUNCEMENT_PUBLISHED", None if automatic else actor.id,
           f"System publication authorized by user #{actor.id}." if automatic else "Published immediately.")
    return stage_publication(db, announcement, actor.id)


def _future_date(scheduled_at: datetime | None) -> datetime | None:
    if scheduled_at is None:
        return None
    scheduled_at = _utc(scheduled_at)
    if scheduled_at <= datetime.now(timezone.utc):
        raise HTTPException(422, "Publication date and time must be in the future (Philippine Standard Time).")
    return scheduled_at


def create_announcement(
    db: Session, payload: AnnouncementCreate, author_id: int,
) -> tuple[AnnouncementRead, PublicationDelivery | None]:
    actor = _require_manager(db, author_id)
    action = payload.publication_action or "publish"
    if action != "draft":
        _validate_publishable(payload.title, payload.content)
    scheduled_at = _future_date(payload.scheduled_at)
    announcement = Announcement(
        title=payload.title, content=payload.content, category=payload.category,
        is_pinned=payload.is_pinned, is_public=payload.is_public, is_active=True, is_demo_data=True,
        author=actor, creator_name_snapshot=actor.full_name, creator_role_snapshot=actor.role.value,
        publication_state=PublicationState.DRAFT,
    )
    db.add(announcement)
    db.flush()
    delivery = _apply_action(db, announcement, action, actor, scheduled_at)
    db.commit()
    return _to_announcement_read(announcement), delivery


def update_announcement(
    db: Session, announcement_id: int, payload: AnnouncementUpdate, editor_id: int,
) -> tuple[AnnouncementRead | None, PublicationDelivery | None]:
    actor = _require_manager(db, editor_id)
    announcement = _lock_announcement(db, announcement_id)
    if not announcement or not announcement.is_active:
        return None, None
    if payload.expected_updated_at and _utc(announcement.updated_at) != _utc(payload.expected_updated_at):
        raise HTTPException(409, "The announcement changed. Refresh it before saving.")
    action = payload.publication_action
    if action and announcement.publication_state == PublicationState.PUBLISHED:
        raise HTTPException(409, "This announcement has already been published.")
    if action in ("schedule", "publish") and announcement.schedule_review_reason and actor.role != UserRole.BARANGAY_ADMIN:
        raise HTTPException(403, "An administrator must review this announcement before publication.")
    updates = payload.model_dump(
        exclude={"publication_action", "scheduled_at", "expected_updated_at"}, exclude_none=True, exclude_unset=True,
    )
    if action in ("schedule", "publish") or (
        action is None and announcement.publication_state != PublicationState.DRAFT
        and (announcement.publication_state == PublicationState.SCHEDULED or "title" in updates or "content" in updates)
    ):
        _validate_publishable(updates.get("title", announcement.title), updates.get("content", announcement.content))
    scheduled_at = _future_date(payload.scheduled_at)
    for field, value in updates.items():
        setattr(announcement, field, value)
    announcement.last_editor_id = actor.id
    announcement.last_editor_name_snapshot = actor.full_name
    announcement.last_editor_role_snapshot = actor.role.value
    announcement.updated_at = datetime.now(timezone.utc)
    delivery = _apply_action(db, announcement, action, actor, scheduled_at) if action else None
    db.commit()
    return _to_announcement_read(announcement), delivery


def _hold_schedule(db: Session, announcement: Announcement, reason: str, actor_id: int | None = None) -> None:
    announcement.publication_state = PublicationState.DRAFT
    announcement.schedule_review_reason = reason
    _audit(db, announcement, "ANNOUNCEMENT_SCHEDULE_HELD", actor_id, reason)


SCHEDULER_AUTHORIZATION_REVIEW = "Scheduling authorization changed. An administrator must review this announcement."


def hold_user_schedules(db: Session, user_id: int, actor_id: int) -> None:
    """Called while the account lifecycle operation owns the user row lock."""
    announcements = db.scalars(select(Announcement).where(
        Announcement.scheduled_by_id == user_id, Announcement.is_active.is_(True),
        Announcement.publication_state == PublicationState.SCHEDULED,
    ).with_for_update(of=Announcement))
    for announcement in announcements:
        _hold_schedule(db, announcement, SCHEDULER_AUTHORIZATION_REVIEW, actor_id)


def archive_announcement(
    db: Session, announcement_id: int, actor_id: int, reason: str | None = None,
) -> AnnouncementRead | None:
    _require_manager(db, actor_id)
    announcement = _lock_announcement(db, announcement_id)
    if not announcement:
        return None
    if announcement.is_active:
        if announcement.publication_state == PublicationState.SCHEDULED:
            announcement.publication_state = PublicationState.DRAFT
            _audit(db, announcement, "ANNOUNCEMENT_SCHEDULE_CANCELLED", actor_id,
                   f"Archived before scheduled publication at {announcement.scheduled_at.isoformat()}.")
        announcement.is_active = False
        announcement.is_public = False
        announcement.archived_at = datetime.now(timezone.utc)
        announcement.archived_by_id = actor_id
        if reason:
            announcement.archive_reason = reason.strip()
        db.commit()
    return _to_announcement_read(announcement)


def restore_announcement(db: Session, announcement_id: int, actor_id: int) -> AnnouncementRead | None:
    actor = _require_manager(db, actor_id)
    announcement = _lock_announcement(db, announcement_id)
    if not announcement or announcement.is_active:
        return None
    announcement.is_active = True
    announcement.is_public = False
    announcement.archived_at = None
    announcement.archived_by_id = None
    announcement.archive_reason = None
    announcement.last_editor_id = actor.id
    announcement.last_editor_name_snapshot = actor.full_name
    announcement.last_editor_role_snapshot = actor.role.value
    db.commit()
    return _to_announcement_read(announcement)


def due_announcements(db: Session, limit: int = 100) -> list[tuple[int, int | None]]:
    return [tuple(row) for row in db.execute(
        select(Announcement.id, Announcement.scheduled_by_id)
        .where(Announcement.is_active.is_(True), Announcement.publication_state == PublicationState.SCHEDULED,
               Announcement.scheduled_at <= datetime.now(timezone.utc))
        .order_by(Announcement.scheduled_at, Announcement.id).limit(limit)
    )]


def publish_due_announcement(
    db: Session, announcement_id: int, scheduled_by_id: int | None,
) -> PublicationDelivery | None:
    # Match the lock order used by interactive changes and account archival.
    actor = _lock_manager(db, scheduled_by_id)
    announcement = _lock_announcement(db, announcement_id, skip_locked=True)
    if (not announcement or not announcement.is_active
            or announcement.publication_state != PublicationState.SCHEDULED
            or announcement.scheduled_by_id != scheduled_by_id
            or _utc(announcement.scheduled_at) > datetime.now(timezone.utc)):
        db.rollback()
        return None
    if actor is None:
        _hold_schedule(db, announcement, SCHEDULER_AUTHORIZATION_REVIEW)
        db.commit()
        return None
    try:
        _validate_publishable(announcement.title, announcement.content)
    except HTTPException:
        _hold_schedule(db, announcement, "Publication requirements were not met. An administrator must review the content.")
        db.commit()
        return None
    delivery = _publish(db, announcement, actor, automatic=True)
    db.commit()
    return delivery
