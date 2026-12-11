"""Shared publication notifications for interactive and scheduled announcements."""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.logging import logger
from app.core.security import UserRole
from app.core.websocket import ws_manager
from app.modules.announcements.models import Announcement
from app.modules.announcements.sanitizer import announcement_html_to_plain_text
from app.modules.identity.models import User
from app.modules.notifications.service import email_service
from app.modules.notifications.user_notifications import create_notifications_for_users


@dataclass(frozen=True)
class PublicationDelivery:
    announcement_id: int
    title: str
    content: str
    category: str
    author_name: str | None
    is_pinned: bool
    recipients: list[tuple[str, str]]
    notified_ids: list[int]


def stage_publication(db: Session, announcement: Announcement, authorized_by: int) -> PublicationDelivery:
    users = db.execute(
        select(User.id, User.role, User.email, User.full_name)
        .where(User.is_active.is_(True), User.is_archived.is_(False))
    ).all()
    recipients = {user.id: announcement.category.value if user.role == UserRole.RESIDENT else None
                  for user in users if user.id != authorized_by or user.role == UserRole.RESIDENT}
    notified = create_notifications_for_users(
        db, recipients, module="announcements", sub_key_by_user=recipients,
        event_type="ANNOUNCEMENT_PUBLISHED", entity_type="announcement", entity_id=announcement.id,
        dedup_key=f"announcement:{announcement.id}", title=announcement.title,
        message=announcement_html_to_plain_text(announcement.content)[:240], commit=False,
    )
    return PublicationDelivery(
        announcement.id, announcement.title, announcement.content, announcement.category.value,
        announcement.creator_name_snapshot or (announcement.author.full_name if announcement.author else None),
        announcement.is_pinned, [(user.email, user.full_name) for user in users if user.email], notified,
    )


def deliver_publication(delivery: PublicationDelivery) -> None:
    ws_manager.send_to_users_sync(
        delivery.notified_ids,
        {"type": "NOTIFICATION_CREATED", "entity": "notifications", "module": "announcements"},
    )
    ws_manager.broadcast_sync(
        {"type": "ANNOUNCEMENT_PUBLISHED", "entity": "announcements", "id": delivery.announcement_id},
        authenticated_only=True,
    )
    if delivery.recipients:
        try:
            sent = email_service.send_announcement_broadcast(
                recipients=delivery.recipients, announcement_id=delivery.announcement_id,
                title=delivery.title, content=delivery.content, category=delivery.category,
                author_name=delivery.author_name, is_pinned=delivery.is_pinned,
            )
            if sent != len(delivery.recipients):
                logger.warning(
                    "Announcement %s email delivery reported %s of %s successful recipients",
                    delivery.announcement_id, sent, len(delivery.recipients),
                )
        except Exception:
            logger.exception("Announcement %s email broadcast failed", delivery.announcement_id)
