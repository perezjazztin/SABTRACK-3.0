from app.core.websocket import ws_manager
from datetime import datetime, timezone
from typing import Literal, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from app.modules.notifications.service import email_service
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy import String, case, cast, literal, or_, select, func

from app.core.config import settings
from app.core.database import get_db
from app.core.pagination import paginate, pagination_params
from app.core.security import Permission, UserRole, has_permission
from app.core.deps import disable_cache, get_current_user, require_permission, require_role, verify_csrf
from app.modules.identity.models import is_seed_account, User
from app.modules.areas.models import Area
from app.modules.gamification.models import PointsLedger
from app.modules.notifications.user_notifications import (
    create_notifications_for_users,
    get_active_user_ids_by_roles,
    resolve_entity_notifications,
)
from app.modules.reports.locations import resolve_incident_location
from app.modules.reports.preparation import prepared_report_rows
from app.modules.reports.models import ArchiveReason, Report, ReportDisposition, ReportStatusHistory, ReportCategory, ReportStatus
from app.modules.reports.schemas import (
    ReportArchive,
    ReportCreate,
    ReportEdit,
    ReportRead,
    ReportRestore,
    ReportWithdraw,
    ReportStatusUpdate,
    ReportListResponse,
    StatusHistoryRead,
)
from app.modules.reports.service import can_resident_change, lock_reports, verify_replacement_photo
from app.modules.gamification.service import award_verified_report

router = APIRouter(dependencies=[Depends(disable_cache)])


# Transforms SQLAlchemy Report ORM instance into Pydantic ReportRead schema with full audit history.
def _to_report_read(report: Report, viewer: User) -> ReportRead:
    """Helper to convert Report model to ReportRead schema."""
    history_items = [
        StatusHistoryRead(
            id=h.id,
            previous_status=h.previous_status,
            new_status=h.new_status,
            changed_by_name=h.changed_by.full_name if h.changed_by else "System",
            changed_by_role=h.changed_by.role.value if h.changed_by else "SYSTEM",
            remarks=(None if viewer.role == UserRole.RESIDENT and h.action in {"ARCHIVED", "RESTORED"} else h.remarks),
            action=h.action,
            created_at=h.created_at,
        )
        for h in (report.status_history or [])
    ]

    return ReportRead(
        id=report.id,
        resident_id=report.resident_id,
        resident_name=report.resident.full_name if report.resident else "Unknown Resident",
        category=report.category,
        title=report.title,
        description=report.description,
        location_text=report.location_text,
        incident_location=report.incident_location,
        area_id=report.area_id,
        area_name=report.area.name if report.area else None,
        latitude=report.latitude,
        longitude=report.longitude,
        photo_url=report.photo_url,
        status=report.status,
        disposition=report.disposition,
        disposition_reason=report.disposition_reason,
        disposition_at=report.disposition_at,
        duplicate_of_id=report.duplicate_of_id if viewer.role == UserRole.BARANGAY_ADMIN else None,
        can_edit=viewer.role == UserRole.RESIDENT and report.resident_id == viewer.id and can_resident_change(report),
        admin_notes=report.admin_notes,
        is_demo_data=getattr(report, "is_demo_data", False),
        created_at=report.created_at,
        updated_at=report.updated_at,
        status_history=history_items,
    )


