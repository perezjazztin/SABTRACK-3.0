from typing import List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.pagination import PageResponse, paginate, pagination_params
from app.core.deps import get_current_user, require_permission, require_role, verify_csrf
from app.core.security import Permission, UserRole, has_permission
from app.core.websocket import ws_manager
from app.modules.gamification.demo_evidence import is_demo_claim_photo
from app.modules.gamification.evidence import read_claim_photo
from app.modules.gamification.models import ParticipationClaim, PointsLedger, RedemptionStatus, TransactionType
from app.modules.identity.models import User
from app.modules.notifications.user_notifications import (
    create_notifications_for_users,
    get_active_user_ids_by_roles,
    resolve_entity_notifications,
)
from app.modules.gamification.schemas import (
    InitiativeCreate,
    InitiativeRead,
    ClaimCreate,
    ClaimRead,
    ClaimReviewPayload,
    ResidentPointsSummary,
    PointsLedgerRead,
    ClaimStatus,
    RewardItemRead,
    RedemptionCreate,
    RedemptionReviewPayload,
    RedemptionRequestRead,
    CivicTaskItem,
    LeaderboardEntry,
    ArticleReadingOpenRequest,
    ArticleReadingSessionRead,
    ArticleReadingStatus,
    ArticleReadingCompleteRequest,
    ArticleReadingCompletion,
    AwarenessHeartbeatRequest,
    AwarenessHeartbeatResponse,
    AwarenessStatusResponse,
    AwardRead,
    AwardDetail,
    AwardCorrectionPayload,
    AwardCorrectionRead,
    RewardUpdate,
)
from app.modules.gamification.service import (
    create_initiative,
    get_initiatives,
    submit_claim,
    get_claims,
    review_claim,
    get_resident_points_summary,
    get_reward_items,
    redeem_reward,
    review_redemption,
    get_my_redemptions,
    get_leaderboard,
    get_civic_tasks,
    open_article_reading_session,
    get_article_reading_status,
    complete_article_reading,
    record_awareness_heartbeat,
    get_awareness_status,
    list_awards,
    get_award_detail,
    correct_award,
    CorrectionConflict,
    RewardConflict,
    manage_reward,
    get_reward_redemptions,
)

router = APIRouter()
require_admin = require_role(UserRole.BARANGAY_ADMIN)


@router.get("/awards", response_model=PageResponse[AwardRead])
def list_awards_endpoint(
    search: str | None = Query(None, max_length=200),
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    return list_awards(db, paging or (1, 10), search)


@router.get("/awards/{award_id}", response_model=AwardDetail)
def award_detail_endpoint(
    award_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_admin),
):
    try:
        return get_award_detail(db, award_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/awards/{award_id}/corrections", response_model=AwardCorrectionRead,
             dependencies=[Depends(verify_csrf)])
def correct_award_endpoint(
    award_id: int, payload: AwardCorrectionPayload,
    db: Session = Depends(get_db), current_user: User = Depends(require_admin),
):
    try:
        result, created = correct_award(db, award_id, current_user, payload)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=409 if isinstance(exc, CorrectionConflict) else 400, detail=str(exc)) from exc
    if created:
        # The ledger and notification were committed together.
        resident_id = db.scalar(select(PointsLedger.resident_id).where(PointsLedger.id == result.id))
        ws_manager.send_to_users_sync(
            [resident_id], {"type": "NOTIFICATION_CREATED", "entity": "notifications", "module": "points"}
        )
    return result


@router.get("/admin/rewards", response_model=List[RewardItemRead])
def list_managed_rewards_endpoint(db: Session = Depends(get_db), current_user: User = Depends(require_admin)):
    return get_reward_items(db, active_only=False)


@router.patch("/admin/rewards/{reward_id}", response_model=RewardItemRead, dependencies=[Depends(verify_csrf)])
def update_reward_endpoint(
    reward_id: int, payload: RewardUpdate, db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    return _manage_reward(db, reward_id, current_user.id, "update", payload)


@router.post("/admin/rewards/{reward_id}/{action}", response_model=RewardItemRead,
             dependencies=[Depends(verify_csrf)])
def transition_reward_endpoint(
    reward_id: int, action: Literal["archive", "restore"], db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    return _manage_reward(db, reward_id, current_user.id, action)


def _manage_reward(db: Session, reward_id: int, actor_id: int, action: str, payload: RewardUpdate | None = None):
    try:
        return manage_reward(db, reward_id, actor_id, action, payload)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=409 if isinstance(exc, RewardConflict) else 404, detail=str(exc)) from exc


@router.get("/admin/rewards/{reward_id}/redemptions", response_model=PageResponse[RedemptionRequestRead])
def list_reward_redemptions_endpoint(
    reward_id: int, status_filter: RedemptionStatus | None = Query(None, alias="status"),
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db), current_user: User = Depends(require_admin),
):
    return get_reward_redemptions(db, reward_id, paging or (1, 10), status_filter)


