import io
import os
import re
import uuid
from pathlib import Path
from typing import Dict

import httpx
from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from app.modules.storage.models import StoredImage

from app.core.config import settings
from app.core.logging import logger

# Allowed MIME types and extensions
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

# Strict filename pattern: only UUIDs or safe alphanumeric filenames with image extensions
SAFE_FILENAME_REGEX = re.compile(r"^[a-zA-Z0-9_\-]+\.(jpg|jpeg|png|webp)$", re.IGNORECASE)


def _to_rgb_for_jpeg(image: Image.Image) -> Image.Image:
    """Converts non-RGB/alpha images to opaque white-backed RGB for JPEG encoding."""
    if image.mode in ("RGBA", "LA", "PA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.split()[3])
        return background
    if image.mode not in ("RGB", "L"):
        return image.convert("RGB")
    return image


def _save_sanitized_bytes(image: Image.Image, save_format: str) -> bytes:
    """Serializes an image without EXIF or ICC metadata."""
    buffer = io.BytesIO()
    if save_format == "PNG":
        image.save(buffer, format="PNG", optimize=True, icc_profile=None)
    else:
        image.save(buffer, format=save_format, quality=85, exif=b"", icc_profile=None)
    return buffer.getvalue()


def _supabase_storage_config() -> tuple[str, str, str]:
    base = (os.getenv("SUPABASE_URL") or settings.SUPABASE_URL or "").strip().rstrip("/")
    key = (os.getenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY") or settings.SUPABASE_STORAGE_SERVICE_ROLE_KEY or "").strip()
    bucket = (os.getenv("EVIDENCE_STORAGE_BUCKET") or settings.EVIDENCE_STORAGE_BUCKET or "report-evidence").strip()
    return base, key, bucket


# Service managing secure image upload, sanitization, EXIF stripping, and protected file serving.
class StorageService:
    """Handles secure file validation, EXIF metadata stripping, and storage."""

    # Validates image payload, strips EXIF metadata for privacy, and writes sanitized file with UUID filename.
    @staticmethod
    async def sanitize_and_save_image(file: UploadFile, owner_id: int | None = None, *, db: Session) -> Dict[str, str]:
        """Validates, strips all EXIF metadata, and saves an uploaded image."""
        # 1. Content-Type check against allowed MIME list
        content_type = (file.content_type or "").split(";")[0].strip().lower()
        if content_type not in ALLOWED_IMAGE_TYPES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type '{content_type}'. Only JPEG, PNG, and WebP images are allowed.",
            )

        # 2. Read bytes and enforce size limit (e.g. 30MB maximum)
        contents = await file.read(settings.MAX_UPLOAD_SIZE_BYTES + 1)
        if len(contents) > settings.MAX_UPLOAD_SIZE_BYTES:
            max_mb = settings.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds maximum allowed size of {max_mb} MB.",
            )

        if len(contents) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )

        # 3. Verify and sanitize image with Pillow (strips EXIF tags per RA 10173 data privacy)
        try:
            input_buffer = io.BytesIO(contents)
            with Image.open(input_buffer) as img:
                # Load image data into memory
                img.load()
                image_format = (img.format or "").upper()
                if image_format not in ("JPEG", "JPG", "PNG", "WEBP"):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Provided file is not a valid JPEG, PNG, or WebP image.",
                    )

                # Determine target extension and output format
                ext = ".jpg"
                save_format = "JPEG"
                if image_format == "PNG":
                    ext = ".png"
                    save_format = "PNG"
                elif image_format == "WEBP":
                    ext = ".webp"
                    save_format = "WEBP"

                clean_img = ImageOps.exif_transpose(img)
                if save_format == "JPEG":
                    clean_img = _to_rgb_for_jpeg(clean_img)

                if settings.VERCEL:
                    clean_img.thumbnail((1600, 1600))
                clean_img.info.clear()
                image_bytes = _save_sanitized_bytes(clean_img, save_format)

                # PNG/WebP re-encoding can exceed Vercel's 4MB cap; fall back to JPEG when needed.
                if settings.VERCEL and len(image_bytes) > settings.MAX_UPLOAD_SIZE_BYTES and save_format != "JPEG":
                    ext = ".jpg"
                    save_format = "JPEG"
                    clean_img = _to_rgb_for_jpeg(clean_img)
                    image_bytes = _save_sanitized_bytes(clean_img, "JPEG")

        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as err:
            logger.warning("Rejected invalid image upload: %s", err)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is corrupt or not a valid image.",
            )

        unique_id = uuid.uuid4()
        filename = f"u{owner_id}_{unique_id}{ext}" if owner_id is not None else f"{unique_id}{ext}"
        media_type = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}[ext]
        if settings.VERCEL and len(image_bytes) > settings.MAX_UPLOAD_SIZE_BYTES:
            raise HTTPException(413, "Please upload a smaller image.")
        uploaded_remotely = False
        if StorageService.remote_storage_configured():
            try:
                StorageService._request_object("POST", filename, image_bytes, media_type)
                uploaded_remotely = True
            except HTTPException as exc:
                if not settings.VERCEL or exc.status_code != 503:
                    raise
                logger.warning("Saving evidence in Postgres after object storage failed")

        if not uploaded_remotely:
            if not settings.VERCEL:
                try:
                    settings.STORAGE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
                    (settings.STORAGE_UPLOAD_DIR / filename).write_bytes(image_bytes)
                except OSError:
                    logger.exception("Could not write sanitized evidence photo")
                    raise HTTPException(503, "Evidence photo storage is unavailable.")
            # Also persist in StoredImage so localhost uploads remain viewable on the shared website DB.
            if settings.VERCEL or len(image_bytes) <= 8 * 1024 * 1024:
                db.add(StoredImage(key=f"upload/{filename}", content=image_bytes))
                db.commit()

        return {"file_url": f"{settings.API_V1_STR}/uploads/{filename}", "filename": filename}

    @staticmethod
    def remote_storage_configured() -> bool:
        base, key, bucket_env = (
            (os.getenv("SUPABASE_URL") or settings.SUPABASE_URL or "").strip(),
            (os.getenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY") or settings.SUPABASE_STORAGE_SERVICE_ROLE_KEY or "").strip(),
            (os.getenv("EVIDENCE_STORAGE_BUCKET") or settings.EVIDENCE_STORAGE_BUCKET or "").strip(),
        )
        return bool(base.startswith("https://") and key and (settings.VERCEL or bucket_env))

    @staticmethod
    def _request_object(
        method: str, filename: str, data: bytes | None = None, media_type: str = "image/jpeg"
    ) -> httpx.Response:
        if not filename or not SAFE_FILENAME_REGEX.fullmatch(filename):
            raise HTTPException(400, "Invalid filename format.")
        base, key, bucket = _supabase_storage_config()
        if not base.startswith("https://") or not key:
            raise HTTPException(503, "Evidence photo storage is not configured.")
        headers = {"apikey": key, "Authorization": f"Bearer {key}"}
        if data is not None:
            headers["Content-Type"] = media_type
        try:
            response = httpx.request(
                method, f"{base}/storage/v1/object/{bucket}/{filename}",
                headers=headers, content=data, timeout=15,
            )
        except httpx.RequestError:
            logger.warning("Evidence storage request failed")
            raise HTTPException(503, "Evidence photo storage is unavailable.") from None
        if response.is_success or (method == "GET" and response.status_code == 404):
            return response
        logger.warning("Evidence storage returned status %s", response.status_code)
        raise HTTPException(503, "Evidence photo storage is unavailable.")

    @staticmethod
    def read_remote_upload(filename: str) -> bytes | None:
        if not StorageService.remote_storage_configured():
            return None
        response = StorageService._request_object("GET", filename)
        return response.content if response.is_success else None

    @staticmethod
    def read_upload(db: Session, filename: str) -> bytes:
        """Read the private upload using the same storage order as the upload endpoint."""
        StorageService.validate_filename(filename)
        stored = db.get(StoredImage, f"upload/{filename}")
        if stored is not None:
            return stored.content
        remote = StorageService.read_remote_upload(filename)
        if remote is not None:
            return remote
        try:
            with StorageService.resolve_upload_path(filename).open("rb") as photo:
                return photo.read(settings.MAX_UPLOAD_SIZE_BYTES + 1)
        except FileNotFoundError as error:
            raise HTTPException(404, "Requested file does not exist.") from error
        except OSError as error:
            raise HTTPException(503, "Evidence photo storage is unavailable.") from error

    # Resolves and validates local upload file path, blocking directory traversal attempts.
    @staticmethod
    def validate_filename(filename: str) -> None:
        """Safely resolves file path and guards against path traversal."""
        if not filename or not SAFE_FILENAME_REGEX.fullmatch(filename):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid filename format or potential directory traversal attempt.",
            )

    @staticmethod
    def resolve_upload_path(filename: str) -> Path:
        StorageService.validate_filename(filename)
        storage_root = settings.STORAGE_UPLOAD_DIR.resolve()
        target_path = (storage_root / filename).resolve()

        # Check path containment within storage root directory
        try:
            target_path.relative_to(storage_root)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Directory traversal detected.",
            )

        if not target_path.exists() or not target_path.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Requested file does not exist.",
            )

        return target_path