# POST endpoint creating a new community waste report and broadcasting real-time notification.
@router.post(
    "",
    response_model=ReportRead,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a community waste report",
    dependencies=[Depends(verify_csrf)],
)
def create_report(
    payload: ReportCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.REPORTS_CREATE)),
) -> ReportRead:
    """Submits a new waste violation or uncollected garbage report.
    
    Creates the report and logs the initial immutable status history entry.
    """
    canonical_incident_location, resolved_area_id = resolve_incident_location(
        db, payload.incident_location, payload.area_id,
    )
    new_report = Report(
        resident_id=current_user.id,
        category=payload.category,
        title=payload.title,
        description=payload.description,
        location_text=payload.location_text,
        incident_location=canonical_incident_location,
        area_id=resolved_area_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        photo_url=payload.photo_url,
        status=ReportStatus.SUBMITTED,
        is_demo_data=is_seed_account(current_user.email),
        civic_task_eligible=True,
    )
    db.add(new_report)
    db.flush()

    # Create initial immutable status history record
    initial_history = ReportStatusHistory(
        report_id=new_report.id,
        previous_status=None,
        new_status=ReportStatus.SUBMITTED.value,
        changed_by_user_id=current_user.id,
        remarks="Report initially submitted by resident.",
    )
    db.add(initial_history)

    personnel_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN],
        exclude_user_id=current_user.id,
    )
    create_notifications_for_users(
        db,
        personnel_ids,
        module="reports",
        sub_key=ReportStatus.SUBMITTED.value,
        event_type="REPORT_CREATED",
        entity_type="report",
        entity_id=new_report.id,
        dedup_key=f"report_created:{new_report.id}",
        title=f"New Waste Report #{new_report.id}: {new_report.title}",
        message=f"{canonical_incident_location} · {new_report.location_text}"[:255],
        commit=False,
    )
    db.commit()
    db.refresh(new_report)
    ws_manager.send_to_users_sync(personnel_ids, {"type": "NOTIFICATION_CREATED", "entity": "notifications"})

    ws_manager.send_to_users_sync(
        {*personnel_ids, current_user.id}, {"type": "REPORT_CREATED", "entity": "reports"},
    )

    return _to_report_read(new_report, current_user)


@router.get(
    "/my",
    response_model=ReportListResponse,
    summary="List current resident's submitted reports",
)
def list_my_reports(
    report_status: Optional[ReportStatus] = Query(None, alias="status"),
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.REPORTS_READ_SELF)),
) -> ReportListResponse:
    """Returns all reports submitted by the authenticated resident, newest first."""
    scope = (Report.resident_id == current_user.id, Report.disposition.is_(None))
    filters = (*scope, Report.status == report_status) if report_status else scope
    return _list_report_page(
        db, current_user, filters, scope, paging, "newest",
    )


@router.get(
    "",
    response_model=ReportListResponse,
    summary="Review all community reports (Staff / Admin)",
)
def list_all_reports(
    category: Optional[ReportCategory] = Query(None, description="Filter by category"),
    report_status: Optional[ReportStatus] = Query(None, alias="status", description="Filter by status"),
    area_id: Optional[int] = Query(None, description="Filter by service area ID"),
    unassigned_area: bool = Query(False, description="Filter reports without an assigned service area"),
    scope: Literal["active", "inactive"] = "active",
    include_metrics: bool = False,
    search: str | None = Query(None, max_length=200),
    sort: Literal["urgent", "newest", "oldest", "recently_updated"] = "newest",
    completed_only: bool = False,
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.REPORTS_REVIEW)),
) -> ReportListResponse:
    """Returns all community reports for staff review, with optional category/status filters."""
    if scope == "inactive":
        if current_user.role != UserRole.BARANGAY_ADMIN:
            raise HTTPException(403, "Only barangay administrators can review archived or withdrawn reports.")
        scope_filters = (Report.disposition.is_not(None),)
    else:
        scope_filters = (Report.disposition.is_(None),)

    filters = list(scope_filters)
    if category:
        filters.append(Report.category == category)
    if report_status:
        filters.append(Report.status == report_status)
    if unassigned_area:
        filters.append(Report.area_id.is_(None))
    elif area_id is not None:
        filters.append(Report.area_id == area_id)
    if completed_only:
        filters.append(Report.status.in_([ReportStatus.RESOLVED, ReportStatus.REJECTED]))
    if search and (term := search.strip()):
        filters.append(or_(
            Report.title.icontains(term, autoescape=True),
            Report.location_text.icontains(term, autoescape=True),
            Report.incident_location.icontains(term, autoescape=True),
            Report.area.has(Area.name.icontains(term, autoescape=True)),
            Report.description.icontains(term, autoescape=True),
            Report.resident.has(User.full_name.icontains(term, autoescape=True)),
            (literal("#") + cast(Report.id, String)).contains(term, autoescape=True),
        ))

    result = _list_report_page(db, current_user, filters, scope_filters, paging, sort)
    if include_metrics:
        prepared = prepared_report_rows(datetime.now(timezone.utc))
        total, resolved = db.execute(
            select(func.count(Report.id), func.count(Report.id).filter(Report.status == ReportStatus.RESOLVED))
            .join(prepared, Report.id == prepared.c.id)
            .where(prepared.c.outcome == "included")
        ).one()
        result.valid_total = total
        result.valid_resolved = resolved
    return result


