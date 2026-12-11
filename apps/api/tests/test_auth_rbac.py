from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from app.modules.identity.models import Session as SessionModel, User

TEST_PASSWORD = "TestSecretPassword123!"


def test_login_success_sets_cookies(client):
    """Verifies that valid credentials return user payload and set HttpOnly + CSRF cookies."""
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["user"]["email"] == "resident@sabtrack.test"
    assert data["user"]["role"] == "RESIDENT"
    assert "reports:create" in data["permissions"]
    assert "csrf_token" in data

    # Check cookies
    cookies = response.cookies
    assert "sabtrack_session" in cookies
    assert "sabtrack_csrf" in cookies


def test_login_invalid_credentials_returns_generic_401(client):
    """Verifies that invalid password returns generic 401 error preventing account enumeration."""
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": "WrongPassword999!"},
    )
    assert response.status_code == 401
    data = response.json()
    assert data["error"]["code"] == "HTTP_401"
    assert data["error"]["message"] == "Invalid email or password."


def test_unauthenticated_request_to_protected_route_returns_401(client):
    """Verifies that protected routes return 401 when no session cookie is provided."""
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert "Authentication required" in response.json()["error"]["message"]

    response = client.get("/api/v1/resident/my-reports")
    assert response.status_code == 401


def test_auth_me_returns_profile_when_logged_in(client):
    """Verifies that /auth/me returns active user profile and permissions."""
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "staff@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200

    me_res = client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["user"]["email"] == "staff@sabtrack.test"
    assert me_data["user"]["role"] == "BARANGAY_STAFF"
    assert "reports:review" in me_data["permissions"]


def test_csrf_protection_on_mutating_requests(client):
    """Verifies that state-changing requests fail with 403 if CSRF token is missing or invalid."""
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200

    # 1. Missing CSRF header
    logout_res = client.post("/api/v1/auth/logout")
    assert logout_res.status_code == 403
    assert "CSRF validation failed" in logout_res.json()["error"]["message"]

    # 2. Invalid CSRF header
    logout_res_invalid = client.post(
        "/api/v1/auth/logout",
        headers={"x-csrf-token": "completely-invalid-csrf-token"},
    )
    assert logout_res_invalid.status_code == 403

    # 3. Valid CSRF header succeeds
    csrf_token = login_res.json()["csrf_token"]
    logout_res_valid = client.post(
        "/api/v1/auth/logout",
        headers={"x-csrf-token": csrf_token},
    )
    assert logout_res_valid.status_code == 200


def test_logout_invalidates_session(client):
    """Verifies that logout destroys the session record in DB and clears cookies."""
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    csrf_token = login_res.json()["csrf_token"]

    # Verify active session
    me_before = client.get("/api/v1/auth/me")
    assert me_before.status_code == 200

    # Logout
    logout_res = client.post(
        "/api/v1/auth/logout",
        headers={"x-csrf-token": csrf_token},
    )
    assert logout_res.status_code == 200

    # Verify session is no longer valid
    me_after = client.get("/api/v1/auth/me")
    assert me_after.status_code == 401


def test_session_expiration_handling(client, db_session):
    """Verifies that expired sessions are rejected with 401 and cleaned up."""
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200

    # Simulate expired session by moving expires_at to 1 hour in the past
    session_record = db_session.scalar(select(SessionModel))
    assert session_record is not None
    session_record.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
    db_session.commit()

    # Attempt to access protected endpoint
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert "Session has expired" in response.json()["error"]["message"]


def test_resident_rbac_access_and_denial(client):
    """Verifies that residents can access resident endpoints but are denied administrative endpoints."""
    client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )

    # Allowed: resident report access
    res = client.get("/api/v1/resident/my-reports")
    assert res.status_code == 200
    assert res.json()["scope"] == "self_only"

    # Denied: staff review queue
    res_admin = client.get("/api/v1/admin/reports-queue")
    assert res_admin.status_code == 403
    assert "Insufficient permissions" in res_admin.json()["error"]["message"]

    # Denied: schedule management
    res_sched = client.get("/api/v1/admin/schedules-manage")
    assert res_sched.status_code == 403


def test_staff_rbac_access_and_denial(client):
    """Verifies that staff can review reports but cannot manage schedules or users."""
    client.post(
        "/api/v1/auth/login",
        json={"email": "staff@sabtrack.test", "password": TEST_PASSWORD},
    )

    # Allowed: review reports
    res = client.get("/api/v1/admin/reports-queue")
    assert res.status_code == 200

    # Denied: schedule management (Admin only)
    res_sched = client.get("/api/v1/admin/schedules-manage")
    assert res_sched.status_code == 403

    # Denied: user management (Admin only)
    res_users = client.get("/api/v1/admin/users-manage")
    assert res_users.status_code == 403


def test_admin_rbac_comprehensive_access(client):
    """Verifies that admin has access to report review, schedule management, and user management."""
    client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sabtrack.test", "password": TEST_PASSWORD},
    )

    assert client.get("/api/v1/admin/reports-queue").status_code == 200
    assert client.get("/api/v1/admin/schedules-manage").status_code == 200
    assert client.get("/api/v1/admin/users-manage").status_code == 200


