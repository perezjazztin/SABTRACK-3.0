import secrets
import string
from datetime import datetime, timedelta, timezone
from typing import Optional, List
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import String, cast, select, and_, func, desc, or_, update
from sqlalchemy.exc import IntegrityError

from app.modules.gamification.models import (
    Initiative,
    ParticipationClaim,
    PointsLedger,
    ArticleReadAward,
    ArticleReadingSession,
    RewardItem,
    RedemptionRequest,
    ClaimActivityType,
    ClaimStatus,
    RedemptionStatus,
    TransactionType,
    AWARD_TYPES,
)
from app.modules.gamification.schemas import (
    InitiativeCreate,
    InitiativeRead,
    ClaimCreate,
    ClaimRead,
    ClaimReviewPayload,
    RedemptionReviewPayload,
    PointsLedgerRead,
    ResidentPointsSummary,
    RewardItemRead,
    RedemptionRequestRead,
    CivicTaskItem,
    LeaderboardEntry,
    ArticleReadingCompletion,
    ArticleReadingSessionRead,
    ArticleReadingStatus,
    AwarenessHeartbeatResponse,
    AwarenessStatusResponse,
    AwardRead,
    AwardDetail,
    AwardCorrectionPayload,
    AwardCorrectionRead,
    RewardUpdate,
)
from app.modules.identity.models import is_seed_account, SecurityAuditLog, User
from app.modules.gamification.demo_evidence import is_demo_claim_photo
from app.modules.gamification.evidence import claim_evidence_fields, validate_claim_photo
from app.modules.notifications.user_notifications import create_notifications_for_users
from app.modules.reports.models import Report, ReportStatus
from app.core.security import UserRole
from app.core.pagination import PageResponse, paginate


def _lock_row(db: Session, model, row_id: int):
    # SQLite ignores FOR UPDATE. Acquire its write lock before reading mutable state.
    if db.get_bind().dialect.name == "sqlite":
        db.execute(update(model).where(model.id == row_id).values(id=model.id))
    # Eager relationships can add outer joins. Lock only the requested table.
    return db.scalar(
        select(model)
        .where(model.id == row_id)
        .with_for_update(of=model)
        .execution_options(populate_existing=True)
    )


def _points_balance(db: Session, resident_id: int) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(PointsLedger.points), 0)).where(PointsLedger.resident_id == resident_id)
    ) or 0


DEFAULT_REWARDS = [
    {
        "name": "₱100 Mobile Load",
        "description": "In-app academic demonstration only. This voucher is recorded for academic demonstration and does not issue mobile credit or physical goods.",
        "points_required": 500,
        "category": "DIGITAL",
        "stock_quantity": 50,
        "image_url": "/images/rewards/load_100.jpg",
        "is_active": True,
        "is_demo_data": True,
    },
    {
        "name": "5kg Rice",
        "description": "In-app academic demonstration only. This voucher is recorded for academic demonstration and does not issue mobile credit or physical goods.",
        "points_required": 1000,
        "category": "GOODS",
        "stock_quantity": 30,
        "image_url": "/images/rewards/rice_5kg.jpg",
        "is_active": True,
        "is_demo_data": True,
    },
    {
        "name": "10kg Rice",
        "description": "In-app academic demonstration only. This voucher is recorded for academic demonstration and does not issue mobile credit or physical goods.",
        "points_required": 2000,
        "category": "GOODS",
        "stock_quantity": 20,
        "image_url": "/images/rewards/rice_10kg.jpg",
        "is_active": True,
        "is_demo_data": True,
    },
    {
        "name": "₱500 Worth of Groceries",
        "description": "In-app academic demonstration only. This voucher is recorded for academic demonstration and does not issue mobile credit or physical goods.",
        "points_required": 2500,
        "category": "VOUCHER",
        "stock_quantity": 15,
        "image_url": "/images/rewards/grocery_500.jpg",
        "is_active": True,
        "is_demo_data": True,
    },
]

AWARENESS_RESOURCES = {
    # Videos
    "video-segregation-3rs": "Tamang Paghihiwalay ng Basura (Segregation & 3Rs)",
    "video-ra-9003": "Batas sa Basura (RA 9003 Guidelines)",
    "video-composting-guide": "Paano Mag-Compost sa Bahay (Home & Container Composting)",
    # Articles
    "article-ra-9003": "Republic Act 9003: Ecological Solid Waste Management Act",
    "article-collection-discipline": "Curbside Collection Etiquette & Schedule Discipline",
    "article-home-composting": "Backyard & Apartment Composting Guide",
    "article-diy-waste-reduction": "Zero-Waste Living: 5 Practical Household Swaps",
    "article-sdgs-sabtrack": "Sustainable Development Goals (SDGs) & Digital Governance",
    "article-epr-act-11898": "RA 11898: Extended Producer Responsibility (EPR) Act of 2022",
    "article-open-burning-health": "Health Hazards of Open Burning (Pagsisiga) & Clean Air Act",
    "article-ewaste-hazardous-safety": "Electronic Waste (E-Waste) & Household Hazardous Materials Protocol",
    "article-mrf-circular-economy": "Materials Recovery Facility (MRF) Operations & Circular Economy",
}

ELIGIBLE_ARTICLE_IDS = tuple(AWARENESS_RESOURCES.keys())
ARTICLE_READING_DAILY_LIMIT = 3
ARTICLE_READING_POINTS = 5
ARTICLE_READING_MINIMUM_SECONDS = 20
AWARENESS_TICK_SECONDS = 45
AWARENESS_RESOURCE_MAX_POINTS = 5
AWARENESS_DAILY_POINTS_LIMIT = 20
PHILIPPINE_TIMEZONE = ZoneInfo("Asia/Manila")


# Calculates start and end of current calendar day in Philippine Time (UTC+8) for daily point limits.
def _article_reading_day_bounds(now: datetime) -> tuple[datetime, datetime]:
    local_now = now.astimezone(PHILIPPINE_TIMEZONE)
    local_start = datetime.combine(
        local_now.date(),
        datetime.min.time(),
        tzinfo=PHILIPPINE_TIMEZONE,
    )
    local_end = local_start + timedelta(days=1)
    return (
        local_start.astimezone(timezone.utc),
        local_end.astimezone(timezone.utc),
    )


# Queries the count of article reading awards claimed today by a resident for daily cap enforcement.
def _count_article_awards_today(db: Session, resident_id: int, now: datetime) -> int:
    start, end = _article_reading_day_bounds(now)
    return int(
        db.scalar(
            select(func.count(PointsLedger.id)).where(
                PointsLedger.resident_id == resident_id,
                PointsLedger.transaction_type == TransactionType.ARTICLE_READ_AWARD,
                PointsLedger.created_at >= start,
                PointsLedger.created_at < end,
            )
        )
        or 0
    )