@router.post(
    "/article-reading/open",
    response_model=ArticleReadingSessionRead,
    summary="Open a server-tracked Awareness Hub article reading session",
    dependencies=[Depends(verify_csrf)],
)
def open_article_reading_endpoint(
    payload: ArticleReadingOpenRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    try:
        return open_article_reading_session(db, current_user.id, payload.article_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get(
    "/article-reading/status",
    response_model=ArticleReadingStatus,
    summary="Get resident Awareness Hub article reading progress",
)
def article_reading_status_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    return get_article_reading_status(db, current_user.id)


@router.post(
    "/article-reading/complete",
    response_model=ArticleReadingCompletion,
    summary="Complete a server-tracked Awareness Hub article reading session",
    dependencies=[Depends(verify_csrf)],
)
def complete_article_reading_endpoint(
    payload: ArticleReadingCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    try:
        result = complete_article_reading(db, current_user.id, payload.session_id)
        if result.points_awarded > 0:
            latest_entry = db.scalar(
                select(PointsLedger)
                .where(
                    PointsLedger.resident_id == current_user.id,
                    PointsLedger.transaction_type == TransactionType.ARTICLE_READ_AWARD,
                )
                .order_by(desc(PointsLedger.id))
            )
            if latest_entry:
                create_notifications_for_users(
                    db,
                    [current_user.id],
                    module="points",
                    sub_key="history",
                    event_type="POINTS_AWARDED",
                    entity_type="points_ledger",
                    entity_id=latest_entry.id,
                    dedup_key=f"ledger:{latest_entry.id}",
                    title=f"+{latest_entry.points} SAB-Points Awarded",
                    message=latest_entry.description,
                )
        return result
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.post(
    "/awareness/heartbeat",
    response_model=AwarenessHeartbeatResponse,
    summary="Record active 45-second awareness engagement point",
    dependencies=[Depends(verify_csrf)],
)
def awareness_heartbeat_endpoint(
    payload: AwarenessHeartbeatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    try:
        result = record_awareness_heartbeat(
            db, current_user.id, payload.resource_id, payload.session_id
        )
        if result.points_awarded > 0:
            latest_entry = db.scalar(
                select(PointsLedger)
                .where(
                    PointsLedger.resident_id == current_user.id,
                    PointsLedger.transaction_type == TransactionType.ARTICLE_READ_AWARD,
                )
                .order_by(desc(PointsLedger.id))
            )
            if latest_entry:
                create_notifications_for_users(
                    db,
                    [current_user.id],
                    module="points",
                    sub_key="history",
                    event_type="POINTS_AWARDED",
                    entity_type="points_ledger",
                    entity_id=latest_entry.id,
                    dedup_key=f"ledger:{latest_entry.id}",
                    title=f"+{latest_entry.points} SAB-Points Awarded",
                    message=latest_entry.description,
                )
        return result
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get(
    "/awareness/status",
    response_model=AwarenessStatusResponse,
    summary="Get resident Awareness Hub continuous engagement progress and points",
)
def awareness_status_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    return get_awareness_status(db, current_user.id)


@router.get(
    "/my-points",
    response_model=ResidentPointsSummary,
    summary="Get resident points balance, history and rank",
)
def get_my_points_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns the balance, tier, and recent activity preview."""
    return get_resident_points_summary(db, current_user.id)


@router.get("/my-ledger", response_model=PageResponse[PointsLedgerRead])
def list_my_ledger_endpoint(
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt, info = paginate(db, select(PointsLedger)
        .where(PointsLedger.resident_id == current_user.id)
        .order_by(PointsLedger.created_at.desc(), PointsLedger.id.desc()), paging or (1, 10))
    return PageResponse(
        items=[PointsLedgerRead.model_validate(entry) for entry in db.scalars(stmt)],
        total=info.total, pagination=info,
    )


@router.get(
    "/leaderboard",
    response_model=List[LeaderboardEntry],
    summary="Get community civic action leaderboard",
)
def get_leaderboard_endpoint(
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    """Returns community display names ranked by verified SAB-Points."""
    response.headers["Cache-Control"] = "private, no-store"
    return get_leaderboard(db, current_user.id)


@router.get(
    "/tasks",
    response_model=List[CivicTaskItem],
    summary="Get resident civic action tasks and missions",
)
def get_tasks_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns predefined civic tasks, requirements, point values, and completion progress."""
    return get_civic_tasks(db, current_user.id)


@router.get(
    "/rewards",
    response_model=List[RewardItemRead],
    summary="List in-app academic demonstration vouchers",
)
def get_rewards_endpoint(db: Session = Depends(get_db)):
    """Returns active vouchers recorded for academic demonstration only."""
    return get_reward_items(db, active_only=True)


@router.post(
    "/redeem",
    response_model=RedemptionRequestRead,
    status_code=status.HTTP_201_CREATED,
    summary="Record an in-app academic demonstration voucher",
    dependencies=[Depends(verify_csrf)],
)
def redeem_reward_endpoint(
    payload: RedemptionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RESIDENT)),
):
    """Record an in-app academic demonstration voucher using accumulated points."""
    try:
        redemption = redeem_reward(db, current_user.id, payload.reward_id, payload.expected_points_required)
        ws_manager.broadcast_sync({
            "type": "REWARD_REDEEMED",
            "entity": "rewards",
            "id": redemption.id,
            "resident_id": current_user.id,
            "reward_name": redemption.reward_name,
        })
        return redemption
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get(
    "/my-redemptions",
    response_model=List[RedemptionRequestRead] | PageResponse[RedemptionRequestRead],
    summary="List my academic demonstration vouchers",
)
def get_my_redemptions_endpoint(
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns only the current resident's in-app voucher history."""
    return get_my_redemptions(db, current_user.id, paging=paging)


@router.patch(
    "/redemptions/{redemption_id}/review",
    response_model=RedemptionRequestRead,
    summary="Review a reward redemption (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def review_redemption_endpoint(
    redemption_id: int,
    payload: RedemptionReviewPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.PARTICIPATION_REVIEW)),
):
    """Approve, cancel, or fulfill a resident's in-app academic demonstration voucher."""
    try:
        redemption = review_redemption(db, redemption_id, current_user.id, payload)
        create_notifications_for_users(
            db,
            [redemption.resident_id],
            module="points",
            sub_key="history",
            event_type=f"REDEMPTION_{redemption.status.value}",
            entity_type="redemption",
            entity_id=redemption.id,
            dedup_key=f"redemption_review:{redemption.id}:{redemption.status.value}",
            title=f"Reward Voucher {redemption.claim_code} {redemption.status.value.title()}",
            message=redemption.review_notes or f"Reward: {redemption.reward_name}",
            supersede_existing_unread=True,
        )
        ws_manager.broadcast_sync({
            "type": "REDEMPTION_REVIEWED",
            "entity": "redemptions",
            "id": redemption.id,
            "status": redemption.status.value,
            "resident_id": redemption.resident_id,
        })
        return redemption
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get(
    "/initiatives",
    response_model=List[InitiativeRead],
    summary="List active clean-up and recycling initiatives",
)
def list_initiatives_endpoint(db: Session = Depends(get_db)):
    """Retrieve all open community initiatives residents can participate in."""
    return get_initiatives(db, active_only=True)


@router.post(
    "/initiatives",
    response_model=InitiativeRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create civic initiative (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def create_initiative_endpoint(
    payload: InitiativeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.PARTICIPATION_REVIEW)),
):
    """Publish a new civic initiative with SAB-Points reward value."""
    initiative = create_initiative(db, payload)
    resident_ids = get_active_user_ids_by_roles(db, [UserRole.RESIDENT])
    create_notifications_for_users(
        db,
        resident_ids,
        module="points",
        sub_key="tasks",
        event_type="INITIATIVE_CREATED",
        entity_type="initiative",
        entity_id=initiative.id,
        dedup_key=f"initiative:{initiative.id}",
        title=f"New Clean-Up Campaign: {initiative.title}",
        message=f"+{initiative.points_reward} SAB-Points · {initiative.event_date}",
    )
    staff_admin_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN],
        exclude_user_id=current_user.id,
    )
    create_notifications_for_users(
        db,
        staff_admin_ids,
        module="participation",
        sub_key="initiatives",
        event_type="INITIATIVE_CREATED",
        entity_type="initiative",
        entity_id=initiative.id,
        dedup_key=f"initiative:{initiative.id}",
        title=f"New Clean-Up Campaign: {initiative.title}",
        message=f"+{initiative.points_reward} SAB-Points · {initiative.event_date}",
    )
    ws_manager.broadcast_sync({"type": "INITIATIVE_CREATED", "entity": "initiatives", "id": initiative.id})
    return initiative


