import re
from sqlalchemy import select

from app.core.config import settings
from app.core.security import UserRole, hash_password, verify_password
from app.modules.identity.models import Session as SessionModel, User
from tests.conftest import TEST_PASSWORD

WEAK_PASSWORDS = [
    "aaaaaa",  # missing uppercase and number
    "9999999", # missing uppercase and lowercase
    "Aaa1",    # fewer than 6 characters
    "Aaaaaa",  # missing number
    "aaaaa1",  # missing uppercase
    "AAAAA1",  # missing lowercase
]


def test_register_rejects_weak_passwords_without_creating_user_or_session(client, db_session):
    for idx, weak_pw in enumerate(WEAK_PASSWORDS):
        email = f"weak.reg.{idx}@sabtrack.test"
        res = client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": weak_pw,
                "full_name": "Weak Password Tester",
                "area_id": 1,
                "residential_location": "General Luna St.",
            },
        )
        assert res.status_code == 422, f"Expected 422 for {weak_pw!r}, got {res.status_code}"
        body_text = res.text
        assert weak_pw not in body_text, "Submitted password must never be echoed in validation response"
        assert db_session.scalar(select(User).where(User.email == email)) is None
        assert db_session.query(SessionModel).count() == 0


def test_register_accepts_minimum_compliant_password_and_hashes_with_argon2id(client, db_session):
    email = "valid.min.pass@sabtrack.test"
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "Aaaaa1",
            "full_name": "Minimum Compliant Resident",
            "area_id": 1,
            "residential_location": "General Luna St.",
        },
    )
    assert res.status_code == 201
    user = db_session.scalar(select(User).where(User.email == email))
    assert user is not None
    assert user.hashed_password.startswith("$argon2id$")
    assert verify_password("Aaaaa1", user.hashed_password)


def test_reset_password_enforces_policy_and_preserves_token_on_422(client, db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    forgot_res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "resident@sabtrack.test"},
    )
    assert forgot_res.status_code == 200

    html_files = list(tmp_path.glob("*.html"))
    assert len(html_files) == 1
    match = re.search(r"/forgot-password\?token=([A-Za-z0-9_\-]+)", html_files[0].read_text(encoding="utf-8"))
    assert match is not None
    raw_token = match.group(1)

    for weak_pw in WEAK_PASSWORDS:
        res = client.post(
            "/api/v1/auth/reset-password",
            json={"token": raw_token, "new_password": weak_pw},
        )
        assert res.status_code == 422, f"Expected 422 for reset with {weak_pw!r}"
        assert weak_pw not in res.text

    # Token must still be usable after rejected attempts
    ok_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "Aaaaa1"},
    )
    assert ok_res.status_code == 200

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": "Aaaaa1"},
    )
    assert login_res.status_code == 200


def test_admin_create_user_enforces_password_policy(client):
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200
    csrf_token = login_res.json()["csrf_token"]

    for idx, weak_pw in enumerate(WEAK_PASSWORDS):
        res = client.post(
            "/api/v1/users",
            headers={"X-CSRF-Token": csrf_token},
            json={
                "email": f"staff.weak.{idx}@sabtrack.test",
                "password": weak_pw,
                "full_name": "Staff Provision Test",
                "role": "BARANGAY_STAFF",
            },
        )
        assert res.status_code == 422

    ok_res = client.post(
        "/api/v1/users",
        headers={"X-CSRF-Token": csrf_token},
        json={
            "email": "staff.valid.min@sabtrack.test",
            "password": "Aaaaa1",
            "full_name": "Staff Valid Min",
            "role": "BARANGAY_STAFF",
        },
    )
    assert ok_res.status_code == 201


def test_existing_account_with_legacy_non_compliant_password_can_still_login(client, db_session):
    legacy_user = User(
        email="legacy.resident@sabtrack.test",
        hashed_password=hash_password("legacy6"),
        full_name="Legacy Resident",
        role=UserRole.RESIDENT,
        is_active=True,
    )
    db_session.add(legacy_user)
    db_session.commit()

    res = client.post(
        "/api/v1/auth/login",
        json={"email": "legacy.resident@sabtrack.test", "password": "legacy6"},
    )
    assert res.status_code == 200
    assert res.json()["user"]["email"] == "legacy.resident@sabtrack.test"