# Retrieves educational article reading status and completed article IDs for the current resident.
def get_article_reading_status(db: Session, resident_id: int) -> ArticleReadingStatus:
    now = datetime.now(timezone.utc)
    completed_article_ids = db.scalars(
        select(ArticleReadAward.article_id).where(
            ArticleReadAward.resident_id == resident_id
        )
    ).all()
    return ArticleReadingStatus(
        completed_article_ids=sorted(completed_article_ids),
        awards_today=_count_article_awards_today(db, resident_id, now),
        daily_limit=ARTICLE_READING_DAILY_LIMIT,
        points_per_article=ARTICLE_READING_POINTS,
        minimum_read_seconds=ARTICLE_READING_MINIMUM_SECONDS,
    )


def get_awareness_status(db: Session, resident_id: int) -> AwarenessStatusResponse:
    now = datetime.now(timezone.utc)
    start, end = _article_reading_day_bounds(now)

    # Calculate points earned per resource from PointsLedger
    ledger_points = db.execute(
        select(PointsLedger.task_source_id)
        .where(
            PointsLedger.resident_id == resident_id,
            PointsLedger.task_key == "awareness_engagement",
        )
    ).scalars().all()

    resource_points: dict[str, int] = {}
    for source_id in ledger_points:
        if source_id and ":pt-" in source_id:
            res_id = source_id.split(":pt-")[0]
            resource_points[res_id] = resource_points.get(res_id, 0) + 1

    # Include legacy awards as 5 base points
    legacy_awards = db.scalars(
        select(ArticleReadAward.article_id).where(
            ArticleReadAward.resident_id == resident_id
        )
    ).all()
    for c_id in legacy_awards:
        resource_points[c_id] = min(AWARENESS_RESOURCE_MAX_POINTS, resource_points.get(c_id, 0) + 5)

    awareness_pts_today = int(
        db.scalar(
            select(func.coalesce(func.sum(PointsLedger.points), 0)).where(
                PointsLedger.resident_id == resident_id,
                PointsLedger.transaction_type == TransactionType.ARTICLE_READ_AWARD,
                PointsLedger.created_at >= start,
                PointsLedger.created_at < end,
            )
        )
        or 0
    )

    return AwarenessStatusResponse(
        resource_points=resource_points,
        daily_points_today=awareness_pts_today,
        daily_limit=AWARENESS_DAILY_POINTS_LIMIT,
        interval_seconds=AWARENESS_TICK_SECONDS,
        max_points_per_resource=AWARENESS_RESOURCE_MAX_POINTS,
    )


def open_article_reading_session(
    db: Session,
    resident_id: int,
    article_id: str,
) -> ArticleReadingSessionRead:
    if article_id not in ELIGIBLE_ARTICLE_IDS and not (
        article_id.startswith("article-custom-")
        or article_id.startswith("video-custom-")
        or article_id.startswith("custom-")
    ):
        raise ValueError("This article is not eligible for a reading reward.")

    resident = _lock_row(db, User, resident_id)
    if not resident:
        raise ValueError("Resident is not available.")

    awarded = db.scalar(
        select(ArticleReadAward.id).where(
            ArticleReadAward.resident_id == resident_id,
            ArticleReadAward.article_id == article_id,
        )
    )
    if awarded is not None:
        return ArticleReadingSessionRead(
            article_id=article_id,
            session_id=None,
            opened_at=None,
            already_read=True,
        )

    now = datetime.now(timezone.utc)
    reading_session = db.scalar(
        select(ArticleReadingSession)
        .where(
            ArticleReadingSession.resident_id == resident_id,
            ArticleReadingSession.article_id == article_id,
        )
        .with_for_update()
    )
    session_id = uuid4()
    if reading_session is None:
        reading_session = ArticleReadingSession(
            id=session_id,
            resident_id=resident_id,
            article_id=article_id,
            opened_at=now,
            consumed=False,
        )
        db.add(reading_session)
    else:
        reading_session.id = session_id
        reading_session.opened_at = now
        reading_session.consumed = False

    db.commit()
    return ArticleReadingSessionRead(
        article_id=article_id,
        session_id=session_id,
        opened_at=now,
        already_read=False,
    )


