import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.deps import disable_cache, require_permission, verify_csrf
from app.core.pagination import paginate, pagination_params
from app.core.security import Permission, UserRole, hash_password, has_permission
from app.core.websocket import ws_manager
from app.modules.announcements.models import Announcement
from app.modules.announcements.service import hold_user_schedules
from app.modules.gamification.models import (
    ArticleReadAward,
    ArticleReadingSession,
    ParticipationClaim,
    PointsLedger,
    RedemptionRequest,
)
from app.modules.identity.models import (
    PasswordResetToken,
    SecurityAuditLog,
    Session as UserSession,
    User,
)
from app.modules.identity.schemas import (
    UserAuditEntryRead,
    UserContributionSummary,
    UserCreate,
    UserDetailRead,
    UserLifecycleReasonRequest,
    UserListResponse,
    UserRead,
    UserRoleUpdate,
    UserStatusUpdate,
)
from app.modules.identity_verification.models import IdentityVerification
from app.modules.notifications.models import UserNotification
from app.modules.notifications.user_notifications import (
    create_notifications_for_users,
    get_active_user_ids_by_roles,
    resolve_entity_notifications,
)
from app.modules.reports.locations import resolve_residential_location
from app.modules.reports.models import Report, ReportStatusHistory
from app.modules.schedules.models import ScheduleAdvisory
from app.modules.storage.models import StoredImage

router = APIRouter(dependencies=[Depends(disable_cache)])


def _to_user_read(user: User) -> UserRead:
    return UserRead(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        area_id=user.area_id,
        area_name=user.area_name,
        residential_location=user.residential_location,
        is_active=user.is_active,
        is_archived=bool(user.is_archived),
        archived_at=user.archived_at,
        archived_by_name=user.archived_by.full_name if user.archived_by else None,
        archive_reason=user.archive_reason,
        restored_at=user.restored_at,
        restored_by_name=user.restored_by.full_name if user.restored_by else None,
        restore_reason=user.restore_reason,
        created_at=user.created_at,
    )


def _revoke_user_access_artifacts(db: Session, user_id: int) -> list[int]:
    now = datetime.now(timezone.utc)
    revoked_sessions = db.scalars(
        delete(UserSession).where(UserSession.user_id == user_id).returning(UserSession.id)
    ).all()
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user_id,
        PasswordResetToken.used_at.is_(None),
    ).update({"used_at": now})
    return list(revoked_sessions)


def _count_other_active_admins(db: Session, exclude_user_id: int) -> int:
    return int(
        db.scalar(
            select(func.count(User.id)).where(
                User.role == UserRole.BARANGAY_ADMIN,
                User.is_active.is_(True),
                User.is_archived.is_(False),
                User.id != exclude_user_id,
            )
        )
        or 0
    )


def _collect_user_contributions(db: Session, user_id: int) -> UserContributionSummary:
    announcements_count = int(
        db.scalar(select(func.count(Announcement.id)).where(Announcement.author_id == user_id)) or 0
    )
    reports_submitted_count = int(
        db.scalar(select(func.count(Report.id)).where(Report.resident_id == user_id)) or 0
    )
    report_status_changes_count = int(
        db.scalar(
            select(func.count(ReportStatusHistory.id)).where(
                ReportStatusHistory.changed_by_user_id == user_id
            )
        )
        or 0
    )
    claims_submitted_count = int(
        db.scalar(
            select(func.count(ParticipationClaim.id)).where(ParticipationClaim.resident_id == user_id)
        )
        or 0
    )
    claims_reviewed_count = int(
        db.scalar(
            select(func.count(ParticipationClaim.id)).where(
                ParticipationClaim.reviewed_by_id == user_id
            )
        )
        or 0
    )
    advisories_created_count = int(
        db.scalar(
            select(func.count(ScheduleAdvisory.id)).where(ScheduleAdvisory.created_by_id == user_id)
        )
        or 0
    )
    points_ledger_count = int(
        db.scalar(select(func.count(PointsLedger.id)).where(PointsLedger.resident_id == user_id)) or 0
    )
    redemptions_submitted_count = int(
        db.scalar(
            select(func.count(RedemptionRequest.id)).where(RedemptionRequest.resident_id == user_id)
        )
        or 0
    )
    redemptions_reviewed_count = int(
        db.scalar(
            select(func.count(RedemptionRequest.id)).where(
                RedemptionRequest.reviewed_by_id == user_id
            )
        )
        or 0
    )
    article_awards_count = int(
        db.scalar(
            select(func.count(ArticleReadAward.id)).where(ArticleReadAward.resident_id == user_id)
        )
        or 0
    )
    has_protected = any(
        count > 0
        for count in (
            announcements_count,
            reports_submitted_count,
            report_status_changes_count,
            claims_submitted_count,
            claims_reviewed_count,
            advisories_created_count,
            points_ledger_count,
            redemptions_submitted_count,
            redemptions_reviewed_count,
            article_awards_count,
        )
    )
    return UserContributionSummary(
        announcements_count=announcements_count,
        reports_submitted_count=reports_submitted_count,
        report_status_changes_count=report_status_changes_count,
        claims_submitted_count=claims_submitted_count,
        claims_reviewed_count=claims_reviewed_count,
        advisories_created_count=advisories_created_count,
        points_ledger_count=points_ledger_count,
        redemptions_submitted_count=redemptions_submitted_count,
        redemptions_reviewed_count=redemptions_reviewed_count,
        article_awards_count=article_awards_count,
        has_protected_records=has_protected,
    )