def _list_report_page(db, viewer, filters, scope_filters, paging, sort):
    stmt = select(Report).where(*filters)
    if sort == "urgent":
        priority = case(
            {ReportStatus.SUBMITTED: 0, ReportStatus.UNDER_REVIEW: 1, ReportStatus.IN_PROGRESS: 2,
             ReportStatus.RESOLVED: 3, ReportStatus.REJECTED: 4},
            value=Report.status, else_=5,
        )
        stmt = stmt.order_by(priority)
    if sort == "oldest":
        order = (Report.created_at.asc(), Report.id.asc())
    elif sort == "recently_updated":
        order = (Report.updated_at.desc(), Report.id.desc())
    else:
        order = (Report.created_at.desc(), Report.id.desc())
    stmt, info = paginate(db, stmt.order_by(*order), paging)
    items = [_to_report_read(report, viewer) for report in db.scalars(stmt)]
    counts = None
    if info:
        counts = {
            value.value: count
            for value, count in db.execute(
                select(Report.status, func.count()).where(*scope_filters).group_by(Report.status)
            )
        }
    return ReportListResponse(
        items=items, total=info.total if info else len(items), pagination=info, status_counts=counts,
    )


@router.get(
    "/{report_id}",
    response_model=ReportRead,
    summary="Get single report details and status timeline",
)
def get_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ReportRead:
    """Retrieves full details and complete status history of a report."""
    stmt = select(Report).where(Report.id == report_id)
    report = db.execute(stmt).scalar_one_or_none()

    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found",
        )

    # Check authorization: resident must own it, or user must have reports:review
    is_owner = report.resident_id == current_user.id
    can_review = has_permission(current_user.role, Permission.REPORTS_REVIEW) and (
        report.disposition is None or current_user.role == UserRole.BARANGAY_ADMIN
    )

    if not (is_owner or can_review):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this report",
        )

    return _to_report_read(report, current_user)


def _report_reviewers(db: Session, actor_id: int) -> list[int]:
    return get_active_user_ids_by_roles(
        db, [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN], exclude_user_id=actor_id,
    )


def _require_resident_report(db: Session, report_id: int, resident_id: int) -> Report:
    report = lock_reports(db, report_id).get(report_id)
    if report is None or report.resident_id != resident_id:
        raise HTTPException(404, "Report not found")
    if not can_resident_change(report):
        raise HTTPException(409, "Only active reports that have never entered review can be changed.")
    return report


def _record_lifecycle_action(db: Session, report: Report, actor: User, action: str, remarks: str) -> ReportRead:
    history = ReportStatusHistory(
        previous_status=report.status.value, new_status=report.status.value,
        changed_by_user_id=actor.id, action=action, remarks=remarks,
    )
    report.status_history.append(history)
    db.flush()
    reviewers = _report_reviewers(db, actor.id)
    if action in {"WITHDRAWN", "ARCHIVED"}:
        resolve_entity_notifications(db, entity_type="report", entity_id=report.id, commit=False)

    if action in {"EDITED", "RESTORED"} and report.status == ReportStatus.SUBMITTED:
        create_notifications_for_users(
            db, reviewers, module="reports", sub_key=ReportStatus.SUBMITTED.value,
            event_type=f"REPORT_{action}", entity_type="report", entity_id=report.id,
            dedup_key=f"report_action:{history.id}", title=f"Report #{report.id} {action.lower()}",
            message=report.title, supersede_existing_unread=True, commit=False,
        )
    if action in {"ARCHIVED", "RESTORED"} and actor.id != report.resident_id:
        create_notifications_for_users(
            db, [report.resident_id], module="reports", sub_key=action,
            event_type=f"REPORT_{action}", entity_type="report", entity_id=report.id,
            dedup_key=f"report_action:{history.id}", title=f"Your report #{report.id} was {action.lower()}",
            message=report.title, supersede_existing_unread=True, commit=False,
        )

    db.commit()
    ws_manager.send_to_users_sync(
        set(reviewers) | {actor.id, report.resident_id}, {"type": "NOTIFICATION_UPDATED", "entity": "notifications"},
    )
    ws_manager.send_to_users_sync(
        set(reviewers) | {actor.id, report.resident_id}, {"type": f"REPORT_{action}", "entity": "reports"},
    )
    return _to_report_read(report, actor)


