import os
from pathlib import Path
from unittest.mock import MagicMock, patch
import pytest

from app.core.config import settings
from app.modules.notifications.service import email_service
from app.modules.identity.models import UserRole
from app.modules.areas.models import Area
from app.modules.reports.models import ReportCategory, ReportStatus
from tests.conftest import TEST_PASSWORD, TestingSessionLocal


@pytest.fixture
def test_area() -> Area:
    db = TestingSessionLocal()
    area = Area(code="ZONE-TEST", name="Purok 1 Test Area", is_active=True, is_demo_data=True)
    db.add(area)
    db.commit()
    db.refresh(area)
    return area


def test_dev_simulator_creates_offline_preview_file(tmp_path, monkeypatch):
    """Verifies that in dev/offline mode, email_service creates an HTML preview file without network calls."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    recipient = "offline.resident@sabtrack.test"
    subject = "Barangay Sabang Advisory"
    html_content = "<h2>Clean Up Drive Notice</h2><p>Please segregate your waste.</p>"

    success = email_service.send_email(
        to_email=recipient,
        subject=subject,
        html_body=html_content,
    )

    assert success is True
    # Verify file was written in the storage directory
    created_files = list(tmp_path.glob("*.html"))
    assert len(created_files) == 1
    content = created_files[0].read_text(encoding="utf-8")
    assert recipient in content
    assert subject in content
    assert "Clean Up Drive Notice" in content


def test_non_routable_test_domains_route_to_simulator(tmp_path, monkeypatch):
    """Verifies that non-routable test domains (.test, .local, example.com) avoid live SMTP and save offline."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", True)
    monkeypatch.setattr(settings, "SMTP_USER", "test.sabtrack@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "mock-app-password-16")
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    with patch("smtplib.SMTP") as mock_smtp:
        success = email_service.send_email(
            to_email="new.citizen@sabtrack.test",
            subject="Welcome Notice",
            html_body="<p>Welcome!</p>",
        )
        assert success is True
        # SMTP should NEVER be called for .test domain
        mock_smtp.assert_not_called()
        # Preview file should be generated offline
        created_files = list(tmp_path.glob("*.html"))
        assert len(created_files) == 1
        assert "new.citizen@sabtrack.test" in created_files[0].read_text(encoding="utf-8")


def test_render_base_email_template():
    """Verifies official template elements: Barangay Sabang, RA 10173, BatStateU NEU."""
    rendered = email_service.render_base_email(
        title="Test Notice",
        preheader="Preheader preview",
        body_html="<p>Test Body</p>",
    )

    assert "SABTRACK 3.0" in rendered
    assert "Barangay Sabang Solid Waste Governance" in rendered
    assert "RA 10173" in rendered
    assert "Batangas State University" in rendered
    assert "<p>Test Body</p>" in rendered


def test_live_smtp_dispatch_with_mock(monkeypatch):
    """Verifies SMTP dispatch correctly configures and logs in via TLS when enabled."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", True)
    monkeypatch.setattr(settings, "SMTP_USER", "test.sabtrack@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "mock-app-password-16")
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", True)

    with patch("smtplib.SMTP") as mock_smtp_class:
        mock_server = MagicMock()
        mock_smtp_class.return_value.__enter__.return_value = mock_server

        success = email_service.send_schedule_reminder(
            to_email="resident@sabtrack.gov.ph",
            resident_name="Juan dela Cruz",
            day_of_week="Monday",
            waste_type="Biodegradable",
            collection_time="08:00 AM - 10:00 AM",
            area_name="Purok 1",
        )

        assert success is True
        mock_server.starttls.assert_called_once()
        mock_server.login.assert_called_once_with("test.sabtrack@gmail.com", "mock-app-password-16")
        mock_server.send_message.assert_called_once()


def test_schedule_notification_endpoint_triggers_email(client, test_area, tmp_path, monkeypatch):
    """Verifies POST /api/v1/schedules/{id}/notify reports whether the confirmation email was sent."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    # 1. Admin logs in and creates a schedule
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200

    csrf = client.cookies.get(settings.CSRF_COOKIE_NAME)
    res_sched = client.post(
        "/api/v1/schedules",
        json={
            "area_id": test_area.id,
            "day_of_week": "MONDAY",
            "waste_type": "BIODEGRADABLE",
            "start_time": "08:00 AM",
            "end_time": "10:00 AM",
            "notes": "Curbside collection",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert res_sched.status_code == 201
    sched_id = res_sched.json()["id"]

    # 2. Resident subscribes to notification
    resident_login = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert resident_login.status_code == 200
    target_email = "subscriber.resident@sabtrack.test"
    res_notif = client.post(
        f"/api/v1/schedules/{sched_id}/notify",
        json={"email": target_email},
        headers={"X-CSRF-Token": resident_login.json()["csrf_token"]},
    )
    assert res_notif.status_code == 200
    assert res_notif.json()["recipient_email"] == target_email
    assert res_notif.json()["confirmation_sent"] is False
    assert "local email preview only" in res_notif.json()["message"]

    # 3. Verify preview email was created in storage
    files = list(tmp_path.glob("*.html"))
    assert len(files) >= 1
    file_content = files[-1].read_text(encoding="utf-8")
    assert target_email in file_content
    assert "MONDAY" in file_content
    assert "BIODEGRADABLE" in file_content


def test_report_status_update_triggers_email(client, tmp_path, monkeypatch):
    """Verifies staff PATCH /api/v1/reports/{id}/status notifies reporting resident via email."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    # 1. Resident logs in and submits report
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200

    csrf_res = client.cookies.get(settings.CSRF_COOKIE_NAME)
    res_rep = client.post(
        "/api/v1/reports",
        json={
            "category": ReportCategory.UNCOLLECTED_GARBAGE.value,
            "title": "Uncollected trash along Main St",
            "description": "Bags piled near streetlamp",
            "incident_location": "General Luna St.",
            "location_text": "Purok 2 entrance",
            "photo_url": "/api/v1/uploads/photo123.jpg",
        },
        headers={"X-CSRF-Token": csrf_res},
    )
    assert res_rep.status_code == 201
    rep_id = res_rep.json()["id"]

    # 2. Staff logs in and changes status to IN_PROGRESS
    login_staff = client.post(
        "/api/v1/auth/login",
        json={"email": "staff@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_staff.status_code == 200

    csrf_staff = client.cookies.get(settings.CSRF_COOKIE_NAME)
    res_update = client.patch(
        f"/api/v1/reports/{rep_id}/status",
        json={
            "status": ReportStatus.IN_PROGRESS.value,
            "remarks": "Sanitation truck dispatched to Purok 2 entrance.",
        },
        headers={"X-CSRF-Token": csrf_staff},
    )
    assert res_update.status_code == 200

    # 3. Verify preview email was generated for resident
    files = list(tmp_path.glob("*.html"))
    assert len(files) >= 1
    file_content = files[-1].read_text(encoding="utf-8")
    assert "resident@sabtrack.test" in file_content
    assert "IN_PROGRESS" in file_content
    assert "Sanitation truck dispatched" in file_content


def test_resident_registration_triggers_welcome_email(client, tmp_path, monkeypatch):
    """Verifies self-registration sends welcome email to newly created resident."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    new_email = f"newcitizen.{os.urandom(3).hex()}@sabtrack.test"
    res_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": new_email,
            "password": "StrongPassword2026!",
            "full_name": "Maria Santos",
            "resident_id_num": "SAB-2026-9999",
            "area_id": 1,
            "residential_location": "General Luna St.",
        },
    )
    assert res_reg.status_code == 201

    files = list(tmp_path.glob("*.html"))
    assert len(files) >= 1
    file_content = files[-1].read_text(encoding="utf-8")
    assert new_email in file_content
    assert "Welcome to SABTRACK 3.0" in file_content
    assert "Maria Santos" in file_content


def test_admin_diagnostic_test_email_endpoint(client, tmp_path, monkeypatch):
    """Verifies POST /api/v1/notifications/test-email works for staff/admin."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "staff@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200

    res_test = client.post(
        "/api/v1/notifications/test-email",
        json={"recipient_email": "test.diagnostic@sabtrack.test"},
    )
    assert res_test.status_code == 200
    data = res_test.json()
    assert data["success"] is True
    assert data["mode"] == "dev_simulator"
    assert data["recipient"] == "test.diagnostic@sabtrack.test"

    files = list(tmp_path.glob("*.html"))
    assert len(files) >= 1
    assert "test.diagnostic@sabtrack.test" in files[-1].read_text(encoding="utf-8")


def test_admin_announcement_triggers_email_to_active_users(client, db_session, tmp_path, monkeypatch):
    """Verifies POST /api/v1/announcements dispatches email notices to active users and skips inactive users."""
    from app.core.security import hash_password
    from app.modules.identity.models import User

    monkeypatch.setattr(settings, "SMTP_ENABLED", False)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    # Seed an inactive resident who should NOT receive emails
    inactive_user = User(
        email="inactive.resident@sabtrack.test",
        hashed_password=hash_password(TEST_PASSWORD),
        full_name="Inactive Citizen",
        role=UserRole.RESIDENT,
        is_active=False,
    )
    db_session.add(inactive_user)
    db_session.commit()

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200
    csrf = client.cookies.get(settings.CSRF_COOKIE_NAME)

    res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Barangay Cleanup Drive on Sunday",
            "content": "Please bring reusable sacks to Purok 1 plaza at 6:00 AM.",
            "category": "CLEANUP_DRIVE",
            "is_pinned": True,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert res.status_code == 201

    files = list(tmp_path.glob("*.html"))
    recipients_found = " ".join(f.read_text(encoding="utf-8") for f in files)
    assert "resident@sabtrack.test" in recipients_found
    assert "staff@sabtrack.test" in recipients_found
    assert "admin@sabtrack.test" in recipients_found
    assert "inactive.resident@sabtrack.test" not in recipients_found
    assert "Barangay Cleanup Drive on Sunday" in recipients_found


def test_admin_announcement_dispatches_live_gmail_smtp(client, db_session, tmp_path, monkeypatch):
    """Verifies publishing an announcement dispatches via SMTP to real Gmail users."""
    from app.core.security import hash_password
    from app.modules.identity.models import User

    monkeypatch.setattr(settings, "SMTP_ENABLED", True)
    monkeypatch.setattr(settings, "SMTP_USER", "sabtrack.system@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "mock-app-password-16")
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", True)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    gmail_user = User(
        email="juan.delacruz@gmail.com",
        hashed_password=hash_password(TEST_PASSWORD),
        full_name="Juan Dela Cruz",
        role=UserRole.RESIDENT,
        is_active=True,
    )
    db_session.add(gmail_user)
    db_session.commit()

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sabtrack.test", "password": TEST_PASSWORD},
    )
    assert login_res.status_code == 200
    csrf = client.cookies.get(settings.CSRF_COOKIE_NAME)

    with patch("smtplib.SMTP") as mock_smtp_class:
        mock_server = MagicMock()
        mock_smtp_class.return_value.__enter__.return_value = mock_server

        res = client.post(
            "/api/v1/announcements",
            json={
                "title": "Urgent Typhoon Waste Advisory",
                "content": "Collection is moved to Tuesday morning due to heavy rain.",
                "category": "EMERGENCY",
                "is_pinned": True,
            },
            headers={"X-CSRF-Token": csrf},
        )
        assert res.status_code == 201

        # SMTP called strictly for the real Gmail account (test domains go to simulator)
        mock_server.starttls.assert_called_once()
        mock_server.login.assert_called_once_with("sabtrack.system@gmail.com", "mock-app-password-16")
        mock_server.send_message.assert_called_once()
        sent_msg = mock_server.send_message.call_args[0][0]
        assert sent_msg["To"] == "juan.delacruz@gmail.com"
        assert "[URGENT ANNOUNCEMENT] Urgent Typhoon Waste Advisory" in sent_msg["Subject"]


def test_public_environmental_inquiry_sends_to_website_email(client, tmp_path, monkeypatch):
    """Verifies POST /api/v1/notifications/inquiry forwards citizen inquiry to website Gmail via SMTP."""
    monkeypatch.setattr(settings, "SMTP_ENABLED", True)
    monkeypatch.setattr(settings, "SMTP_USER", "sabtrack.system@gmail.com")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "sabtrack.system@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "mock-app-password-16")
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", True)
    monkeypatch.setattr(settings, "STORAGE_EMAIL_DIR", tmp_path)

    with patch("smtplib.SMTP") as mock_smtp_class:
        mock_server = MagicMock()
        mock_smtp_class.return_value.__enter__.return_value = mock_server

        res = client.post(
            "/api/v1/notifications/inquiry",
            json={
                "name": "Maria Clara",
                "contact": "maria.clara@gmail.com",
                "category": "Schedule Inquiry",
                "message": "What time is biodegradable collection in Purok 3?",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["success"] is True
        assert data["recipient"] == "sabtrack.system@gmail.com"

        mock_server.starttls.assert_called_once()
        mock_server.login.assert_called_once_with("sabtrack.system@gmail.com", "mock-app-password-16")
        mock_server.send_message.assert_called_once()
        sent_msg = mock_server.send_message.call_args[0][0]
        assert sent_msg["To"] == "sabtrack.system@gmail.com"
        assert sent_msg["Reply-To"] == "maria.clara@gmail.com"
        assert "Schedule Inquiry" in sent_msg["Subject"]
        assert "Maria Clara" in sent_msg["Subject"]


def test_public_environmental_inquiry_rejects_blank_fields(client):
    """Verifies whitespace-only inquiry fields are rejected with HTTP 400."""
    res = client.post(
        "/api/v1/notifications/inquiry",
        json={
            "name": "   ",
            "contact": "resident@gmail.com",
            "category": "General Feedback",
            "message": "   ",
        },
    )
    assert res.status_code == 400


def test_resend_uses_verified_sender_and_reply_to(monkeypatch):
    import httpx

    from app.core.config import settings
    from app.modules.notifications.service import EmailService

    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.setattr(settings, "RESEND_API_KEY", "test-key")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "notifications@sabtrack.test")

    def post(url, *, headers, json, timeout):
        assert url == "https://api.resend.com/emails"
        assert headers["Authorization"] == "Bearer test-key"
        assert json["from"].endswith("<notifications@sabtrack.test>")
        assert json["to"] == ["resident@sabtrack.ph"]
        assert json["reply_to"] == "desk@sabtrack.ph"
        return httpx.Response(200, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    assert EmailService().send_email(
        "resident@sabtrack.ph", "Test", "<p>Test</p>", reply_to="desk@sabtrack.ph"
    )


def test_synthetic_example_domain_skips_live_resend_and_smtp(monkeypatch):
    import httpx

    from app.modules.notifications.service import EmailService

    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.setattr(settings, "RESEND_API_KEY", "test-key")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "notifications@sabtrack.test")
    monkeypatch.setattr(settings, "SMTP_ENABLED", True)
    monkeypatch.setattr(settings, "SMTP_USER", "sabtrack@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "pw")

    with patch.object(httpx, "post") as mock_post, patch("smtplib.SMTP") as mock_smtp:
        assert EmailService().send_email("resident.001@sabtrack.example", "Test", "<p>Body</p>") is False
        mock_post.assert_not_called()
        mock_smtp.assert_not_called()


def test_resend_failure_falls_back_to_smtp_when_configured(monkeypatch):
    import httpx

    from app.modules.notifications.service import EmailService

    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.setattr(settings, "RESEND_API_KEY", "test-key")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "notifications@sabtrack.test")
    monkeypatch.setattr(settings, "SMTP_ENABLED", True)
    monkeypatch.setattr(settings, "SMTP_USER", "sabtrack@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "mock-app-password")
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", True)

    def fail_post(*args, **kwargs):
        raise httpx.HTTPError("403 forbidden")

    monkeypatch.setattr(httpx, "post", fail_post)
    with patch("smtplib.SMTP") as mock_smtp_class:
        mock_server = MagicMock()
        mock_smtp_class.return_value.__enter__.return_value = mock_server

        assert EmailService().send_email("resident@gmail.com", "Test", "<p>Body</p>") is True
        mock_server.send_message.assert_called_once()


def test_vercel_sends_announcement_and_report_emails_inline(client, monkeypatch):
    from fastapi import BackgroundTasks

    monkeypatch.setattr(settings, "VERCEL", True)
    monkeypatch.setattr(BackgroundTasks, "add_task", lambda *args, **kwargs: pytest.fail("BackgroundTasks skipped on Vercel"))

    ann_calls = []
    rep_calls = []
    monkeypatch.setattr(email_service, "send_announcement_broadcast", lambda **kw: ann_calls.append(kw) or 1)
    monkeypatch.setattr(email_service, "send_report_status_update", lambda **kw: rep_calls.append(kw) or True)

    client.post("/api/v1/auth/login", json={"email": "resident@sabtrack.test", "password": TEST_PASSWORD})
    res_csrf = client.cookies.get(settings.CSRF_COOKIE_NAME)
    rep_res = client.post(
        "/api/v1/reports",
        json={
            "category": ReportCategory.UNCOLLECTED_GARBAGE.value,
            "title": "Inline email report test",
            "description": "Bags left at corner",
            "incident_location": "Centro",
            "location_text": "Purok 1",
            "photo_url": "/api/v1/uploads/inline.jpg",
        },
        headers={"X-CSRF-Token": res_csrf},
    )
    assert rep_res.status_code == 201
    rep_id = rep_res.json()["id"]

    client.post("/api/v1/auth/login", json={"email": "staff@sabtrack.test", "password": TEST_PASSWORD})
    staff_csrf = client.cookies.get(settings.CSRF_COOKIE_NAME)

    ann_res = client.post(
        "/api/v1/announcements",
        json={"title": "Inline Vercel Notice", "content": "Details here", "category": "GENERAL"},
        headers={"X-CSRF-Token": staff_csrf},
    )
    assert ann_res.status_code == 201
    assert len(ann_calls) == 1

    upd_res = client.patch(
        f"/api/v1/reports/{rep_id}/status",
        json={"status": ReportStatus.IN_PROGRESS.value, "remarks": "Crew dispatched"},
        headers={"X-CSRF-Token": staff_csrf},
    )
    assert upd_res.status_code == 200
    assert len(rep_calls) == 1