def _dependency_summary_text(summary: UserContributionSummary) -> str:
    parts: list[str] = []
    if summary.announcements_count:
        parts.append(f"{summary.announcements_count} announcement(s)")
    if summary.reports_submitted_count:
        parts.append(f"{summary.reports_submitted_count} waste report(s)")
    if summary.report_status_changes_count:
        parts.append(f"{summary.report_status_changes_count} report review record(s)")
    if summary.claims_submitted_count or summary.claims_reviewed_count:
        parts.append(
            f"{summary.claims_submitted_count + summary.claims_reviewed_count} participation claim record(s)"
        )
    if summary.advisories_created_count:
        parts.append(f"{summary.advisories_created_count} schedule advisory record(s)")
    if summary.points_ledger_count or summary.article_awards_count:
        parts.append(f"{summary.points_ledger_count + summary.article_awards_count} SAB-Points ledger record(s)")
    if summary.redemptions_submitted_count or summary.redemptions_reviewed_count:
        parts.append(
            f"{summary.redemptions_submitted_count + summary.redemptions_reviewed_count} reward redemption record(s)"
        )
    return ", ".join(parts) if parts else "historical operational records"


# GET endpoint listing user accounts with role, lifecycle status, and search filters.
@router.get("", response_model=UserListResponse, summary="List system users (Admin)")
def list_users(
    role: Optional[UserRole] = Query(None, description="Filter by user role"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    lifecycle: Optional[Literal["ACTIVE", "DEACTIVATED", "ARCHIVED", "ALL"]] = Query(
        None,
        description="Filter by account lifecycle view",
    ),
    include_archived: bool = Query(False, description="Include archived accounts in default listing"),
    search: Optional[str] = Query(None, max_length=255, description="Search by name or email"),
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_READ)),
):
    """List system users and personnel with filtering and search. Requires `users:read` (Admin only)."""
    del current_user
    base_filters = []
    if role is not None:
        base_filters.append(User.role == role)
    if search and (term := search.strip()):
        base_filters.append(
            or_(
                User.full_name.icontains(term, autoescape=True),
                User.email.icontains(term, autoescape=True),
            )
        )

    filters = list(base_filters)
    if lifecycle == "ARCHIVED":
        filters.append(User.is_archived.is_(True))
    elif lifecycle == "ACTIVE":
        filters.append(User.is_archived.is_(False))
        filters.append(User.is_active.is_(True))
    elif lifecycle == "DEACTIVATED":
        filters.append(User.is_archived.is_(False))
        filters.append(User.is_active.is_(False))
    elif lifecycle == "ALL":
        if is_active is not None:
            filters.append(User.is_active == is_active)
    else:
        if is_active is not None:
            filters.append(User.is_active == is_active)
            if is_active:
                filters.append(User.is_archived.is_(False))
            elif not include_archived:
                filters.append(User.is_archived.is_(False))
        elif not include_archived:
            filters.append(User.is_archived.is_(False))

    stmt, info = paginate(
        db,
        select(User)
        .options(selectinload(User.archived_by), selectinload(User.restored_by))
        .where(*filters)
        .order_by(User.id),
        paging,
    )
    users = [_to_user_read(u) for u in db.scalars(stmt).all()]
    counts = None
    if info:
        counts = dict(
            db.execute(
                select(
                    func.count()
                    .filter(User.role == UserRole.RESIDENT, User.is_archived.is_(False))
                    .label("residents"),
                    func.count()
                    .filter(
                        User.role.in_([UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN]),
                        User.is_archived.is_(False),
                    )
                    .label("personnel"),
                    func.count()
                    .filter(User.is_active.is_(False), User.is_archived.is_(False))
                    .label("deactivated"),
                    func.count().filter(User.is_archived.is_(True)).label("archived"),
                ).where(*base_filters)
            )
            .one()
            ._mapping
        )
    return UserListResponse(
        items=users,
        total=info.total if info else len(users),
        pagination=info,
        counts=counts,
    )