@router.patch("/{report_id}", response_model=ReportRead, dependencies=[Depends(verify_csrf)])
def edit_report(
    report_id: int, payload: ReportEdit, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
) -> ReportRead:
    report = _require_resident_report(db, report_id, current_user.id)
    changes = payload.model_dump(exclude_none=True)
    submitted_area_id = changes.pop("area_id", None)
    resolved_area_id = report.area_id
    area_changed = False
    if "incident_location" in changes:
        canonical_loc, resolved_area_id = resolve_incident_location(
            db, changes["incident_location"], submitted_area_id,
        )
        changes["incident_location"] = canonical_loc
        area_changed = resolved_area_id != report.area_id

    changed_fields = [key for key, value in changes.items() if getattr(report, key) != value]
    if not changed_fields and not area_changed:
        return _to_report_read(report, current_user)
    if payload.photo_url is not None and "photo_url" in changed_fields:
        verify_replacement_photo(db, payload.photo_url, current_user.id)
    if "incident_location" in changes:
        if "incident_location" in changed_fields or "location_text" in changed_fields or area_changed:
            report.latitude = report.longitude = None
        if area_changed:
            report.area_id = resolved_area_id
            db.expire(report, ["area"])
    elif "location_text" in changed_fields:
        # Coordinates and area mapped to the previous location no longer describe the incident.
        report.latitude = report.longitude = report.area_id = None
    for field in changed_fields:
        setattr(report, field, changes[field])
    if not changed_fields and area_changed:
        changed_fields.append("incident_location")
    fields = ", ".join(field.replace("_", " ") for field in changed_fields)
    return _record_lifecycle_action(db, report, current_user, "EDITED", f"Resident edited {fields}.")


@router.post("/{report_id}/withdraw", response_model=ReportRead, dependencies=[Depends(verify_csrf)])
def withdraw_report(
    report_id: int, payload: ReportWithdraw, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
) -> ReportRead:
    report = _require_resident_report(db, report_id, current_user.id)
    report.disposition = ReportDisposition.WITHDRAWN.value
    report.disposition_reason = payload.reason.value
    report.disposition_at = datetime.now(timezone.utc)
    reason = payload.reason.value.replace("_", " ").capitalize()
    return _record_lifecycle_action(db, report, current_user, "WITHDRAWN", f"{reason}. {payload.details or ''}".strip())


@router.post("/{report_id}/archive", response_model=ReportRead, dependencies=[Depends(verify_csrf)])
def archive_report(
    report_id: int, payload: ReportArchive, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.BARANGAY_ADMIN)),
) -> ReportRead:
    linked_id = payload.duplicate_of_id
    if linked_id == report_id:
        raise HTTPException(422, "A duplicate must link to a different report.")
    reports = lock_reports(db, report_id, linked_id) if linked_id is not None else lock_reports(db, report_id)
    report = reports.get(report_id)
    if report is None:
        raise HTTPException(404, "Report not found")
    if report.disposition is not None:
        raise HTTPException(409, "Only active reports can be archived.")
    if linked_id is not None:
        original = reports.get(linked_id)
        if original is None or original.disposition is not None or original.is_demo_data != report.is_demo_data:
            raise HTTPException(422, "Choose an active original report from the same dataset.")

    report.disposition = ReportDisposition.ARCHIVED.value
    report.disposition_reason = payload.reason.value
    report.disposition_at = datetime.now(timezone.utc)
    report.duplicate_of_id = linked_id
    flag_modified(report, "updated_at")
    reason = payload.reason.value.replace("_", " ").capitalize()
    linked_note = f" Original report #{linked_id}." if linked_id else ""
    notes = f"{reason}.{linked_note} {payload.details or ''}".strip()
    return _record_lifecycle_action(db, report, current_user, "ARCHIVED", notes)


@router.post("/{report_id}/restore", response_model=ReportRead, dependencies=[Depends(verify_csrf)])
def restore_report(
    report_id: int, payload: ReportRestore, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.BARANGAY_ADMIN)),
) -> ReportRead:
    report = lock_reports(db, report_id).get(report_id)
    if report is None:
        raise HTTPException(404, "Report not found")
    if report.disposition != ReportDisposition.ARCHIVED.value:
        raise HTTPException(409, "Only administratively archived reports can be restored.")
    report.disposition = report.disposition_reason = report.disposition_at = report.duplicate_of_id = None
    flag_modified(report, "updated_at")
    return _record_lifecycle_action(db, report, current_user, "RESTORED", payload.reason)