def test_resident_registration_endpoint_with_resident_id_num(client):
    """Verifies that public resident self-registration succeeds and accepts Resident ID number."""
    payload = {
        "email": "new.citizen@sabtrack.test",
        "password": "ValidResidentPass2026!",
        "full_name": "Maria Santos",
        "resident_id_num": "SAB-2026-0999",
        "area_id": 1,
        "residential_location": "General Luna St.",
    }
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201
    data = res.json()
    assert data["email"] == "new.citizen@sabtrack.test"
    assert data["full_name"] == "Maria Santos"
    assert data["role"] == "RESIDENT"
    assert data["is_active"] is True

    # Duplicate registration should return 409 Conflict
    res_dup = client.post("/api/v1/auth/register", json=payload)
    assert res_dup.status_code == 409


def test_login_with_face_endpoint(client):
    """Verifies that residents can authenticate using facial verification."""
    from app.modules.identity_verification.services.face_matching_service import FaceMatchingService
    matcher = FaceMatchingService()
    face_a, face_a_var, face_b = matcher.generate_test_face_fixtures()

    # 1. Login with face for resident
    res = client.post(
        "/api/v1/auth/login-face",
        data={"email": "resident@sabtrack.test"},
        files={"live_face": ("live.png", face_a, "image/png")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["user"]["email"] == "resident@sabtrack.test"
    assert data["user"]["role"] == "RESIDENT"
    assert data["csrf_token"] is not None

    # 2. Login with matching variant face
    res_var = client.post(
        "/api/v1/auth/login-face",
        data={"email": "resident@sabtrack.test"},
        files={"live_face": ("live_var.png", face_a_var, "image/png")},
    )
    assert res_var.status_code == 200

    # 3. Login with unknown email fails
    res_unknown = client.post(
        "/api/v1/auth/login-face",
        data={"email": "nonexistent@sabtrack.test"},
        files={"live_face": ("live.png", face_a, "image/png")},
    )
    assert res_unknown.status_code == 401

    # 4. Login with non-matching face returns 401
    res_mismatch = client.post(
        "/api/v1/auth/login-face",
        data={"email": "resident@sabtrack.test"},
        files={"live_face": ("live_b.png", face_b, "image/png")},
    )
    assert res_mismatch.status_code == 401


def test_login_with_face_never_auto_enrolls_untemplated_verified_user(client, tmp_path, monkeypatch):
    """Ensures a different person cannot auto-enroll their face onto a verified user missing a template."""
    from app.core.config import settings
    from app.modules.identity.models import User
    from app.modules.identity_verification.models import IdentityVerification, VerificationStatus, SupportedIdType
    from app.modules.identity_verification.services.face_matching_service import FaceMatchingService
    from tests.conftest import TestingSessionLocal
    from datetime import datetime, timezone, timedelta

    monkeypatch.setattr(settings, "STORAGE_UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", None)

    db = TestingSessionLocal()
    try:
        user = db.query(User).filter(User.email == "staff@sabtrack.test").first()
        ver = IdentityVerification(
            user_id=user.id,
            id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
            id_number_hash="hash_dummy_1234",
            id_number_masked="****-****-1234",
            ocr_full_name=user.full_name,
            submitted_full_name=user.full_name,
            status=VerificationStatus.VERIFIED,
            verification_token_hash="dummy_hash_no_template",
            token_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        )
        db.add(ver)
        db.commit()
    finally:
        db.close()

    matcher = FaceMatchingService()
    face_a, _, _ = matcher.generate_test_face_fixtures()

    res = client.post(
        "/api/v1/auth/login-face",
        data={"email": "staff@sabtrack.test"},
        files={"live_face": ("attacker.png", face_a, "image/png")},
    )
    assert res.status_code == 400
    assert list((tmp_path / "biometric_templates").glob("user_*.jpg")) == []


def test_login_with_face_returns_400_when_remote_biometric_bucket_unavailable(client, tmp_path, monkeypatch):
    """Ensures missing/unavailable legacy remote biometric bucket does not cause a 503 during face login."""
    import httpx
    from datetime import datetime, timezone, timedelta
    from app.core.config import settings
    from app.modules.identity.models import User
    from app.modules.identity_verification.models import IdentityVerification, VerificationStatus, SupportedIdType
    from app.modules.identity_verification.services.face_matching_service import FaceMatchingService
    from tests.conftest import TestingSessionLocal

    monkeypatch.setattr(settings, "STORAGE_UPLOAD_DIR", tmp_path)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_STORAGE_SERVICE_ROLE_KEY", "test-role-key")
    monkeypatch.setattr(httpx, "request", lambda *args, **kwargs: httpx.Response(400, json={"error": "Bucket not found"}))

    db = TestingSessionLocal()
    try:
        user = db.query(User).filter(User.email == "staff@sabtrack.test").first()
        ver = IdentityVerification(
            user_id=user.id,
            id_type=SupportedIdType.PHILIPPINE_NATIONAL_ID,
            id_number_hash="hash_remote_missing_bucket",
            id_number_masked="****-****-5678",
            ocr_full_name=user.full_name,
            submitted_full_name=user.full_name,
            status=VerificationStatus.VERIFIED,
            verification_token_hash="dummy_hash_remote_400",
            token_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        )
        db.add(ver)
        db.commit()
    finally:
        db.close()

    face_a, _, _ = FaceMatchingService().generate_test_face_fixtures()
    res = client.post(
        "/api/v1/auth/login-face",
        data={"email": "staff@sabtrack.test"},
        files={"live_face": ("live.png", face_a, "image/png")},
    )
    assert res.status_code == 400
    assert "No face is enrolled" in res.json()["error"]["message"]