@router.get("/{user_id}", response_model=UserDetailRead, summary="Inspect account details and contributions (Admin)")
def get_user_detail(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_READ)),
):
    """Retrieve account lifecycle metadata, historical contributions, and audit trail."""
    del current_user
    user = db.scalar(
        select(User)
        .options(selectinload(User.archived_by), selectinload(User.restored_by))
        .where(User.id == user_id)
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    contributions = _collect_user_contributions(db, user.id)
    audit_rows = db.scalars(
        select(SecurityAuditLog)
        .where(
            SecurityAuditLog.event_type.in_(
                ["USER_ARCHIVED", "USER_RESTORED", "USER_DEACTIVATED", "USER_REACTIVATED", "USER_ROLE_UPDATED"]
            ),
            or_(
                SecurityAuditLog.details.icontains(f"User #{user.id}", autoescape=True),
                SecurityAuditLog.details.icontains(f"#{user.id} ", autoescape=True),
                SecurityAuditLog.details.icontains(f"#{user.id})", autoescape=True),
            ),
        )
        .order_by(SecurityAuditLog.created_at.desc(), SecurityAuditLog.id.desc())
        .limit(20)
    ).all()
    actor_ids = {row.actor_id for row in audit_rows if row.actor_id is not None}
    actor_names = (
        dict(db.execute(select(User.id, User.full_name).where(User.id.in_(actor_ids))).all())
        if actor_ids
        else {}
    )
    audit_trail = [
        UserAuditEntryRead(
            id=row.id,
            event_type=row.event_type,
            actor_name=actor_names.get(row.actor_id) if row.actor_id else None,
            details=row.details,
            created_at=row.created_at,
        )
        for row in audit_rows
    ]
    base_data = _to_user_read(user).model_dump()
    return UserDetailRead(
        **base_data,
        contributions=contributions,
        audit_trail=audit_trail,
    )


@router.post(
    "",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Provision user or staff account (Admin)",
    dependencies=[Depends(verify_csrf)],
)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    """Provision a new user account with specified role. Requires `users:manage`."""
    existing = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    resolved_area_id = payload.area_id
    canonical_residential_location = None
    if payload.residential_location is not None:
        resolved_area_id, canonical_residential_location = resolve_residential_location(
            db,
            payload.area_id,
            payload.residential_location,
        )

    new_user = User(
        email=payload.email.lower().strip(),
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        area_id=resolved_area_id,
        residential_location=canonical_residential_location,
        is_active=True,
        is_archived=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    admin_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_ADMIN], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=new_user.role.value,
        event_type="USER_CREATED",
        entity_type="user",
        entity_id=new_user.id,
        dedup_key=f"user_created:{new_user.id}",
        title=f"New Account Created: {new_user.full_name}",
        message=f"Role: {new_user.role.value}",
    )
    staff_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_STAFF], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        staff_ids,
        module="users",
        sub_key=None,
        event_type="USER_CREATED",
        entity_type="user",
        entity_id=new_user.id,
        dedup_key=f"user_created:{new_user.id}",
        title=f"New Account Created: {new_user.full_name}",
        message=f"Role: {new_user.role.value}",
    )
    return _to_user_read(new_user)


