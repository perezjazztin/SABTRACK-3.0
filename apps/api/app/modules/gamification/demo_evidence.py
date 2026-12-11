"""Category-specific demo participation images in the private upload store."""

from hashlib import sha256
from pathlib import Path
import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.gamification.models import ClaimActivityType, Initiative, ParticipationClaim
from app.modules.reports.demo_evidence import register_demo_image


DEMO_CLAIM_PREFIX = "demo-claim-"
LEGACY_CLAIM_PHOTO = "/storage/claims/demo_participation_proof.jpg"
ASSET_DIR = Path(__file__).with_name("demo_assets")
ASSET_BY_ACTIVITY = {
    ClaimActivityType.SEGREGATION: "segregation",
    ClaimActivityType.COMMUNITY_CLEANUP: "cleanup",
    ClaimActivityType.RECYCLING_DRIVE: "recycling",
    ClaimActivityType.COMPOSTING_WORKSHOP: "compost",
    ClaimActivityType.ECO_BRICK_DROPOFF: "recycling",
    ClaimActivityType.TREE_PLANTING: "planting",
    ClaimActivityType.EWASTE_COLLECTION: "ewaste",
    ClaimActivityType.OTHER: "cleanup",  # Seeded OTHER claims describe cleanliness patrols.
}


def is_demo_claim_photo(claim: ParticipationClaim) -> bool:
    asset = ASSET_BY_ACTIVITY.get(claim.activity_type)
    prefix = f"{settings.API_V1_STR}/uploads/{DEMO_CLAIM_PREFIX}{asset}-"
    return bool(
        claim.is_demo_data and asset and claim.evidence_url
        and re.fullmatch(re.escape(prefix) + r"[0-9a-f]{64}\.jpg", claim.evidence_url)
    )


def register_demo_claim_photos(db: Session) -> dict[ClaimActivityType, str]:
    urls = {}
    for asset in set(ASSET_BY_ACTIVITY.values()):
        contents = (ASSET_DIR / f"demo_{asset}_proof.jpg").read_bytes()
        filename = f"{DEMO_CLAIM_PREFIX}{asset}-{sha256(contents).hexdigest()}.jpg"
        urls[asset] = register_demo_image(db, filename, contents)
    return {activity: urls[asset] for activity, asset in ASSET_BY_ACTIVITY.items()}


def backfill_demo_claim_photos(db: Session, *, dry_run: bool = False) -> dict[str, int]:
    rows = db.execute(
        select(ParticipationClaim, Initiative.location)
        .join(Initiative, Initiative.id == ParticipationClaim.initiative_id)
        .where(
            ParticipationClaim.is_demo_data.is_(True),
            Initiative.is_demo_data.is_(True),
            ParticipationClaim.evidence_url == LEGACY_CLAIM_PHOTO,
        )
        .with_for_update(of=ParticipationClaim)
    )
    eligible = []
    for claim, location in rows:
        activity = claim.activity_type.value.lower().replace("_", " ")
        if claim.description == f"Synthetic civic participation record ({activity}) at {location}.":
            eligible.append(claim)

    urls = register_demo_claim_photos(db) if eligible and not dry_run else {}
    counts: dict[str, int] = {}
    for claim in eligible:
        key = claim.activity_type.value
        counts[key] = counts.get(key, 0) + 1
        if not dry_run:
            claim.evidence_url = urls[claim.activity_type]
    return counts
