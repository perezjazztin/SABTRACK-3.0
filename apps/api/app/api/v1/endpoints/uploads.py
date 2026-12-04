from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, Response
from pathlib import Path
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, verify_csrf
from app.core.security import UserRole
from app.modules.gamification.models import ParticipationClaim
from app.modules.identity.models import User as UserModel
from app.modules.reports.demo_evidence import DEMO_EVIDENCE_PREFIX, UPLOAD_URL_PREFIX
from app.modules.reports.models import Report
from app.modules.storage.models import StoredImage
from app.modules.storage.service import StorageService

router = APIRouter()


class UploadResponse(BaseModel):
    """Schema for successful file upload response."""
    file_url: str = Field(..., description="API relative path to download/render the uploaded image")
    filename: str = Field(..., description="Internal sanitized UUID filename")


# POST endpoint accepting multipart/form-data evidence photos, stripping EXIF tags, and returning file URL.
@router.post(
    "/uploads",
    response_model=UploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload and sanitize an evidence image",
    dependencies=[Depends(verify_csrf)],
)
async def upload_image(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    """Uploads an evidence photo (JPEG, PNG, WebP up to 30MB).

    Automatically strips all EXIF metadata (GPS telemetry, timestamps, camera hardware serials)
    to ensure compliance with RA 10173 (Data Privacy Act of 2012).
    """
    result = await StorageService.sanitize_and_save_image(file, owner_id=current_user.id, db=db)
    return UploadResponse(**result)


def _user_can_access_upload(db: Session, user: UserModel, filename: str) -> bool:
    """Allow Barangay personnel, the original uploader, or the owner of a linked report/claim."""
    if user.role in (UserRole.BARANGAY_STAFF, UserRole.BARANGAY_ADMIN):
        return True
    if filename.startswith(DEMO_EVIDENCE_PREFIX):
        return db.scalar(select(Report.id).where(
            Report.resident_id == user.id,
            Report.is_demo_data.is_(True),
            Report.photo_url == f"{UPLOAD_URL_PREFIX}{filename}",
        ).limit(1)) is not None
    if filename.startswith(f"u{user.id}_"):
        return True

    suffix = f"/{filename}"
    owns_report = db.scalar(
        select(Report.id).where(
            Report.resident_id == user.id,
            Report.photo_url.endswith(suffix),
        )
    )
    if owns_report is not None:
        return True

    owns_claim = db.scalar(
        select(ParticipationClaim.id).where(
            ParticipationClaim.resident_id == user.id,
            ParticipationClaim.evidence_url.endswith(suffix),
        )
    )
    return owns_claim is not None


@router.get(
    "/uploads/{filename}",
    summary="Download or stream an authenticated evidence photo",
)
def get_uploaded_image(
    filename: str,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    """Securely streams a stored photo to its owner or authorized barangay personnel.

    Guards against path traversal, unauthenticated access, and cross-user IDOR.
    """
    StorageService.validate_filename(filename)
    stored = db.get(StoredImage, f"upload/{filename}")
    remote_enabled = StorageService.remote_storage_configured()
    file_path = None if stored or remote_enabled else StorageService.resolve_upload_path(filename)
    if not _user_can_access_upload(db, current_user, filename):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access forbidden: You do not have permission to view this file.",
        )

    media_type = "image/jpeg"
    ext = Path(filename).suffix.lower()
    if ext == ".png":
        media_type = "image/png"
    elif ext == ".webp":
        media_type = "image/webp"

    headers = {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f'inline; filename="{filename}"',
    }
    if stored:
        return Response(stored.content, media_type=media_type, headers=headers)
    if remote_enabled:
        remote = StorageService.read_remote_upload(filename)
        if remote is not None:
            return Response(remote, media_type=media_type, headers=headers)
    return FileResponse(
        path=file_path or StorageService.resolve_upload_path(filename),
        headers=headers,
        media_type=media_type,
        filename=filename,
        content_disposition_type="inline",
    )
