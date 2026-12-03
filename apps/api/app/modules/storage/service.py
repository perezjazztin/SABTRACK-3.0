import io
import os
import re
import uuid
from pathlib import Path
from typing import Dict

import httpx
from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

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


# Service managing secure image upload, sanitization, EXIF stripping, and protected file serving.
class StorageService:
    """Handles secure file validation, EXIF metadata stripping, and storage."""

    # Validates image payload, strips EXIF metadata for privacy, and writes sanitized file with UUID filename.
    @staticmethod
    async def sanitize_and_save_image(file: UploadFile, owner_id: int | None = None) -> Dict[str, str]:
        """Validates, strips all EXIF metadata, and saves an uploaded image."""
        # 1. Content-Type check against allowed MIME list
        content_type = file.content_type or ""
        if content_type.lower() not in ALLOWED_IMAGE_TYPES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type '{content_type}'. Only JPEG, PNG, and WebP images are allowed.",
            )

        # 2. Read bytes and enforce size limit (e.g. 30MB maximum)
        contents = await file.read()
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

                # Convert mode if necessary for JPEG
                clean_img = img
                if save_format == "JPEG" and img.mode in ("RGBA", "P"):
                    clean_img = img.convert("RGB")

                # Generate secure UUID filename (scoped with uploader ID for ownership checks)
                unique_id = uuid.uuid4()
                filename = f"u{owner_id}_{unique_id}{ext}" if owner_id is not None else f"{unique_id}{ext}"
                # Re-encode in memory before writing to the storage backend.
                buffer = io.BytesIO()
                if save_format in ("JPEG", "WEBP"):
                    clean_img.save(buffer, format=save_format, quality=85, exif=b"")
                else:
                    clean_img.save(buffer, format=save_format)

        except (UnidentifiedImageError, OSError, ValueError) as err:
            logger.warning("Rejected invalid image upload: %s", err)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is corrupt or not a valid image.",
            )

        image_bytes = buffer.getvalue()
        media_type = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}[ext]
        if StorageService._use_remote_storage():
            StorageService._request_object("POST", filename, image_bytes, media_type)
        else:
            try:
                settings.STORAGE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
                (settings.STORAGE_UPLOAD_DIR / filename).write_bytes(image_bytes)
            except OSError:
                logger.exception("Could not write sanitized evidence photo")
                raise HTTPException(503, "Evidence photo storage is unavailable.")

        return {"file_url": f"{settings.API_V1_STR}/uploads/{filename}", "filename": filename}

    @staticmethod
    def _use_remote_storage() -> bool:
        return bool(os.getenv("VERCEL") or os.getenv("EVIDENCE_STORAGE_BUCKET"))

    @staticmethod
    def _request_object(
        method: str, filename: str, data: bytes | None = None, media_type: str = "image/jpeg"
    ) -> httpx.Response:
        if not filename or not SAFE_FILENAME_REGEX.fullmatch(filename):
            raise HTTPException(400, "Invalid filename format.")
        base = os.getenv("SUPABASE_URL", "").rstrip("/")
        key = os.getenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY", "")
        bucket = os.getenv("EVIDENCE_STORAGE_BUCKET", "report-evidence")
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
        if not StorageService._use_remote_storage():
            return None
        response = StorageService._request_object("GET", filename)
        return response.content if response.is_success else None

    # Resolves and validates local upload file path, blocking directory traversal attempts.
    @staticmethod
    def resolve_upload_path(filename: str) -> Path:
        """Safely resolves file path and guards against path traversal."""
        if not filename or not SAFE_FILENAME_REGEX.match(filename):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid filename format or potential directory traversal attempt.",
            )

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