@router.patch(
    "/{user_id}/status",
    response_model=UserRead,
    summary="Activate or deactivate user account (Admin)",
    dependencies=[Depends(verify_csrf)],
)
def update_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    """Toggle user active status. Archived accounts require explicit restoration."""
    user = db.scalar(
        select(User)
        .options(selectinload(User.archived_by), selectinload(User.restored_by))
        .where(User.id == user_id)
        .with_for_update(of=User)
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived accounts must be restored through the Restore Account workflow with administrative remarks.",
        )

    if not payload.is_active and user.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot deactivate your own administrative account.",
        )

    if not payload.is_active and user.role == UserRole.BARANGAY_ADMIN and _count_other_active_admins(db, user.id) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot deactivate the last active Barangay Administrator account.",
        )

    user.is_active = payload.is_active
    revoked_sessions: list[int] = []
    if not payload.is_active:
        revoked_sessions = _revoke_user_access_artifacts(db, user.id)
        hold_user_schedules(db, user.id, current_user.id)

    db.add(
        SecurityAuditLog(
            actor_id=current_user.id,
            event_type="USER_REACTIVATED" if payload.is_active else "USER_DEACTIVATED",
            details=f"User #{user.id} ({user.role.value})",
        )
    )
    db.commit()
    if revoked_sessions:
        ws_manager.close_sessions_sync(revoked_sessions)
    db.refresh(user)

    admin_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_ADMIN], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=user.role.value,
        event_type="USER_STATUS_UPDATED",
        entity_type="user",
        entity_id=user.id,
        dedup_key=f"user_status:{user.id}:{uuid.uuid4().hex[:8]}",
        title=f"Account {'Activated' if user.is_active else 'Deactivated'}: {user.full_name}",
        message=user.email,
    )
    return _to_user_read(user)


@router.post(
    "/{user_id}/archive",
    response_model=UserRead,
    summary="Archive user account while preserving historical records (Admin)",
    dependencies=[Depends(verify_csrf)],
)
def archive_user(
    user_id: int,
    payload: UserLifecycleReasonRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    """Archive an account cleanly: revoke all access/sessions while retaining official records."""
    user = db.scalar(
        select(User)
        .options(selectinload(User.archived_by), selectinload(User.restored_by))
        .where(User.id == user_id)
        .with_for_update(of=User)
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot archive your own administrative account.",
        )

    if user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account is already archived.",
        )

    if user.role == UserRole.BARANGAY_ADMIN and _count_other_active_admins(db, user.id) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot archive the last active Barangay Administrator account.",
        )

    now = datetime.now(timezone.utc)
    user.is_archived = True
    user.is_active = False
    user.archived_at = now
    user.archived_by_id = current_user.id
    user.archive_reason = payload.reason

    revoked_sessions = _revoke_user_access_artifacts(db, user.id)
    hold_user_schedules(db, user.id, current_user.id)
    resolve_entity_notifications(db, entity_type="user", entity_id=user.id)
    db.add(
        SecurityAuditLog(
            actor_id=current_user.id,
            event_type="USER_ARCHIVED",
            details=f"User #{user.id} ({user.role.value}) archived — Reason: {payload.reason}",
        )
    )
    db.commit()
    if revoked_sessions:
        ws_manager.close_sessions_sync(revoked_sessions)
    db.refresh(user)

    admin_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_ADMIN], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=user.role.value,
        event_type="USER_ARCHIVED",
        entity_type="user",
        entity_id=user.id,
        dedup_key=f"user_archived:{user.id}:{uuid.uuid4().hex[:8]}",
        title=f"Account Archived: {user.full_name}",
        message=f"Historical records preserved. Reason: {payload.reason[:180]}",
    )
    return _to_user_read(user)


@router.post(
    "/{user_id}/restore",
    response_model=UserRead,
    summary="Restore an eligible archived account (Admin)",
    dependencies=[Depends(verify_csrf)],
)
def restore_user(
    user_id: int,
    payload: UserLifecycleReasonRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    """Restore an archived account without recreating previously invalidated sessions."""
    user = db.scalar(
        select(User)
        .options(selectinload(User.archived_by), selectinload(User.restored_by))
        .where(User.id == user_id)
        .with_for_update(of=User)
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if not user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only archived accounts can be restored.",
        )

    now = datetime.now(timezone.utc)
    user.is_archived = False
    user.is_active = True
    user.restored_at = now
    user.restored_by_id = current_user.id
    user.restore_reason = payload.reason

    # Ensure no dormant reset tokens remain usable across archive/restore cycles.
    _revoke_user_access_artifacts(db, user.id)
    db.add(
        SecurityAuditLog(
            actor_id=current_user.id,
            event_type="USER_RESTORED",
            details=f"User #{user.id} ({user.role.value}) restored — Reason: {payload.reason}",
        )
    )
    db.commit()
    db.refresh(user)

    admin_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_ADMIN], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=user.role.value,
        event_type="USER_RESTORED",
        entity_type="user",
        entity_id=user.id,
        dedup_key=f"user_restored:{user.id}:{uuid.uuid4().hex[:8]}",
        title=f"Account Restored: {user.full_name}",
        message=f"Reason: {payload.reason[:180]}",
    )
    return _to_user_read(user)


