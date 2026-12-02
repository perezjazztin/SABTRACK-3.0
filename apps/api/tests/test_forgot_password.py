import re
from datetime import datetime, timedelta, timezone
from sqlalchemy import select

from app.core.config import settings
from app.modules.identity.models import PasswordResetToken, Session as SessionModel, User
from tests.conftest import TEST_PASSWORD


def _extract_reset_token_from_email(tmp_path) -> str:
    html_files = list(tmp_path.glob("*.html"))
    assert len(html_files) == 1
    content = html_files[0].read_text(encoding="utf-8")
    match = re.search(r"/forgot-password\?token=([A-Za-z0-9_\-]+)", content)
    assert match is not None
    return match.group(1)


def test_forgot_and_reset_password_full_flow(client, db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    # 1. Establish an active session before reset to verify revocation on reset
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200

    # 2. Request password reset
    forgot_res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "resident@sabtrack.test"},
    )
    assert forgot_res.status_code == 200
    assert "if an account with that email exists" in forgot_res.json()["message"].lower()

    raw_token = _extract_reset_token_from_email(tmp_path)

    # 3. Complete password reset
    new_password = "NewSecurePassword2026!"
    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": new_password},
    )
    assert reset_res.status_code == 200
    assert "reset successfully" in reset_res.json()["message"].lower()

    # 4. Prior sessions should be invalidated
    db_session.expire_all()
    user = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    assert db_session.query(SessionModel).filter(SessionModel.user_id == user.id).count() == 0

    # 5. Old password fails, new password succeeds
    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": new_password},
    )
    assert new_login.status_code == 200

    # 6. Token cannot be reused
    reuse_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "AnotherPassword2026!"},
    )
    assert reuse_res.status_code == 400


def test_forgot_password_unknown_email_returns_generic_200_without_sending(client, db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "nobody@sabtrack.test"},
    )
    assert res.status_code == 200
    assert "if an account with that email exists" in res.json()["message"].lower()
    assert list(tmp_path.glob("*.html")) == []
    assert db_session.query(PasswordResetToken).count() == 0


def test_reset_password_rejects_expired_token(client, db_session, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    forgot_res = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "resident@sabtrack.test"},
    )
    assert forgot_res.status_code == 200
    raw_token = _extract_reset_token_from_email(tmp_path)

    token_row = db_session.query(PasswordResetToken).one()
    token_row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.commit()

    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "UpdatedPassword2026!"},
    )
    assert reset_res.status_code == 400
    assert "expired" in (reset_res.json().get("error", {}).get("message") or reset_res.json().get("detail", "")).lower()
