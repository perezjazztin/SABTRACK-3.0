import os

import httpx
from fastapi import HTTPException

from app.core.logging import logger


def remote_biometric_storage_configured() -> bool:
    return bool(os.getenv("SUPABASE_URL", "").startswith("https://") and os.getenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY"))


def _object_url(key: str) -> tuple[str, dict[str, str]]:
    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("SUPABASE_STORAGE_SERVICE_ROLE_KEY", "")
    if not base.startswith("https://") or not secret:
        raise HTTPException(503, "Private biometric storage is not configured.")
    return (
        f"{base}/storage/v1/object/biometric-templates/{key}",
        {"apikey": secret, "Authorization": f"Bearer {secret}"},
    )


def template_key(verification_id: int, token_hash: str, pose: int = 0) -> str:
    return f"verified/{verification_id}/{token_hash}/{pose}.jpg"


def _request(method: str, key: str, image: bytes | None = None) -> httpx.Response:
    url, headers = _object_url(key)
    if image is not None:
        headers.update({"Content-Type": "image/jpeg", "x-upsert": "true"})
    try:
        response = httpx.request(method, url, headers=headers, content=image, timeout=10)
    except httpx.RequestError:
        logger.warning("Private biometric storage request failed")
        raise HTTPException(503, "Private biometric storage is temporarily unavailable.") from None
    if response.is_success or (method == "GET" and response.status_code == 404):
        return response
    logger.warning("Private biometric storage returned status %s", response.status_code)
    raise HTTPException(503, "Private biometric storage is temporarily unavailable.")


def save_template(key: str, image: bytes) -> None:
    _request("POST", key, image)


def read_template(key: str) -> bytes | None:
    # Legacy remote fallback must not turn missing/unavailable buckets into a 503 on login.
    try:
        response = _request("GET", key)
    except HTTPException:
        return None
    return response.content if response.is_success else None