@router.patch(
    "/{user_id}/role",
    response_model=UserRead,
    summary="Update user role (Admin)",
    dependencies=[Depends(verify_csrf)],
)
def update_user_role(
    user_id: int,
    payload: UserRoleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    """Assign a new role to an account. Requires `users:manage`."""
    user = db.scalar(
        select(User)
        .options(selectinload(User.archived_by), selectinload(User.restored_by))
        .where(User.id == user_id)
        .with_for_update(of=User)
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.is_archived:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Restore the archived account before modifying role assignments.",
        )

    if user.id == current_user.id and payload.role != UserRole.BARANGAY_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot revoke your own administrative role.",
        )

    if (
        user.role == UserRole.BARANGAY_ADMIN
        and payload.role != UserRole.BARANGAY_ADMIN
        and _count_other_active_admins(db, user.id) == 0
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot demote the last active Barangay Administrator account.",
        )

    previous_role = user.role
    if previous_role == payload.role:
        return _to_user_read(user)

    user.role = payload.role
    revoked_sessions = _revoke_user_access_artifacts(db, user.id)
    if not has_permission(payload.role, Permission.ANNOUNCEMENTS_MANAGE):
        hold_user_schedules(db, user.id, current_user.id)
    db.add(
        SecurityAuditLog(
            actor_id=current_user.id,
            event_type="USER_ROLE_UPDATED",
            details=f"User #{user.id}: {previous_role.value} -> {payload.role.value}",
        )
    )
    db.commit()
    if revoked_sessions:
        ws_manager.close_sessions_sync(revoked_sessions)
    db.refresh(user)

    admin_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_ADMIN], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=user.role.value,
        event_type="USER_ROLE_UPDATED",
        entity_type="user",
        entity_id=user.id,
        dedup_key=f"user_role:{user.id}:{uuid.uuid4().hex[:8]}",
        title=f"Role Updated ({user.role.value}): {user.full_name}",
        message=user.email,
    )
    return _to_user_read(user)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_200_OK,
    summary="Permanently delete unused account without protected historical records (Admin)",
    dependencies=[Depends(verify_csrf)],
)
def delete_user(
    user_id: int,
    reason: Optional[str] = Query(None, max_length=500, description="Optional deletion reason for audit log"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    """Permanently delete an account ONLY when zero historical operational records depend on it."""
    user = db.scalar(select(User).where(User.id == user_id).with_for_update(of=User))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete your own administrative account.",
        )

    if (
        user.role == UserRole.BARANGAY_ADMIN
        and user.is_active
        and not user.is_archived
        and _count_other_active_admins(db, user.id) == 0
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete the last active Barangay Administrator account.",
        )

    contributions = _collect_user_contributions(db, user.id)
    if contributions.has_protected_records:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Cannot permanently delete account with preserved operational records "
                f"({_dependency_summary_text(contributions)}). Archive this account instead to revoke "
                f"access while preserving historical records."
            ),
        )

    deleted_name = user.full_name
    deleted_email = user.email
    deleted_role = user.role.value
    clean_reason = reason.strip() if reason and reason.strip() else "Unused account cleanup"

    resolve_entity_notifications(db, entity_type="user", entity_id=user.id)
    revoked_sessions = _revoke_user_access_artifacts(db, user.id)
    db.query(UserNotification).filter(UserNotification.recipient_id == user.id).delete()
    db.query(ArticleReadingSession).filter(ArticleReadingSession.resident_id == user.id).delete()
    db.query(StoredImage).filter(
        StoredImage.key.in_([f"face/{user.id}", f"pose/{user.id}"])
    ).delete()
    db.query(IdentityVerification).filter(IdentityVerification.user_id == user.id).update(
        {"user_id": None}
    )
    db.add(
        SecurityAuditLog(
            actor_id=current_user.id,
            event_type="USER_PERMANENTLY_DELETED",
            details=f"Permanently deleted unused User #{user.id} ({deleted_role}) — Reason: {clean_reason}",
        )
    )
    db.delete(user)
    db.commit()
    if revoked_sessions:
        ws_manager.close_sessions_sync(revoked_sessions)

    admin_ids = get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_ADMIN], exclude_user_id=current_user.id
    )
    create_notifications_for_users(
        db,
        admin_ids,
        module="users",
        sub_key=deleted_role,
        event_type="USER_DELETED",
        entity_type="user",
        entity_id=user_id,
        dedup_key=f"user_deleted:{user_id}:{uuid.uuid4().hex[:8]}",
        title=f"Unused Account Permanently Removed: {deleted_name}",
        message=deleted_email,
    )
    return {"message": "Unused account permanently deleted.", "id": user_id}
