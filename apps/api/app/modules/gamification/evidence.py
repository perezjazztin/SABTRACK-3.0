"""Resolve participation photos from the private upload store."""

from io import BytesIO

from fastapi import HTTPException
from PIL import Image
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.gamification.demo_evidence import is_demo_claim_photo
from app.modules.gamification.models import ParticipationClaim
from app.modules.storage.service import StorageService, SAFE_FILENAME_REGEX


def claim_evidence_fields(claim: ParticipationClaim) -> dict:
    return {
        "evidence_url": (
            f"{settings.API_V1_STR}/gamification/claims/{claim.id}/evidence"
            if claim.evidence_url else None
        ),
        "evidence_is_demo": is_demo_claim_photo(claim),
    }


def read_claim_photo(
    db: Session, reference: str | None, owner_id: int, *, demo: bool = False,
) -> tuple[bytes, str]:
    prefix = f"{settings.API_V1_STR}/uploads/"
    filename = reference.removeprefix(prefix) if reference and reference.startswith(prefix) else ""
    if not SAFE_FILENAME_REGEX.fullmatch(filename) or (not demo and not filename.startswith(f"u{owner_id}_")):
        raise HTTPException(404, "Participation evidence is unavailable.")

    contents = StorageService.read_upload(db, filename)
    if not contents or len(contents) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(404, "Participation evidence is unavailable.")
    try:
        with Image.open(BytesIO(contents)) as photo:
            media_type = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}.get(photo.format)
            if not media_type:
                raise ValueError("Unsupported image format")
            photo.load()
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise HTTPException(404, "Participation evidence is unavailable.") from error
    return contents, media_type


def validate_claim_photo(db: Session, reference: str, owner_id: int, *, demo: bool = False) -> None:
    try:
        read_claim_photo(db, reference, owner_id, demo=demo)
    except HTTPException as error:
        if error.status_code != 404:
            raise
        raise HTTPException(422, "Participation evidence is unavailable. Use a valid photo uploaded for this claim.") from error
