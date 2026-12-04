"""Shared mutation guards for the report lifecycle."""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.reports.models import Report, ReportStatus
from app.modules.storage.models import StoredImage
from app.modules.storage.service import StorageService


def lock_reports(db: Session, *report_ids: int) -> dict[int, Report]:
    rows = db.scalars(
        select(Report).where(Report.id.in_(report_ids)).order_by(Report.id).with_for_update(of=Report)
    ).all()
    return {row.id: row for row in rows}


def can_resident_change(report: Report) -> bool:
    submitted = ReportStatus.SUBMITTED.value
    return report.disposition is None and report.status == ReportStatus.SUBMITTED and all(
        row.new_status == submitted and row.previous_status in (None, submitted)
        for row in report.status_history
    )


def verify_replacement_photo(db: Session, photo_url: str, owner_id: int) -> str:
    prefix = f"{settings.API_V1_STR}/uploads/"
    filename = photo_url.removeprefix(prefix)
    if not photo_url.startswith(prefix) or not filename.startswith(f"u{owner_id}_"):
        raise HTTPException(422, "Upload replacement evidence through your own SABTRACK account.")
    StorageService.validate_filename(filename)
    present = db.scalar(select(StoredImage.key).where(StoredImage.key == f"upload/{filename}"))
    if present is None:
        if StorageService.remote_storage_configured() and StorageService.read_remote_upload(filename) is not None:
            return photo_url
        try:
            StorageService.resolve_upload_path(filename)
        except HTTPException as error:
            if error.status_code != 404:
                raise
            raise HTTPException(422, "Replacement evidence was not found. Please upload it again.") from error
    return photo_url
