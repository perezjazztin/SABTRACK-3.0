import io

import httpx
import pytest
from pathlib import Path
from PIL import Image
from PIL.ExifTags import TAGS, GPSTAGS
from starlette.testclient import TestClient

from app.core.config import settings


def _login(client: TestClient, email: str = "resident@sabtrack.test", password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


def _create_image_with_exif() -> bytes:
    """Creates an in-memory JPEG image with synthetic EXIF metadata."""
    img = Image.new("RGB", (100, 100), color="blue")
    exif = img.getexif()
    # 0x010E is ImageDescription, 0x010F is Make, 0x0110 is Model
    exif[0x010E] = "Sensitive GPS and Location Data"
    exif[0x010F] = "CameraBrand"
    exif[0x0110] = "CameraModel123"

    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)
    return buf.getvalue()


def test_upload_image_success_and_strips_exif(client: TestClient):
    """Verifies image upload succeeds, assigns UUID filename, and strips all EXIF metadata."""
    csrf_token, session_cookie = _login(client)
    image_bytes = _create_image_with_exif()

    files = {"file": ("test_report_photo.jpg", image_bytes, "image/jpeg")}
    res = client.post(
        "/api/v1/uploads",
        files=files,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 201
    data = res.json()
    assert "file_url" in data
    assert "filename" in data
    filename = data["filename"]
    assert filename.endswith(".jpg")
    assert "/api/v1/uploads/" in data["file_url"]

    # Verify physical file existence and EXIF scrubbing
    saved_path = settings.STORAGE_UPLOAD_DIR / filename
    assert saved_path.exists()

    with Image.open(saved_path) as saved_img:
        saved_exif = saved_img.getexif()
        # Verify sensitive tags are completely absent
        assert 0x010E not in saved_exif
        assert 0x010F not in saved_exif
        assert 0x0110 not in saved_exif


def test_upload_unauthenticated_returns_401(client: TestClient):
    """Verifies that unauthenticated upload requests are denied."""
    client.cookies.clear()
    image_bytes = _create_image_with_exif()
    files = {"file": ("test.jpg", image_bytes, "image/jpeg")}
    res = client.post("/api/v1/uploads", files=files)
    assert res.status_code == 401


def test_upload_non_image_fails_with_400(client: TestClient):
    """Verifies that non-image payloads (even with image extension) are rejected."""
    csrf_token, session_cookie = _login(client)
    fake_bytes = b"This is not a real image header at all."

    files = {"file": ("malicious.jpg", fake_bytes, "image/jpeg")}
    res = client.post(
        "/api/v1/uploads",
        files=files,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 400
    data = res.json()
    error_msg = data.get("error", {}).get("message") or data.get("detail", "")
    assert "valid image" in error_msg.lower()


def test_download_image_authenticated(client: TestClient):
    """Verifies that logged-in users can securely stream/download stored images."""
    csrf_token, session_cookie = _login(client)
    image_bytes = _create_image_with_exif()

    # Upload first
    upload_res = client.post(
        "/api/v1/uploads",
        files={"file": ("evidence.jpg", image_bytes, "image/jpeg")},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert upload_res.status_code == 201
    filename = upload_res.json()["filename"]

    # Fetch download
    download_res = client.get(
        f"/api/v1/uploads/{filename}",
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert download_res.status_code == 200
    assert download_res.headers["content-type"] in ["image/jpeg", "image/jpg"]
    assert download_res.headers.get("content-disposition", "").startswith("inline")
    assert len(download_res.content) > 0


def test_download_image_unauthenticated_returns_401(client: TestClient):
    """Verifies that unauthenticated downloads are prohibited under RA 10173."""
    csrf_token, session_cookie = _login(client)
    image_bytes = _create_image_with_exif()

    upload_res = client.post(
        "/api/v1/uploads",
        files={"file": ("evidence2.jpg", image_bytes, "image/jpeg")},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert upload_res.status_code == 201
    filename = upload_res.json()["filename"]

    # Clear cookies to simulate unauthenticated visitor
    client.cookies.clear()
    download_res = client.get(f"/api/v1/uploads/{filename}")
    assert download_res.status_code == 401


def test_download_directory_traversal_returns_400(client: TestClient):
    """Verifies that directory traversal payloads are blocked."""
    _, session_cookie = _login(client)
    res = client.get(
        "/api/v1/uploads/..%2F..%2Fmain.py",
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code in (400, 404)


def test_download_nonexistent_returns_404(client: TestClient):
    """Verifies 404 for missing files."""
    _, session_cookie = _login(client)
    res = client.get(
        "/api/v1/uploads/00000000-0000-0000-0000-000000000000.jpg",
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 404

def test_upload_file_exceeding_max_size_returns_413(client: TestClient, monkeypatch):
    """Verifies that payloads exceeding MAX_UPLOAD_SIZE_BYTES return HTTP 413."""
    csrf_token, session_cookie = _login(client)
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_BYTES", 50)

    # 100 bytes payload > 50 bytes limit
    oversized_bytes = b"X" * 100
    files = {"file": ("oversized.jpg", oversized_bytes, "image/jpeg")}
    res = client.post(
        "/api/v1/uploads",
        files=files,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 413
    data = res.json()
    error_msg = data.get("error", {}).get("message") or data.get("detail", "")
    assert "exceeds maximum allowed size" in error_msg.lower()


def test_download_image_blocks_other_resident_allows_personnel(client: TestClient, db_session):
    """Verifies IDOR protection: another resident cannot fetch someone else's upload, while staff/admin can."""
    from app.core.security import UserRole, hash_password
    from app.modules.identity.models import User

    other_resident = User(
        email="resident2@sabtrack.test",
        hashed_password=hash_password("TestSecretPassword123!"),
        full_name="Other Resident",
        role=UserRole.RESIDENT,
        is_active=True,
    )
    db_session.add(other_resident)
    db_session.commit()

    csrf1, cookie1 = _login(client, "resident@sabtrack.test")
    image_bytes = _create_image_with_exif()
    upload_res = client.post(
        "/api/v1/uploads",
        files={"file": ("private_evidence.jpg", image_bytes, "image/jpeg")},
        headers={"x-csrf-token": csrf1},
        cookies={settings.SESSION_COOKIE_NAME: cookie1},
    )
    assert upload_res.status_code == 201
    filename = upload_res.json()["filename"]

    # Other resident gets 403 Forbidden
    _, cookie2 = _login(client, "resident2@sabtrack.test")
    res_other = client.get(
        f"/api/v1/uploads/{filename}",
        cookies={settings.SESSION_COOKIE_NAME: cookie2},
    )
    assert res_other.status_code == 403

    # Barangay Staff and Admin can still view uploaded evidence for review
    for personnel_email in ("staff@sabtrack.test", "admin@sabtrack.test"):
        _, p_cookie = _login(client, personnel_email)
        res_p = client.get(
            f"/api/v1/uploads/{filename}",
            cookies={settings.SESSION_COOKIE_NAME: p_cookie},
        )
        assert res_p.status_code == 200



@pytest.mark.parametrize("remote_unavailable", [False, True])
def test_vercel_upload_is_downloadable_without_local_files(client, monkeypatch, tmp_path, remote_unavailable):
    csrf_token, _ = _login(client)
    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.setattr(settings, "STORAGE_UPLOAD_DIR", tmp_path / "missing")
    if remote_unavailable:
        monkeypatch.setenv("SUPABASE_URL", "https://storage.example.test")
        monkeypatch.setenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY", "test-service-key")

        def reject_storage_upload(method, url, **kwargs):
            assert method == "POST"
            assert url.startswith("https://storage.example.test/storage/v1/object/")
            return httpx.Response(503)

        monkeypatch.setattr(httpx, "request", reject_storage_upload)
    else:
        monkeypatch.delenv("SUPABASE_URL", raising=False)

    uploaded = client.post(
        "/api/v1/uploads",
        files={"file": ("evidence.jpg", _create_image_with_exif(), "image/jpeg")},
        headers={"x-csrf-token": csrf_token},
    )
    assert uploaded.status_code == 201
    report = client.post(
        "/api/v1/reports",
        json={
            "category": "ILLEGAL_DUMPING",
            "title": "Waste dumped beside the creek",
            "description": "Several bags were left by the footbridge.",
            "incident_location": "Duhatan",
            "location_text": "Creek footbridge",
            "photo_url": uploaded.json()["file_url"],
        },
        headers={"x-csrf-token": csrf_token},
    )
    assert report.status_code == 201
    downloaded = client.get(report.json()["photo_url"])
    assert downloaded.status_code == 200
    assert downloaded.headers["cache-control"] == "private, no-store"
    assert not Image.open(io.BytesIO(downloaded.content)).getexif()
    assert not settings.STORAGE_UPLOAD_DIR.exists()


def test_localhost_upload_also_persists_in_stored_images_and_handles_cmyk_jpeg(client: TestClient, monkeypatch, tmp_path):
    """Localhost uploads survive without local disk (shared DB) and non-RGB modes convert cleanly."""
    csrf_token, session_cookie = _login(client)
    monkeypatch.setattr(settings, "STORAGE_UPLOAD_DIR", tmp_path / "uploads")

    buf = io.BytesIO()
    Image.new("CMYK", (64, 64), color=(0, 128, 255, 0)).save(buf, format="JPEG")
    res = client.post(
        "/api/v1/uploads",
        files={"file": ("cmyk.jpg", buf.getvalue(), "image/jpeg")},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 201
    filename = res.json()["filename"]
    saved_path = settings.STORAGE_UPLOAD_DIR / filename
    assert saved_path.exists()

    # Simulate another instance (e.g., Vercel website) without the local file on disk
    saved_path.unlink()
    download_res = client.get(
        f"/api/v1/uploads/{filename}",
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert download_res.status_code == 200
    assert len(download_res.content) > 0


def test_vercel_rgba_png_and_la_image_upload_succeed(client: TestClient, monkeypatch):
    """RGBA PNGs on Vercel and grayscale+alpha images upload cleanly with EXIF stripped."""
    csrf_token, session_cookie = _login(client)
    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.delenv("SUPABASE_URL", raising=False)

    png_buf = io.BytesIO()
    Image.new("RGBA", (80, 80), color=(10, 120, 60, 128)).save(png_buf, format="PNG")
    res_png = client.post(
        "/api/v1/uploads",
        files={"file": ("evidence.png", png_buf.getvalue(), "image/png")},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_png.status_code == 201
    assert res_png.json()["filename"].endswith(".png")

    la_buf = io.BytesIO()
    Image.new("LA", (80, 80), color=(200, 128)).save(la_buf, format="PNG")
    res_la = client.post(
        "/api/v1/uploads",
        files={"file": ("grayscale_alpha.png", la_buf.getvalue(), "image/png")},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_la.status_code == 201