@router.post(
    "/claims",
    response_model=ClaimRead,
    status_code=status.HTTP_201_CREATED,
    summary="Submit participation claim (Resident)",
    dependencies=[Depends(verify_csrf)],
)
def submit_claim_endpoint(
    payload: ClaimCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Submit proof of participation in an initiative or verified waste segregation."""
    claim = submit_claim(db, current_user.id, payload)
    personnel_ids = get_active_user_ids_by_roles(
        db,
        [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN],
        exclude_user_id=current_user.id,
    )
    create_notifications_for_users(
        db,
        personnel_ids,
        module="participation",
        sub_key="PENDING",
        event_type="CLAIM_SUBMITTED",
        entity_type="claim",
        entity_id=claim.id,
        dedup_key=f"claim_submitted:{claim.id}",
        title=f"New Participation Claim: {claim.activity_title}",
        message=claim.description[:200],
    )
    ws_manager.send_to_users_sync(
        {*personnel_ids, current_user.id}, {"type": "CLAIM_SUBMITTED", "entity": "claims"},
    )
    return claim


@router.get("/claims/my", response_model=List[ClaimRead] | PageResponse[ClaimRead], summary="List my participation claims")
def list_my_claims_endpoint(
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve all participation claims submitted by current resident."""
    return get_claims(db, resident_id=current_user.id, paging=paging)


@router.get("/claims", response_model=List[ClaimRead] | PageResponse[ClaimRead], summary="List claims review queue (Staff / Admin)")
def list_all_claims_endpoint(
    status_filter: Optional[ClaimStatus] = Query(None, alias="status"),
    search: str | None = Query(None, max_length=200),
    completed_only: bool = False,
    sort: Literal["newest", "oldest", "recently_reviewed"] = "newest",
    paging: tuple[int, int] | None = Depends(pagination_params),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.PARTICIPATION_REVIEW)),
):
    """Retrieve claims queue for verification and point issuance."""
    return get_claims(db, status=status_filter, search=search, paging=paging, completed_only=completed_only, sort=sort)


