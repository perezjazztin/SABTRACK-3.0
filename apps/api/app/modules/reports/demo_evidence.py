"""Register bundled demonstration evidence in the private upload store."""

from hashlib import sha256
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.reports.models import Report, ReportCategory
from app.modules.storage.models import StoredImage
from app.modules.storage.service import _save_sanitized_bytes


DEMO_EVIDENCE_PREFIX = "demo-report-"
UPLOAD_URL_PREFIX = "/api/v1/uploads/"
LEGACY_DEMO_PHOTO = "/storage/reports/demo_waste_inspection.jpg"
ASSET_DIR = Path(__file__).with_name("demo_evidence")


def load_demo_evidence() -> dict[ReportCategory, tuple[str, bytes]]:
    assets = {}
    for category in ReportCategory:
        path = ASSET_DIR / f"{category.value.lower()}.jpg"
        with path.open("rb") as source:
            original = source.read(settings.MAX_UPLOAD_SIZE_BYTES + 1)
        if not original or len(original) > settings.MAX_UPLOAD_SIZE_BYTES:
            raise ValueError(f"Demo evidence has an invalid file size: {path.name}")
        with Image.open(BytesIO(original)) as image:
            if image.format != "JPEG":
                raise ValueError(f"Demo evidence must be a JPEG: {path.name}")
            cleaned = ImageOps.exif_transpose(image).convert("RGB")
            cleaned.info.clear()
            contents = _save_sanitized_bytes(cleaned, "JPEG")
        if len(contents) > settings.MAX_UPLOAD_SIZE_BYTES:
            raise ValueError(f"Sanitized demo evidence exceeds the upload limit: {path.name}")
        filename = f"{DEMO_EVIDENCE_PREFIX}{sha256(original).hexdigest()}.jpg"
        assets[category] = (filename, contents)
    return assets


def register_demo_image(db: Session, filename: str, contents: bytes) -> str:
    insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else postgres_insert
    db.execute(
        insert(StoredImage).values(key=f"upload/{filename}", content=contents)
        .on_conflict_do_nothing(index_elements=[StoredImage.key])
    )
    return f"{UPLOAD_URL_PREFIX}{filename}"


def backfill_demo_evidence(db: Session, *, dry_run: bool = False) -> dict[str, int]:
    counts = {}
    for category, (filename, contents) in load_demo_evidence().items():
        photo_url = f"{UPLOAD_URL_PREFIX}{filename}"
        eligible = (
            Report.is_demo_data.is_(True),
            Report.category == category,
            Report.photo_url.is_(None) | (Report.photo_url == "") | (Report.photo_url == LEGACY_DEMO_PHOTO),
        )
        if dry_run:
            counts[category.value] = db.scalar(select(func.count()).select_from(Report).where(*eligible)) or 0
            continue

        # Avoid invoking the report model's automatic updated_at handler.
        updated = db.execute(
            update(Report).where(*eligible).values(photo_url=photo_url, updated_at=Report.updated_at)
        )
        counts[category.value] = updated.rowcount
        if updated.rowcount or db.scalar(select(Report.id).where(
            Report.is_demo_data.is_(True), Report.category == category, Report.photo_url == photo_url,
        ).limit(1)) is not None:
            register_demo_image(db, filename, contents)
    return counts