def complete_article_reading(
    db: Session,
    resident_id: int,
    session_id: UUID,
) -> ArticleReadingCompletion:
    resident = _lock_row(db, User, resident_id)
    if not resident:
        raise ValueError("Invalid or unavailable article reading session.")

    reading_session = db.scalar(
        select(ArticleReadingSession)
        .where(
            ArticleReadingSession.id == session_id,
            ArticleReadingSession.resident_id == resident_id,
        )
        .with_for_update()
    )
    if reading_session is None or reading_session.article_id not in ELIGIBLE_ARTICLE_IDS:
        raise ValueError("Invalid or unavailable article reading session.")

    now = datetime.now(timezone.utc)
    existing_award = db.scalar(
        select(ArticleReadAward).where(
            ArticleReadAward.resident_id == resident_id,
            ArticleReadAward.article_id == reading_session.article_id,
        )
    )
    if existing_award is not None:
        if not reading_session.consumed:
            reading_session.consumed = True
            db.commit()
        return ArticleReadingCompletion(
            article_id=reading_session.article_id,
            status="ALREADY_READ",
            points_awarded=0,
            awards_today=_count_article_awards_today(db, resident_id, now),
        )
    if reading_session.consumed:
        raise ValueError("Invalid or unavailable article reading session.")

    opened_at = reading_session.opened_at
    if opened_at.tzinfo is None:
        opened_at = opened_at.replace(tzinfo=timezone.utc)
    if (now - opened_at).total_seconds() < ARTICLE_READING_MINIMUM_SECONDS:
        raise ValueError("Read the article for at least 20 seconds before completing.")

    awards_today = _count_article_awards_today(db, resident_id, now)
    if awards_today >= ARTICLE_READING_DAILY_LIMIT:
        reading_session.consumed = True
        db.commit()
        return ArticleReadingCompletion(
            article_id=reading_session.article_id,
            status="DAILY_LIMIT_REACHED",
            points_awarded=0,
            awards_today=awards_today,
        )

    ledger_entry = PointsLedger(
        resident_id=resident_id,
        points=ARTICLE_READING_POINTS,
        transaction_type=TransactionType.ARTICLE_READ_AWARD,
        description=f"Awareness Hub article read: {reading_session.article_id}",
        task_key="awareness_article_reading",
        task_source_id=reading_session.article_id,
        created_at=now,
    )
    db.add(ledger_entry)
    reading_session.consumed = True
    try:
        db.flush()
        db.add(
            ArticleReadAward(
                resident_id=resident_id,
                article_id=reading_session.article_id,
                ledger_entry_id=ledger_entry.id,
                awarded_at=now,
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        existing_award = db.scalar(
            select(ArticleReadAward).where(
                ArticleReadAward.resident_id == resident_id,
                ArticleReadAward.article_id == reading_session.article_id,
            )
        )
        if existing_award is None:
            raise
        return ArticleReadingCompletion(
            article_id=reading_session.article_id,
            status="ALREADY_READ",
            points_awarded=0,
            awards_today=_count_article_awards_today(db, resident_id, now),
        )

    return ArticleReadingCompletion(
        article_id=reading_session.article_id,
        status="AWARDED",
        points_awarded=ARTICLE_READING_POINTS,
        awards_today=_count_article_awards_today(db, resident_id, now),
    )


def record_awareness_heartbeat(
    db: Session,
    resident_id: int,
    resource_id: str,
    session_id: Optional[UUID] = None,
) -> AwarenessHeartbeatResponse:
    if resource_id not in AWARENESS_RESOURCES and not (
        resource_id.startswith("article-custom-")
        or resource_id.startswith("video-custom-")
        or resource_id.startswith("custom-")
    ):
        raise ValueError(f"Unknown awareness resource: {resource_id}")

    resident = _lock_row(db, User, resident_id)
    if not resident:
        raise ValueError("Resident not found.")

    now = datetime.now(timezone.utc)
    start, end = _article_reading_day_bounds(now)

    # Count heartbeat points earned for this resource
    hb_count = int(
        db.scalar(
            select(func.count(PointsLedger.id)).where(
                PointsLedger.resident_id == resident_id,
                PointsLedger.task_key == "awareness_engagement",
                PointsLedger.task_source_id.like(f"{resource_id}:pt-%"),
            )
        )
        or 0
    )
    legacy_award = db.scalar(
        select(ArticleReadAward.id).where(
            ArticleReadAward.resident_id == resident_id,
            ArticleReadAward.article_id == resource_id,
        )
    )
    base_pts = 5 if legacy_award is not None else 0
    pts_for_resource = min(AWARENESS_RESOURCE_MAX_POINTS, base_pts + hb_count)

    daily_points = int(
        db.scalar(
            select(func.coalesce(func.sum(PointsLedger.points), 0)).where(
                PointsLedger.resident_id == resident_id,
                PointsLedger.transaction_type == TransactionType.ARTICLE_READ_AWARD,
                PointsLedger.created_at >= start,
                PointsLedger.created_at < end,
            )
        )
        or 0
    )

    if pts_for_resource >= AWARENESS_RESOURCE_MAX_POINTS:
        return AwarenessHeartbeatResponse(
            resource_id=resource_id,
            status="RESOURCE_CAP_REACHED",
            points_awarded=0,
            points_earned=AWARENESS_RESOURCE_MAX_POINTS,
            max_points=AWARENESS_RESOURCE_MAX_POINTS,
            daily_points_today=daily_points,
            daily_limit=AWARENESS_DAILY_POINTS_LIMIT,
            total_points=get_resident_points_summary(db, resident_id).total_points,
        )

    if daily_points >= AWARENESS_DAILY_POINTS_LIMIT:
        return AwarenessHeartbeatResponse(
            resource_id=resource_id,
            status="DAILY_LIMIT_REACHED",
            points_awarded=0,
            points_earned=pts_for_resource,
            max_points=AWARENESS_RESOURCE_MAX_POINTS,
            daily_points_today=daily_points,
            daily_limit=AWARENESS_DAILY_POINTS_LIMIT,
            total_points=get_resident_points_summary(db, resident_id).total_points,
        )

    next_pt = pts_for_resource + 1
    resource_label = AWARENESS_RESOURCES.get(resource_id, resource_id)
    ledger_entry = PointsLedger(
        resident_id=resident_id,
        points=1,
        transaction_type=TransactionType.ARTICLE_READ_AWARD,
        description=f"Awareness Hub (+1 pt): {resource_label}",
        task_key="awareness_engagement",
        task_source_id=f"{resource_id}:pt-{next_pt}",
        created_at=now,
    )
    db.add(ledger_entry)
    db.commit()

    new_total = get_resident_points_summary(db, resident_id).total_points

    return AwarenessHeartbeatResponse(
        resource_id=resource_id,
        status="AWARDED",
        points_awarded=1,
        points_earned=next_pt,
        max_points=AWARENESS_RESOURCE_MAX_POINTS,
        daily_points_today=daily_points + 1,
        daily_limit=AWARENESS_DAILY_POINTS_LIMIT,
        total_points=new_total,
    )


def ensure_default_rewards(db: Session) -> None:
    """Seeds default rewards catalog if table is empty (e.g. in-memory test isolation)."""
    count = db.scalar(select(func.count(RewardItem.id))) or 0
    if count == 0:
        for item in DEFAULT_REWARDS:
            db.add(RewardItem(**item))
        db.commit()
    else:
        updated = False
        for item in DEFAULT_REWARDS:
            existing = db.scalar(select(RewardItem).where(RewardItem.name == item["name"]))
            if existing and not existing.image_url and item.get("image_url"):
                existing.image_url = item["image_url"]
                updated = True
        if updated:
            db.commit()


def get_initiatives(db: Session, active_only: bool = True) -> List[InitiativeRead]:
    stmt = select(Initiative).order_by(desc(Initiative.created_at))
    if active_only:
        stmt = stmt.where(Initiative.is_active == True)
    results = db.scalars(stmt).all()
    return [InitiativeRead.model_validate(i) for i in results]


def create_initiative(db: Session, payload: InitiativeCreate) -> InitiativeRead:
    initiative = Initiative(
        title=payload.title,
        description=payload.description,
        points_reward=payload.points_reward,
        event_date=payload.event_date,
        location=payload.location,
        is_active=True,
        is_demo_data=True,
    )
    db.add(initiative)
    db.commit()
    db.refresh(initiative)
    return InitiativeRead.model_validate(initiative)


def submit_claim(db: Session, resident_id: int, payload: ClaimCreate) -> ClaimRead:
    evidence_url = (payload.evidence_url or "").strip() or None
    if evidence_url:
        validate_claim_photo(db, evidence_url, resident_id)
    initiative_title = None
    points = payload.points_requested
    if payload.initiative_id:
        init = db.scalar(select(Initiative).where(Initiative.id == payload.initiative_id))
        if init:
            initiative_title = init.title
            points = init.points_reward

    claim = ParticipationClaim(
        resident_id=resident_id,
        initiative_id=payload.initiative_id,
        activity_title=payload.activity_title,
        description=payload.description,
        evidence_url=evidence_url,
        activity_type=payload.activity_type,
        points_requested=points,
        status=ClaimStatus.PENDING,
        is_demo_data=is_seed_account(db.get(User, resident_id).email),
    )
    db.add(claim)
    db.commit()
    db.refresh(claim)

    resident = db.scalar(select(User).where(User.id == resident_id))

    return ClaimRead(
        id=claim.id,
        resident_id=claim.resident_id,
        resident_name=resident.full_name if resident else "Resident",
        initiative_id=claim.initiative_id,
        initiative_title=initiative_title,
        activity_title=claim.activity_title,
        description=claim.description,
        **claim_evidence_fields(claim),
        activity_type=claim.activity_type,
        points_requested=claim.points_requested,
        status=claim.status,
        created_at=claim.created_at,
    )


def get_claims(
    db: Session,
    resident_id: Optional[int] = None,
    status: Optional[ClaimStatus] = None,
    search: str | None = None,
    paging: tuple[int, int] | None = None,
    limit: int | None = None,
    completed_only: bool = False,
    sort: str = "newest",
) -> List[ClaimRead] | PageResponse[ClaimRead]:
    stmt = (
        select(ParticipationClaim)
        .options(
            joinedload(ParticipationClaim.resident),
            joinedload(ParticipationClaim.initiative),
            joinedload(ParticipationClaim.reviewer),
        )
    )
    if sort == "oldest":
        stmt = stmt.order_by(ParticipationClaim.created_at.asc(), ParticipationClaim.id.asc())
    elif sort == "recently_reviewed":
        stmt = stmt.order_by(func.coalesce(ParticipationClaim.reviewed_at, ParticipationClaim.created_at).desc(), ParticipationClaim.id.desc())
    else:
        stmt = stmt.order_by(ParticipationClaim.created_at.desc(), ParticipationClaim.id.desc())

    filters = []
    if resident_id is not None:
        filters.append(ParticipationClaim.resident_id == resident_id)
    if status is not None:
        filters.append(ParticipationClaim.status == status)
    if completed_only:
        filters.append(ParticipationClaim.status.in_([ClaimStatus.APPROVED, ClaimStatus.REJECTED]))
    if search and (term := search.strip()):
        filters.append(or_(
            ParticipationClaim.resident.has(User.full_name.icontains(term, autoescape=True)),
            ParticipationClaim.activity_title.icontains(term, autoescape=True),
            ParticipationClaim.description.icontains(term, autoescape=True),
            cast(ParticipationClaim.activity_type, String).icontains(term, autoescape=True),
        ))

    if filters:
        stmt = stmt.where(and_(*filters))

    stmt, info = paginate(db, stmt, paging)
    results = db.scalars(stmt.limit(limit) if limit is not None else stmt).all()
    items = []
    for c in results:
        items.append(
            ClaimRead(
                id=c.id,
                resident_id=c.resident_id,
                resident_name=c.resident.full_name if c.resident else "Resident",
                initiative_id=c.initiative_id,
                initiative_title=c.initiative.title if c.initiative else None,
                activity_title=c.activity_title,
                description=c.description,
                **claim_evidence_fields(c),
                activity_type=c.activity_type,
                points_requested=c.points_requested,
                status=c.status,
                reviewed_by_name=c.reviewer.full_name if c.reviewer else None,
                review_notes=c.review_notes,
                reviewed_at=c.reviewed_at,
                created_at=c.created_at,
            )
        )
    if not info:
        return items
    counts = None
    if resident_id is None:
        counts = {
            state.value: count for state, count in db.execute(
                select(ParticipationClaim.status, func.count()).group_by(ParticipationClaim.status)
            )
        }
    return PageResponse(items=items, total=info.total, pagination=info, counts=counts)


def _has_task_award(db: Session, resident_id: int, task_key: str) -> bool:
    return db.scalar(
        select(PointsLedger.id)
        .where(
            PointsLedger.resident_id == resident_id,
            PointsLedger.task_key == task_key,
        )
        .limit(1)
    ) is not None


# Evaluates resident participation submission, updates approval state, and credits points ledger atomically.
def review_claim(
    db: Session,
    claim_id: int,
    reviewer_id: int,
    payload: ClaimReviewPayload,
) -> ClaimRead:
    claim = db.scalar(
        select(ParticipationClaim)
        .options(
            joinedload(ParticipationClaim.resident),
            joinedload(ParticipationClaim.initiative),
        )
        .where(ParticipationClaim.id == claim_id)
        .with_for_update(of=ParticipationClaim)
    )
    if not claim:
        raise ValueError(f"Claim with id {claim_id} not found.")

    if claim.status != ClaimStatus.PENDING:
        raise ValueError(f"Claim has already been reviewed ({claim.status.value}).")

    if claim.activity_type == ClaimActivityType.SEGREGATION and payload.points_awarded is not None:
        raise ValueError("Segregation claims have a fixed 25-point award; custom points are not allowed.")

    if payload.status == ClaimStatus.APPROVED:
        if claim.evidence_url:
            validate_claim_photo(db, claim.evidence_url, claim.resident_id, demo=is_demo_claim_photo(claim))
        _lock_row(db, User, claim.resident_id)

    reviewer = db.scalar(select(User).where(User.id == reviewer_id))
    now = datetime.now(timezone.utc)

    claim.status = payload.status
    claim.reviewed_by_id = reviewer_id
    claim.review_notes = payload.review_notes
    claim.reviewed_at = now

    if payload.status == ClaimStatus.APPROVED:
        is_segregation = claim.activity_type == ClaimActivityType.SEGREGATION
        if is_segregation:
            award_points = 25
        elif payload.points_awarded is not None:
            award_points = payload.points_awarded
        else:
            award_points = claim.points_requested
        ledger_entry = PointsLedger(
            resident_id=claim.resident_id,
            points=award_points,
            transaction_type=TransactionType.CLAIM_AWARD,
            claim_id=claim.id,
            description=f"Verified participation: {claim.activity_title}",
            task_key="proper_segregation" if is_segregation else None,
            task_source_id=str(claim.id) if is_segregation else None,
            created_at=now,
        )
        db.add(ledger_entry)
        if is_segregation:
            db.flush()
            segregation_awards = db.scalar(
                select(func.count(PointsLedger.id)).where(
                    PointsLedger.resident_id == claim.resident_id,
                    PointsLedger.task_key == "proper_segregation",
                )
            ) or 0
            if segregation_awards >= 10 and not _has_task_award(
                db,
                claim.resident_id,
                "waste_warrior",
            ):
                db.add(
                    PointsLedger(
                        resident_id=claim.resident_id,
                        points=100,
                        transaction_type=TransactionType.CIVIC_BONUS,
                        description="Waste Warrior milestone: 10 verified segregation claims",
                        task_key="waste_warrior",
                        task_source_id=str(claim.resident_id),
                        created_at=now,
                    )
                )

    db.commit()
    db.refresh(claim)

    return ClaimRead(
        id=claim.id,
        resident_id=claim.resident_id,
        resident_name=claim.resident.full_name if claim.resident else "Resident",
        initiative_id=claim.initiative_id,
        initiative_title=claim.initiative.title if claim.initiative else None,
        activity_title=claim.activity_title,
        description=claim.description,
        **claim_evidence_fields(claim),
        activity_type=claim.activity_type,
        points_requested=claim.points_requested,
        status=claim.status,
        reviewed_by_name=reviewer.full_name if reviewer else "Staff Reviewer",
        review_notes=claim.review_notes,
        reviewed_at=claim.reviewed_at,
        created_at=claim.created_at,
    )


def award_verified_report(db: Session, report: Report) -> None:
    if report.disposition is not None or not report.civic_task_eligible or report.status != ReportStatus.RESOLVED:
        return

    _lock_row(db, User, report.resident_id)
    now = datetime.now(timezone.utc)

    if not _has_task_award(db, report.resident_id, "first_report"):
        db.add(
            PointsLedger(
                resident_id=report.resident_id,
                points=50,
                transaction_type=TransactionType.CIVIC_BONUS,
                description="Verified first community report",
                task_key="first_report",
                task_source_id=str(report.id),
                created_at=now,
            )
        )

    has_complete_evidence = (
        bool(report.photo_url and report.photo_url.strip())
        and report.latitude is not None
        and report.longitude is not None
        and bool(report.location_text and report.location_text.strip())
    )
    if (
        has_complete_evidence
        and not _has_task_award(
            db,
            report.resident_id,
            "reporting_violations_with_evidence",
        )
    ):
        db.add(
            PointsLedger(
                resident_id=report.resident_id,
                points=100,
                transaction_type=TransactionType.CIVIC_BONUS,
                description="Verified report with geotagged photo evidence",
                task_key="reporting_violations_with_evidence",
                task_source_id=str(report.id),
                created_at=now,
            )
        )


def get_resident_points_summary(db: Session, resident_id: int) -> ResidentPointsSummary:
    total = _points_balance(db, resident_id)

    verified_count = db.scalar(
        select(func.count(ParticipationClaim.id)).where(
            and_(
                ParticipationClaim.resident_id == resident_id,
                ParticipationClaim.status == ClaimStatus.APPROVED,
            )
        )
    ) or 0

    if total >= 200:
        tier = "Gold Barangay Champion"
    elif total >= 50:
        tier = "Silver Eco-Warrior"
    else:
        tier = "Bronze Eco-Citizen"

    ledger_records = db.scalars(
        select(PointsLedger)
        .where(PointsLedger.resident_id == resident_id)
        .order_by(desc(PointsLedger.created_at), PointsLedger.id.desc())
        .limit(20)
    ).all()
    ledger_history = [PointsLedgerRead.model_validate(rec) for rec in ledger_records]

    claims = get_claims(db, resident_id=resident_id, limit=10)
    pending_claims_count = db.scalar(select(func.count()).select_from(ParticipationClaim).where(
        ParticipationClaim.resident_id == resident_id, ParticipationClaim.status == ClaimStatus.PENDING,
    )) or 0

    return ResidentPointsSummary(
        total_points=int(total),
        tier=tier,
        verified_activities_count=int(verified_count),
        ledger_history=ledger_history,
        recent_claims=claims,
        pending_claims_count=pending_claims_count,
    )


def list_awards(db: Session, paging: tuple[int, int], search: str | None) -> PageResponse[AwardRead]:
    stmt = (
        select(PointsLedger)
        .join(PointsLedger.resident)
        .options(joinedload(PointsLedger.resident))
        .where(PointsLedger.transaction_type.in_(AWARD_TYPES), PointsLedger.points > 0)
        .order_by(PointsLedger.id.desc())
    )
    if search and (term := search.strip()):
        stmt = stmt.where(or_(
            User.full_name.icontains(term, autoescape=True),
            PointsLedger.description.icontains(term, autoescape=True),
            cast(PointsLedger.id, String) == term,
        ))
    stmt, info = paginate(db, stmt, paging)
    return PageResponse(
        items=[_award_read(award) for award in db.scalars(stmt)],
        total=info.total,
        pagination=info,
    )


def _get_award(db: Session, award_id: int) -> PointsLedger:
    award = db.get(PointsLedger, award_id)
    if not award or award.transaction_type not in AWARD_TYPES or award.points <= 0:
        raise ValueError("Eligible points award not found.")
    return award


def _award_read(award: PointsLedger) -> AwardRead:
    return AwardRead(
        **PointsLedgerRead.model_validate(award).model_dump(),
        resident_id=award.resident_id,
        resident_name=award.resident.full_name,
    )


def _award_limit(award: PointsLedger) -> int:
    claim = award.claim
    if award.transaction_type != TransactionType.CLAIM_AWARD or claim is None:
        return min(award.points, 500)
    if claim.activity_type == ClaimActivityType.SEGREGATION:
        return 25
    return min(claim.initiative.points_reward if claim.initiative else claim.points_requested, 500)


def _correction_rows(db: Session, award_id: int) -> list[PointsLedger]:
    return list(db.scalars(
        select(PointsLedger).where(PointsLedger.original_award_id == award_id).order_by(PointsLedger.id)
    ))


def _correction_read(entry: PointsLedger) -> AwardCorrectionRead:
    return AwardCorrectionRead(
        **PointsLedgerRead.model_validate(entry).model_dump(),
        effective_award_before=entry.effective_award_before,
        corrected_entitlement=entry.effective_award_before + entry.points,
        correction_reason=entry.correction_reason,
        correction_actor_id=entry.correction_actor_id,
        correction_actor_name=entry.correction_actor_name,
    )


def get_award_detail(db: Session, award_id: int) -> AwardDetail:
    award = _get_award(db, award_id)
    corrections = _correction_rows(db, award.id)
    effective = award.points + sum(row.points for row in corrections)
    return AwardDetail(
        **_award_read(award).model_dump(),
        effective_award=effective,
        available_balance=_points_balance(db, award.resident_id),
        max_entitlement=min(500, max(effective, _award_limit(award))),
        corrections=[_correction_read(row) for row in corrections],
    )


class CorrectionConflict(ValueError):
    pass


def correct_award(
    db: Session, award_id: int, actor: User, payload: AwardCorrectionPayload,
) -> tuple[AwardCorrectionRead, bool]:
    award = _get_award(db, award_id)
    _lock_row(db, User, award.resident_id)
    corrections = _correction_rows(db, award.id)
    revoke = payload.action == "revoke"
    target = 0 if revoke else payload.corrected_entitlement
    kind = TransactionType.POINTS_REVOCATION if revoke else TransactionType.POINTS_ADJUSTMENT
    for row in corrections:
        if row.correction_request_id == payload.request_id:
            result = _correction_read(row)
            if (result.corrected_entitlement, result.transaction_type, result.correction_reason,
                    result.correction_actor_id) != (target, kind, payload.reason, actor.id):
                raise CorrectionConflict("This correction request ID has already been used.")
            db.rollback()
            return result, False

    latest_id = corrections[-1].id if corrections else None
    if payload.expected_correction_id != latest_id:
        raise CorrectionConflict("This award changed. Reopen its details before submitting another correction.")
    effective = award.points + sum(row.points for row in corrections)
    if effective == 0:
        raise CorrectionConflict("This award has already been fully revoked.")
    if not revoke and target > effective and target > _award_limit(award):
        raise ValueError("The corrected entitlement exceeds the authorized award limit.")
    delta = target - effective
    if delta == 0:
        raise ValueError("Enter an entitlement different from the current effective award.")
    resulting_balance = _points_balance(db, award.resident_id) + delta
    if resulting_balance < 0:
        raise ValueError("Insufficient available SAB-Points for this correction. Further review is required.")

    explanation = (
        "A previous SAB-Points award was revoked following an administrative review." if revoke
        else "A previous SAB-Points award was adjusted following an administrative review."
    )
    entry = PointsLedger(
        resident_id=award.resident_id,
        points=delta,
        transaction_type=kind,
        claim_id=award.claim_id,
        original_award_id=award.id,
        correction_request_id=payload.request_id,
        effective_award_before=effective,
        correction_reason=payload.reason,
        correction_actor_id=actor.id,
        correction_actor_name=actor.full_name,
        description=explanation,
    )
    db.add(entry)
    db.flush()
    db.add(SecurityAuditLog(
        actor_id=actor.id,
        event_type=kind.value,
        details=f"Ledger correction #{entry.id} for award #{award.id}, resident #{award.resident_id}: {delta:+d} points.",
    ))
    create_notifications_for_users(
        db, [award.resident_id], module="points", sub_key="history", event_type=kind.value,
        entity_type="points_ledger", entity_id=entry.id, dedup_key=f"ledger:{entry.id}",
        title=f"SAB-Points {'revoked' if revoke else 'adjusted'} ({delta:+d} points)",
        message=f"{explanation} Your available balance is {resulting_balance} points.",
        commit=False,
    )
    result = _correction_read(entry)
    db.commit()
    return result, True


# ---------------------------------------------------------------------------
# Rewards Catalog & Redemption Services
# ---------------------------------------------------------------------------

def get_reward_items(db: Session, active_only: bool = True) -> List[RewardItemRead]:
    ensure_default_rewards(db)
    stmt = select(RewardItem).order_by(RewardItem.points_required)
    if active_only:
        stmt = stmt.where(RewardItem.is_active.is_(True), RewardItem.archived_at.is_(None))
    results = db.scalars(stmt).all()
    return [RewardItemRead.model_validate(r) for r in results]


class RewardConflict(ValueError):
    pass


def manage_reward(
    db: Session, reward_id: int, actor_id: int, action: str, payload: RewardUpdate | None = None,
) -> RewardItemRead:
    reward = _lock_row(db, RewardItem, reward_id)
    if reward is None:
        raise ValueError("Reward not found.")
    if action == "restore":
        if reward.archived_at is None:
            raise RewardConflict("This reward is already restored.")
        reward.archived_at = None
    elif reward.archived_at is not None:
        raise RewardConflict("Restore this reward before changing it.")
    elif action == "archive":
        reward.archived_at = datetime.now(timezone.utc)
    else:
        if payload.stock_quantity is not None and payload.expected_stock_quantity != reward.stock_quantity:
            raise RewardConflict("Stock changed while you were editing. Reopen the reward and try again.")
        for field, value in payload.model_dump(exclude={"expected_stock_quantity"}, exclude_none=True).items():
            setattr(reward, field, value)

    db.add(SecurityAuditLog(
        actor_id=actor_id, event_type=f"REWARD_{action.upper()}",
        details=f"Reward #{reward.id} ({reward.name}), {reward.points_required} points, {reward.stock_quantity} in stock.",
    ))
    result = RewardItemRead.model_validate(reward)
    db.commit()
    return result


def _lock_redemption_reward(
    db: Session, resident_id: int, reward_id: int, expected_points_required: int | None,
) -> tuple[User, RewardItem]:
    resident = _lock_row(db, User, resident_id)
    if not resident or not resident.is_active or resident.is_archived or resident.role != UserRole.RESIDENT:
        raise ValueError("Resident is not available for redemption.")
    reward = _lock_row(db, RewardItem, reward_id)
    if not reward or not reward.is_active or reward.archived_at is not None or not reward.is_available:
        raise ValueError("This reward is unavailable for redemption.")
    if reward.stock_quantity <= 0:
        raise ValueError("This reward is out of stock and is not available for redemption.")
    if reward.points_required <= 0:
        raise ValueError("This reward is unavailable for redemption.")
    if expected_points_required is not None and reward.points_required != expected_points_required:
        raise ValueError("This reward’s points cost changed. Check the catalog and confirm the new cost.")
    balance = _points_balance(db, resident_id)
    if balance < reward.points_required:
        raise ValueError(
            f"Insufficient SAB-Points balance. You need {reward.points_required} points but have {balance} points."
        )
    return resident, reward


def redeem_reward(
    db: Session, resident_id: int, reward_id: int, expected_points_required: int | None = None,
) -> RedemptionRequestRead:
    alphabet = string.ascii_uppercase + string.digits
    for attempt in range(5):
        resident, reward = _lock_redemption_reward(db, resident_id, reward_id, expected_points_required)
        claim_code = "".join(secrets.choice(alphabet) for _ in range(8))
        existing_code = db.scalar(
            select(RedemptionRequest.id).where(
                RedemptionRequest.claim_code == claim_code
            )
        )
        if existing_code is not None:
            continue

        now = datetime.now(timezone.utc)
        redemption = RedemptionRequest(
            resident_id=resident_id,
            reward_id=reward.id,
            points_spent=reward.points_required,
            reward_name_snapshot=reward.name,
            claim_code=claim_code,
            status=RedemptionStatus.PENDING,
            is_demo_data=True,
            created_at=now,
        )
        db.add(redemption)
        db.add(
            PointsLedger(
                resident_id=resident_id,
                points=-reward.points_required,
                transaction_type=TransactionType.REWARD_REDEMPTION,
                description=f"Redeemed: {reward.name} (Voucher: {claim_code})",
                created_at=now,
            )
        )
        reward.stock_quantity -= 1

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if _is_claim_code_conflict(exc) and attempt < 4:
                continue
            raise

        db.refresh(redemption)
        return _redemption_read(redemption, resident)

    raise ValueError("Unable to create a unique redemption voucher code.")


def _is_claim_code_conflict(exc: IntegrityError) -> bool:
    constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
    if constraint_name == "ix_redemption_requests_claim_code":
        return True
    message = str(exc.orig).lower()
    return "claim_code" in message and (
        "unique" in message or "duplicate" in message
    )


def _redemption_read(
    redemption: RedemptionRequest, resident: User
) -> RedemptionRequestRead:
    return RedemptionRequestRead(
        id=redemption.id,
        resident_id=redemption.resident_id,
        resident_name=resident.full_name,
        reward_id=redemption.reward_id,
        reward_name=redemption.reward_name_snapshot or f"Reward #{redemption.reward_id} (original name unavailable)",
        points_spent=redemption.points_spent,
        claim_code=redemption.claim_code,
        status=redemption.status,
        review_notes=redemption.review_notes,
        fulfilled_at=redemption.fulfilled_at,
        created_at=redemption.created_at,
    )


def review_redemption(
    db: Session,
    redemption_id: int,
    reviewer_id: int,
    payload: RedemptionReviewPayload,
) -> RedemptionRequestRead:
    redemption = _lock_row(db, RedemptionRequest, redemption_id)
    if not redemption:
        raise ValueError(f"Redemption request {redemption_id} was not found.")

    resident = _lock_row(db, User, redemption.resident_id)
    reward = _lock_row(db, RewardItem, redemption.reward_id)
    if not resident or not reward:
        raise ValueError(f"Redemption request {redemption_id} is unavailable.")

    allowed_transitions = {
        (RedemptionStatus.PENDING, RedemptionStatus.APPROVED),
        (RedemptionStatus.PENDING, RedemptionStatus.CANCELLED),
        (RedemptionStatus.APPROVED, RedemptionStatus.FULFILLED),
    }
    transition = (redemption.status, payload.status)
    if transition not in allowed_transitions:
        raise ValueError(
            f"Cannot transition redemption from {redemption.status.value} to {payload.status.value}."
        )

    now = datetime.now(timezone.utc)
    redemption.status = payload.status
    redemption.reviewed_by_id = reviewer_id
    redemption.review_notes = payload.review_notes
    if payload.status == RedemptionStatus.FULFILLED:
        redemption.fulfilled_at = now
    elif payload.status == RedemptionStatus.CANCELLED:
        db.add(
            PointsLedger(
                resident_id=redemption.resident_id,
                points=redemption.points_spent,
                transaction_type=TransactionType.REWARD_REFUND,
                description=(
                    f"Refunded cancelled redemption: {redemption.reward_name_snapshot or f'Reward #{reward.id}'} "
                    f"(Voucher: {redemption.claim_code})"
                ),
                created_at=now,
            )
        )
        reward.stock_quantity += 1

    db.commit()
    db.refresh(redemption)
    return _redemption_read(redemption, resident)


def get_my_redemptions(
    db: Session, resident_id: int, paging: tuple[int, int] | None = None,
) -> List[RedemptionRequestRead] | PageResponse[RedemptionRequestRead]:
    return _list_redemptions(db, paging, RedemptionRequest.resident_id == resident_id)


def get_reward_redemptions(
    db: Session, reward_id: int, paging: tuple[int, int], status: RedemptionStatus | None,
) -> PageResponse[RedemptionRequestRead]:
    filters = [RedemptionRequest.reward_id == reward_id]
    if status is not None:
        filters.append(RedemptionRequest.status == status)
    return _list_redemptions(db, paging, *filters)


def _list_redemptions(db: Session, paging: tuple[int, int] | None, *filters):
    stmt = (
        select(RedemptionRequest)
        .options(
            joinedload(RedemptionRequest.resident),
        )
        .where(*filters)
        .order_by(desc(RedemptionRequest.created_at), RedemptionRequest.id.desc())
    )
    stmt, info = paginate(db, stmt, paging)
    results = db.scalars(stmt).all()
    items = [_redemption_read(row, row.resident) for row in results]
    return PageResponse(items=items, total=info.total, pagination=info) if info else items


# ---------------------------------------------------------------------------
# Civic Tasks & Leaderboard Services
# ---------------------------------------------------------------------------

def get_leaderboard(db: Session, current_user_id: int, limit: int = 20) -> List[LeaderboardEntry]:
    residents = db.execute(
        select(User.id, User.display_name)
        .where(User.role == UserRole.RESIDENT, User.is_active == True)
    ).all()

    # Aggregate ledger balances per resident
    points_map = dict(
        db.execute(
            select(
                PointsLedger.resident_id,
                func.coalesce(func.sum(PointsLedger.points), 0),
            ).group_by(PointsLedger.resident_id)
        ).all()
    )

    # Aggregate verified claims
    claims_map = dict(
        db.execute(
            select(
                ParticipationClaim.resident_id,
                func.count(ParticipationClaim.id),
            )
            .where(ParticipationClaim.status == ClaimStatus.APPROVED)
            .group_by(ParticipationClaim.resident_id)
        ).all()
    )

    entries = []
    for resident_id, display_name in residents:
        pts = int(points_map.get(resident_id, 0))
        verified_count = int(claims_map.get(resident_id, 0))

        if pts >= 200:
            tier = "Gold Barangay Champion"
        elif pts >= 50:
            tier = "Silver Eco-Warrior"
        else:
            tier = "Bronze Eco-Citizen"

        entries.append({
            "resident_id": resident_id,
            "display_name": display_name,
            "total_points": pts,
            "tier": tier,
            "verified_activities_count": verified_count,
        })

    entries.sort(
        key=lambda x: (
            -x["total_points"],
            -x["verified_activities_count"],
            x["resident_id"],
        )
    )

    return [
        LeaderboardEntry(
            rank=rank,
            display_name=entry["display_name"] or f"Civic Resident #{rank}",
            total_points=entry["total_points"],
            tier=entry["tier"],
            verified_activities_count=entry["verified_activities_count"],
            is_current_user=entry["resident_id"] == current_user_id,
        )
        for rank, entry in enumerate(entries, start=1)
        if rank <= limit or entry["resident_id"] == current_user_id
    ]


def get_civic_tasks(db: Session, resident_id: int) -> List[CivicTaskItem]:
    task_awards = dict(
        db.execute(
            select(PointsLedger.task_key, func.count(PointsLedger.id))
            .where(
                PointsLedger.resident_id == resident_id,
                PointsLedger.task_key.in_(
                    (
                        "first_report",
                        "proper_segregation",
                        "waste_warrior",
                        "reporting_violations_with_evidence",
                    )
                ),
            )
            .group_by(PointsLedger.task_key)
        ).all()
    )
    first_report_awarded = int(task_awards.get("first_report", 0))
    segregation_awards = int(task_awards.get("proper_segregation", 0))
    waste_warrior_awarded = int(task_awards.get("waste_warrior", 0))
    evidence_awarded = int(task_awards.get("reporting_violations_with_evidence", 0))

    tasks = [
        CivicTaskItem(
            id="first_report",
            title="First Report",
            description="Submit your first community waste or illegal dumping report to the Barangay.",
            points_reward=50,
            category="REPORTING",
            status="COMPLETED" if first_report_awarded else "AVAILABLE",
            progress_current=min(1, first_report_awarded),
            progress_target=1,
            is_repeatable=False,
            action_type="SUBMIT_REPORT",
            image_url="/images/tasks/first_report.jpg",
        ),
        CivicTaskItem(
            id="proper_segregation",
            title="Proper Segregation",
            description="Biodegradable and non-biodegradable waste separated correctly according to RA 9003.",
            points_reward=25,
            category="SEGREGATION",
            status="COMPLETED" if segregation_awards else "AVAILABLE",
            progress_current=min(1, segregation_awards),
            progress_target=1,
            is_repeatable=True,
            action_type="CLAIM_SEGREGATION",
            image_url="/images/tasks/proper_segregation.jpg",
        ),
        CivicTaskItem(
            id="no_violation_record",
            title="No Violation Record",
            description="Zero recorded environmental violation citations or active non-compliance notices.",
            points_reward=25,
            category="COMPLIANCE",
            status="UNAVAILABLE",
            progress_current=0,
            progress_target=1,
            is_repeatable=False,
            action_type="AUTO_AWARD",
            image_url="/images/tasks/no_violation_record.jpg",
        ),
        CivicTaskItem(
            id="waste_warrior",
            title="Waste Warrior",
            description="Submit 10 newly verified waste segregation claims.",
            points_reward=100,
            category="MILESTONE",
            status=(
                "COMPLETED"
                if segregation_awards >= 10
                else "IN_PROGRESS"
                if segregation_awards
                else "AVAILABLE"
            ),
            progress_current=min(10, segregation_awards),
            progress_target=10,
            is_repeatable=False,
            action_type="MILESTONE",
            image_url="/images/tasks/waste_warrior.jpg",
        ),
        CivicTaskItem(
            id="reporting_violations_with_evidence",
            title="Reporting Violations with Evidence",
            description="Submit valid reports with geotagged photo proof and detailed location description.",
            points_reward=100,
            category="REPORTING",
            status="COMPLETED" if evidence_awarded else "AVAILABLE",
            progress_current=min(1, evidence_awarded),
            progress_target=1,
            is_repeatable=False,
            action_type="SUBMIT_REPORT",
            image_url="/images/tasks/reporting_violations_with_evidence.jpg",
        ),
        CivicTaskItem(
            id="community_cleanup_volunteer",
            title="Community Clean-Up Volunteer",
            description="Participate in an organized barangay riverbank, drainage, or street cleanup drive.",
            points_reward=50,
            category="COMMUNITY_CLEANUP",
            status="AVAILABLE",
            progress_current=0,
            progress_target=1,
            is_repeatable=True,
            action_type="SUBMIT_REPORT",
            image_url="/images/tasks/community_cleanup.jpg",
        ),
        CivicTaskItem(
            id="tree_planting_greening",
            title="Urban Greening & Tree Planting",
            description="Participate in planting native saplings and urban buffer strips with Barangay Sabang.",
            points_reward=60,
            category="COMMUNITY_CLEANUP",
            status="AVAILABLE",
            progress_current=0,
            progress_target=1,
            is_repeatable=True,
            action_type="SUBMIT_REPORT",
            image_url="/images/tasks/tree_planting.jpg",
        ),
        CivicTaskItem(
            id="compost_champion",
            title="Home Composting Master",
            description="Turn kitchen leftovers and fruit rinds into organic compost with zero-odor methods.",
            points_reward=40,
            category="SEGREGATION",
            status="AVAILABLE",
            progress_current=0,
            progress_target=1,
            is_repeatable=True,
            action_type="CLAIM_SEGREGATION",
            image_url="/images/tasks/home_composting.jpg",
        ),
        CivicTaskItem(
            id="eco_brick_turnover",
            title="Eco-Brick Turnover Drive",
            description="Turn in tightly packed plastic eco-bricks to the Barangay MRF for community park projects.",
            points_reward=45,
            category="SEGREGATION",
            status="AVAILABLE",
            progress_current=0,
            progress_target=1,
            is_repeatable=True,
            action_type="CLAIM_SEGREGATION",
            image_url="/images/tasks/eco_brick.jpg",
        ),
        CivicTaskItem(
            id="ewaste_surrender",
            title="Household E-Waste Surrender",
            description="Safely drop off busted fluorescent bulbs, batteries, or electronics at the MRF chamber.",
            points_reward=50,
            category="COMPLIANCE",
            status="AVAILABLE",
            progress_current=0,
            progress_target=1,
            is_repeatable=True,
            action_type="SUBMIT_REPORT",
            image_url="/images/tasks/ewaste_surrender.jpg",
        ),
    ]

    return tasks
