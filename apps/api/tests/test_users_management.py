import pytest
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.identity.models import User, SecurityAuditLog
from sqlalchemy import select
from tests.conftest import TestingSessionLocal, TEST_PASSWORD


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


def test_role_change_revokes_target_sessions_and_records_actor(client: TestClient, db_session):
    _, original_session = _login(client, "resident@sabtrack.test")
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    resident_id = resident.id
    csrf, admin_session = _login(client, "admin@sabtrack.test")

    response = client.patch(
        f"/api/v1/users/{resident_id}/role", json={"role": "BARANGAY_STAFF"},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 200
    assert client.get("/api/v1/auth/me", cookies={settings.SESSION_COOKIE_NAME: original_session}).status_code == 401
    assert client.get("/api/v1/auth/me", cookies={settings.SESSION_COOKIE_NAME: admin_session}).status_code == 200

    audit = db_session.scalar(select(SecurityAuditLog).where(SecurityAuditLog.event_type == "USER_ROLE_UPDATED"))
    assert audit.actor_id != resident_id
    assert audit.details == f"User #{resident_id}: RESIDENT -> BARANGAY_STAFF"
    _login(client, "resident@sabtrack.test")
    assert client.get("/api/v1/auth/me").json()["user"]["role"] == "BARANGAY_STAFF"


def test_admin_can_list_users_with_filters(client: TestClient):
    """Verifies that an administrator can list system users and apply role/search filters."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # List all
    res = client.get(
        "/api/v1/users",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 3
    assert any(u["email"] == "resident@sabtrack.test" for u in data["items"])

    # Filter by role
    res_staff = client.get(
        "/api/v1/users?role=BARANGAY_STAFF",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_staff.status_code == 200
    staff_data = res_staff.json()
    assert all(u["role"] == "BARANGAY_STAFF" for u in staff_data["items"])

    # Search by keyword
    res_search = client.get(
        "/api/v1/users?search=Resident",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_search.status_code == 200
    search_data = res_search.json()
    assert any("Resident" in u["full_name"] for u in search_data["items"])


def test_admin_can_provision_new_staff(client: TestClient):
    """Verifies provisioning a new barangay staff account."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    payload = {
        "email": "officer.batangas@sabtrack.local",
        "password": "SecurePassword2026!",
        "full_name": "Kagawad Juan Dela Cruz",
        "role": "BARANGAY_STAFF",
    }

    res = client.post(
        "/api/v1/users",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 201
    created = res.json()
    assert created["email"] == payload["email"]
    assert created["full_name"] == payload["full_name"]
    assert created["role"] == "BARANGAY_STAFF"
    assert created["is_active"] is True


def test_admin_cannot_provision_duplicate_email(client: TestClient):
    """Rejects account creation when email already exists (409 Conflict)."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    payload = {
        "email": "resident@sabtrack.test",
        "password": "SecurePassword2026!",
        "full_name": "Duplicate Person",
        "role": "RESIDENT",
    }

    res = client.post(
        "/api/v1/users",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 409


def test_admin_can_deactivate_and_reactivate_user(client: TestClient):
    """Verifies toggling is_active status to manage personnel access."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # Find resident user ID
    res = client.get(
        "/api/v1/users?search=resident@sabtrack.test",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    resident_id = res.json()["items"][0]["id"]

    # Deactivate
    patch_res = client.patch(
        f"/api/v1/users/{resident_id}/status",
        json={"is_active": False},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["is_active"] is False

    # Inactive resident cannot log in
    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert blocked_login.status_code == 403
    assert "Account is currently inactive" in blocked_login.json()["error"]["message"]

    # Reactivate
    reactivate_res = client.patch(
        f"/api/v1/users/{resident_id}/status",
        json={"is_active": True},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert reactivate_res.status_code == 200
    assert reactivate_res.json()["is_active"] is True

    # Reactivated resident can log in again
    restored_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert restored_login.status_code == 200
    assert restored_login.json()["user"]["is_active"] is True


def test_admin_cannot_deactivate_own_account(client: TestClient):
    """Safeguard: Prevents an admin from accidentally locking themselves out."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    # Get admin's own ID
    me_res = client.get(
        "/api/v1/auth/me",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    admin_id = me_res.json()["user"]["id"]

    res = client.patch(
        f"/api/v1/users/{admin_id}/status",
        json={"is_active": False},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 400


def test_staff_denied_users_directory(client: TestClient):
    """Enforces least privilege: barangay staff cannot list other users' accounts (users:read is Admin-only)."""
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    res = client.get(
        "/api/v1/users",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 403


def test_staff_denied_user_mutations(client: TestClient):
    """Enforces that staff cannot provision accounts, toggle active status, or change roles (users:manage required)."""
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    # Denied: Create user
    res_create = client.post(
        "/api/v1/users",
        json={
            "email": "unauthorized.staff@sabtrack.local",
            "password": "Password123!",
            "full_name": "Unauthorized User",
            "role": "RESIDENT",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_create.status_code == 403

    # Denied: Update status
    res_status = client.patch(
        "/api/v1/users/1/status",
        json={"is_active": False},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_status.status_code == 403

    # Denied: Update role
    res_role = client.patch(
        "/api/v1/users/1/role",
        json={"role": "BARANGAY_ADMIN"},
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_role.status_code == 403

    # Denied: Delete user
    res_delete = client.delete(
        "/api/v1/users/1",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res_delete.status_code == 403


def test_admin_can_delete_user_and_cannot_delete_self(client: TestClient):
    """Verifies admin can delete another user account, cannot delete self, and 404s on missing user."""
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    me_res = client.get(
        "/api/v1/auth/me",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    admin_id = me_res.json()["user"]["id"]

    self_del = client.delete(
        f"/api/v1/users/{admin_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert self_del.status_code == 400

    res = client.get(
        "/api/v1/users?search=resident@sabtrack.test",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    resident_id = res.json()["items"][0]["id"]

    del_res = client.delete(
        f"/api/v1/users/{resident_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert del_res.status_code == 200
    assert del_res.json()["id"] == resident_id

    missing_res = client.delete(
        f"/api/v1/users/{resident_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert missing_res.status_code == 404

    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert blocked_login.status_code == 401


def test_resident_denied_user_management(client: TestClient):
    """Enforces least-privilege: RESIDENT cannot read or manage users."""
    csrf_token, session_cookie = _login(client, "resident@sabtrack.test")

    res = client.get(
        "/api/v1/users",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 403

    client.cookies.clear()
    anon_res = client.get("/api/v1/users")
    assert anon_res.status_code == 401