@router.patch(
    "/{report_id}/status",
    response_model=ReportRead,
    summary="Update report status (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def update_report_status(
    report_id: int,
    payload: ReportStatusUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.REPORTS_REVIEW)),
) -> ReportRead:
    """Updates report status and appends an immutable record to report_status_history."""
    report = lock_reports(db, report_id).get(report_id)

    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found",
        )

    if report.disposition is not None:
        raise HTTPException(409, "Only active reports can have their status updated.")

    previous_status = report.status.value
    existing_ledger_ids = set(
        db.scalars(
            select(PointsLedger.id).where(PointsLedger.resident_id == report.resident_id)
        ).all()
    )

    report.status = payload.status

    if payload.admin_notes is not None:
        report.admin_notes = payload.admin_notes

    if (
        previous_status != ReportStatus.RESOLVED.value
        and payload.status == ReportStatus.RESOLVED
    ):
        award_verified_report(db, report)

    # Add immutable history record
    history_entry = ReportStatusHistory(
        report_id=report.id,
        previous_status=previous_status,
        new_status=payload.status.value,
        changed_by_user_id=current_user.id,
        remarks=payload.remarks or f"Status changed to {payload.status.value}",
    )
    db.add(history_entry)
    db.flush()

    # Notify owning resident of status change (superseding any older unread status badge for this report)
    if report.resident_id != current_user.id:
        create_notifications_for_users(
            db,
            [report.resident_id],
            module="reports",
            sub_key=report.status.value,
            event_type="REPORT_STATUS_CHANGED",
            entity_type="report",
            entity_id=report.id,
            dedup_key=f"report_status:{report.id}:{history_entry.id}",
            title=f"Report #{report.id} Status: {report.status.value.replace('_', ' ').title()}",
            message=payload.remarks or payload.admin_notes or report.title,
            supersede_existing_unread=True,
            commit=False,
        )

    # Notify resident if resolving this report triggered any new SAB-Points bonus ledger entries
    stmt_ledger = select(PointsLedger).where(PointsLedger.resident_id == report.resident_id)
    if existing_ledger_ids:
        stmt_ledger = stmt_ledger.where(~PointsLedger.id.in_(existing_ledger_ids))
    new_ledger_entries = db.scalars(stmt_ledger).all()
    for entry in new_ledger_entries:
        create_notifications_for_users(
            db,
            [report.resident_id],
            module="points",
            sub_key="history",
            event_type="POINTS_AWARDED",
            entity_type="points_ledger",
            entity_id=entry.id,
            dedup_key=f"ledger:{entry.id}",
            title=f"+{entry.points} SAB-Points Awarded",
            message=entry.description,
            commit=False,
        )

    # Clear acting reviewer's notification and any stale SUBMITTED triage badge when status moves on
    resolve_entity_notifications(
        db,
        entity_type="report",
        entity_id=report.id,
        recipient_ids=[current_user.id],
        commit=False,
    )
    if report.status != ReportStatus.SUBMITTED:
        resolve_entity_notifications(
            db,
            entity_type="report",
            entity_id=report.id,
            sub_key=ReportStatus.SUBMITTED.value,
            commit=False,
        )

    db.commit()
    affected_users = set(_report_reviewers(db, current_user.id)) | {current_user.id, report.resident_id}
    ws_manager.send_to_users_sync(affected_users, {"type": "NOTIFICATION_UPDATED", "entity": "notifications"})

    ws_manager.send_to_users_sync(affected_users, {"type": "REPORT_STATUS_CHANGED", "entity": "reports"})

    # Dispatch email advisory to resident (inline on serverless so response return does not freeze delivery)
    if report.resident and report.resident.email:
        status_email_kwargs = dict(
            to_email=report.resident.email,
            resident_name=report.resident.full_name,
            report_id=report.id,
            new_status=report.status.value,
            previous_status=previous_status,
            remarks=payload.remarks or payload.admin_notes,
            category=report.category.value if report.category else None,
        )
        if settings.VERCEL:
            email_service.send_report_status_update(**status_email_kwargs)
        else:
            background_tasks.add_task(email_service.send_report_status_update, **status_email_kwargs)

    return _to_report_read(report, current_user)