@router.get("/claims/{claim_id}/evidence", summary="View private participation evidence")
def claim_evidence_endpoint(
    claim_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    claim = db.get(ParticipationClaim, claim_id)
    if not claim or (
        claim.resident_id != current_user.id
        and not has_permission(current_user.role, Permission.PARTICIPATION_REVIEW)
    ):
        raise HTTPException(404, "Participation evidence is unavailable.")
    contents, media_type = read_claim_photo(
        db, claim.evidence_url, claim.resident_id, demo=is_demo_claim_photo(claim),
    )
    return Response(
        contents, media_type=media_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.patch(
    "/claims/{claim_id}/review",
    response_model=ClaimRead,
    summary="Review and award points (Staff / Admin)",
    dependencies=[Depends(verify_csrf)],
)
def review_claim_endpoint(
    claim_id: int,
    payload: ClaimReviewPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission(Permission.PARTICIPATION_REVIEW)),
):
    """Approve or reject a participation claim. Approved claims automatically post to points_ledger."""
    try:
        claim = review_claim(db, claim_id, current_user.id, payload)
        status_label = "Approved" if claim.status == ClaimStatus.APPROVED else "Rejected"
        create_notifications_for_users(
            db,
            [claim.resident_id],
            module="points",
            sub_key="history",
            event_type=f"CLAIM_{claim.status.value}",
            entity_type="claim",
            entity_id=claim.id,
            dedup_key=f"claim_review:{claim.id}:{claim.status.value}",
            title=f"Participation Claim {status_label}: {claim.activity_title}",
            message=claim.review_notes or f"Your participation claim was {status_label.lower()}.",
            supersede_existing_unread=True,
        )
        if claim.status == ClaimStatus.APPROVED:
            bonus_entry = db.scalar(
                select(PointsLedger).where(
                    PointsLedger.resident_id == claim.resident_id,
                    PointsLedger.task_key == "waste_warrior",
                )
            )
            if bonus_entry:
                create_notifications_for_users(
                    db,
                    [claim.resident_id],
                    module="points",
                    sub_key="history",
                    event_type="POINTS_AWARDED",
                    entity_type="points_ledger",
                    entity_id=bonus_entry.id,
                    dedup_key=f"ledger:{bonus_entry.id}",
                    title=f"+{bonus_entry.points} SAB-Points Milestone Bonus",
                    message=bonus_entry.description,
                )

        resolve_entity_notifications(
            db,
            entity_type="claim",
            entity_id=claim.id,
            sub_key="PENDING",
        )
        reviewers = get_active_user_ids_by_roles(db, [UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN])
        ws_manager.send_to_users_sync(
            {*reviewers, claim.resident_id}, {"type": "CLAIM_REVIEWED", "entity": "claims"},
        )
        return claim
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
