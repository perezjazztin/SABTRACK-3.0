from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select
from starlette.testclient import TestClient

from app.core.config import settings
from app.modules.announcements.models import Announcement
from app.modules.announcements.service import due_announcements, publish_due_announcement
from app.modules.notifications.models import UserNotification


def _login(client: TestClient, email: str, password: str = "TestSecretPassword123!"):
    """Helper to authenticate and retrieve session and CSRF tokens."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    csrf_token = data["csrf_token"]
    session_cookie = res.cookies.get(settings.SESSION_COOKIE_NAME)
    return csrf_token, session_cookie


def _auth(client, role):
    csrf_token, session_cookie = _login(client, f"{role}@sabtrack.test")
    return {"headers": {"x-csrf-token": csrf_token}, "cookies": {settings.SESSION_COOKIE_NAME: session_cookie}}


def test_draft_and_scheduled_notice_only_reach_audiences_on_publication(client, db_session):
    admin = _auth(client, "admin")
    resident = _auth(client, "resident")
    path = "/api/v1/announcements"
    draft = client.post(path, json={"title": "QA", "content": "<b>Partial</b>",
                                  "is_public": True, "publication_action": "draft"}, **admin)
    assert draft.status_code == 201, draft.text
    row = draft.json()
    assert row["published_at"] is None and row["publication_status"] == "DRAFT"
    notice_id = row["id"]
    item = f"{path}/{notice_id}"
    public = f"/api/v1/public/announcements/{notice_id}"
    assert client.get(public).status_code == 404
    assert client.get(path + "?status_filter=DRAFT", **resident).status_code == 403
    assert client.get(path, **resident).json()["total"] == 0
    assert db_session.scalar(select(func.count()).select_from(UserNotification)) == 0

    near_future = datetime.now(timezone.utc) + timedelta(minutes=3)
    full = {"title": "Scheduled collection notice", "content": "<b>Collect recyclables</b> tomorrow."}
    assert client.patch(item, json={"publication_action": "schedule", "scheduled_at": near_future.isoformat()}, **admin).status_code == 422
    assert client.patch(item, json={**full, "publication_action": "schedule", "scheduled_at": "1010010100"}, **admin).status_code == 422
    scheduled = client.patch(item, json={**full, "publication_action": "schedule",
                             "scheduled_at": near_future.isoformat()}, **admin)
    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["publication_status"] == "SCHEDULED"
    assert client.get(public).status_code == 404
    assert client.get(path + "?status_filter=SCHEDULED", **resident).status_code == 403
    assert not due_announcements(db_session)
    assert db_session.scalar(select(func.count()).select_from(UserNotification)) == 0

    notice = db_session.get(Announcement, notice_id)
    due = datetime.now(timezone.utc) - timedelta(seconds=1)
    notice.scheduled_at = due
    db_session.commit()
    candidates = due_announcements(db_session)
    assert candidates == [(notice_id, notice.scheduled_by_id)]
    assert publish_due_announcement(db_session, *candidates[0]) is not None
    assert publish_due_announcement(db_session, *candidates[0]) is None
    assert client.get(public).json()["content"] == scheduled.json()["content"]
    assert "<strong>Collect recyclables</strong>" in scheduled.json()["content"]
    published = client.get(path + "?status_filter=PUBLISHED", **admin).json()["items"][0]
    assert published["published_by_name"] == "System (scheduled publication)"
    assert published["author_id"] == row["author_id"] and published["created_at"] == row["created_at"]
    assert datetime.fromisoformat(published["scheduled_at"]) == due
    assert published["published_at"] is not None
    assert db_session.scalar(select(func.count()).select_from(UserNotification)) == 2


def test_archived_scheduler_holds_notice_and_only_admin_can_release(client, db_session):
    staff = _auth(client, "staff")
    admin = _auth(client, "admin")
    payload = {
        "title": "Staff scheduled notice", "content": "Information for the next collection.",
        "publication_action": "schedule", "scheduled_at": (datetime.now(timezone.utc) + timedelta(minutes=2)).isoformat(),
    }
    scheduled = client.post("/api/v1/announcements", json=payload, **staff).json()
    item = f"/api/v1/announcements/{scheduled['id']}"
    archive = client.post(f"/api/v1/users/{scheduled['author_id']}/archive", json={"reason": "Eligibility test"}, **admin)
    assert archive.status_code == 200, archive.text
    draft = client.get("/api/v1/announcements?status_filter=DRAFT", **admin).json()["items"][0]
    assert draft["scheduled_at"] == scheduled["scheduled_at"] and draft["schedule_review_reason"]
    assert not due_announcements(db_session)
    assert db_session.scalar(select(func.count()).select_from(UserNotification).where(
        UserNotification.entity_type == "announcement"
    )) == 0
    assert client.post(f"/api/v1/users/{scheduled['author_id']}/restore",
                       json={"reason": "Verify schedule remains held"}, **admin).status_code == 200
    assert client.patch(item, json={"publication_action": "publish"}, **_auth(client, "staff")).status_code == 403
    assert client.patch(item, json={"publication_action": "publish"}, **admin).status_code == 200


def test_staff_can_publish_announcement(client: TestClient):
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    payload = {
        "title": "Barangay Sabang Clean-Up Drive this Saturday",
        "content": "All residents are encouraged to participate in our quarterly riverbank clean-up activity.",
        "category": "CLEANUP_DRIVE",
        "is_pinned": True,
    }

    res = client.post(
        "/api/v1/announcements",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 201
    data = res.json()
    assert data["title"] == payload["title"]
    assert data["category"] == "CLEANUP_DRIVE"
    assert data["is_pinned"] is True
    assert data["author_name"] == "Test Staff Reviewer"


def test_admin_can_publish_announcement(client: TestClient):
    csrf_token, session_cookie = _login(client, "admin@sabtrack.test")

    payload = {
        "title": "Strict Implementation of RA 9003 Segregation at Source",
        "content": "Unsegregated waste will not be collected pursuant to Municipal Ordinance 2024-08.",
        "category": "POLICY_UPDATE",
        "is_pinned": False,
    }

    res = client.post(
        "/api/v1/announcements",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 201
    data = res.json()
    assert data["category"] == "POLICY_UPDATE"


def test_resident_cannot_publish_announcement(client: TestClient):
    csrf_token, session_cookie = _login(client, "resident@sabtrack.test")

    payload = {
        "title": "Unauthorized resident broadcast test",
        "content": "This should be rejected by RBAC permission enforcement.",
        "category": "GENERAL",
    }

    res = client.post(
        "/api/v1/announcements",
        json=payload,
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    assert res.status_code == 403


def test_anyone_can_read_and_filter_announcements(client: TestClient):
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    # Seed an emergency announcement
    client.post(
        "/api/v1/announcements",
        json={
            "title": "Typhoon Advisory: Scheduled Pickup Paused",
            "content": "Waste collection temporarily paused during Tropical Storm Signal 2.",
            "category": "EMERGENCY",
            "is_pinned": True,
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )

    # Read all
    res = client.get("/api/v1/announcements")
    assert res.status_code == 200
    assert res.json()["total"] >= 1

    # Filter by category
    res_cat = client.get("/api/v1/announcements?category=EMERGENCY")
    assert res_cat.status_code == 200
    assert len(res_cat.json()["items"]) >= 1


def test_staff_can_deactivate_announcement(client: TestClient):
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    # Create
    create_res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Expired Notice for Deactivation",
            "content": "This announcement has passed and will be removed from display.",
            "category": "GENERAL",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    announcement_id = create_res.json()["id"]

    # Deactivate
    del_res = client.delete(
        f"/api/v1/announcements/{announcement_id}",
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert del_res.status_code == 200

    # Verify not in active list
    list_res = client.get("/api/v1/announcements")
    active_ids = [a["id"] for a in list_res.json()["items"]]
    assert announcement_id not in active_ids


def test_rich_text_formatting_sanitizes_xss_and_allows_safe_markup(client: TestClient):
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    raw_payload = (
        "<p>Please be informed that garbage collection scheduled for "
        "<strong onclick=\"alert('xss')\">Monday</strong> will be "
        "<strong>temporarily suspended</strong>.</p>"
        "<ul><li>Segregate <em>biodegradable</em> waste</li>"
        "<li><u>Secure bins indoors</u></li></ul>"
        "<script>alert('evil')</script>"
        "<img src=x onerror=alert(1)>"
        "<svg onload=alert(2)></svg>"
        "<a href=\"javascript:alert(3)\">Click here</a>"
    )
    res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Monday Collection Update",
            "content": raw_payload,
            "category": "EMERGENCY",
            "is_pinned": True,
            "is_public": True,
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 201
    body = res.json()
    content = body["content"]
    assert "<strong>Monday</strong>" in content
    assert "<strong>temporarily suspended</strong>" in content
    assert "<em>biodegradable</em>" in content
    assert "<u>Secure bins indoors</u>" in content
    assert "<ul>" in content and "<li>" in content
    for forbidden in ("<script", "onerror", "onload", "onclick", "javascript:", "<img", "<svg", "<a "):
        assert forbidden not in content.lower()


def test_short_plain_text_after_stripping_markup_is_rejected(client: TestClient):
    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")

    res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Blocked Script Notice",
            "content": "<strong>Hi</strong><script>alert('long payload inside script')</script>",
            "category": "GENERAL",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert res.status_code == 422


def test_staff_can_edit_announcement_and_resident_is_forbidden(client: TestClient):
    staff_csrf, staff_cookie = _login(client, "staff@sabtrack.test")

    create_res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Original Notice Title",
            "content": "Garbage pickup schedule remains unchanged this week.",
            "category": "GENERAL",
            "is_pinned": False,
            "is_public": False,
        },
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert create_res.status_code == 201
    ann_id = create_res.json()["id"]

    # Resident cannot edit announcement
    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")
    forbidden_res = client.patch(
        f"/api/v1/announcements/{ann_id}",
        json={"title": "Resident Hijack Attempt"},
        headers={"x-csrf-token": res_csrf},
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    assert forbidden_res.status_code == 403

    # Staff edits headline, formatted content, category, pin, and public status
    patch_res = client.patch(
        f"/api/v1/announcements/{ann_id}",
        json={
            "title": "Updated Urgent Collection Notice",
            "content": "<p>Pickup for <strong>Monday</strong> is <strong>temporarily suspended</strong>.</p>",
            "category": "EMERGENCY",
            "is_pinned": True,
            "is_public": True,
        },
        headers={"x-csrf-token": staff_csrf},
        cookies={settings.SESSION_COOKIE_NAME: staff_cookie},
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["title"] == "Updated Urgent Collection Notice"
    assert updated["category"] == "EMERGENCY"
    assert updated["is_pinned"] is True
    assert updated["is_public"] is True
    assert "<strong>Monday</strong>" in updated["content"]

    # Public detail reflects updated sanitized announcement
    public_res = client.get(f"/api/v1/public/announcements/{ann_id}")
    assert public_res.status_code == 200
    assert public_res.json()["title"] == "Updated Urgent Collection Notice"
    assert "<strong>temporarily suspended</strong>" in public_res.json()["content"]


def test_notifications_use_plain_text_summary_and_safe_email_html(client: TestClient):
    from app.modules.announcements.sanitizer import render_safe_email_html, announcement_html_to_plain_text

    formatted = "<p>Collection on <strong>Monday</strong> is <u>moved</u>.</p><ul><li>Bag A</li></ul>"
    plain = announcement_html_to_plain_text(formatted)
    assert "<strong>" not in plain
    assert "Monday" in plain
    assert "- Bag A" in plain

    email_html = render_safe_email_html(f"{formatted}<script>alert(1)</script>")
    assert "<strong>Monday</strong>" in email_html
    assert "<u>moved</u>" in email_html
    assert "<script" not in email_html.lower()

    csrf_token, session_cookie = _login(client, "staff@sabtrack.test")
    create_res = client.post(
        "/api/v1/announcements",
        json={
            "title": "Formatted Notification Check",
            "content": formatted,
            "category": "HOLIDAY_SCHEDULE",
        },
        headers={"x-csrf-token": csrf_token},
        cookies={settings.SESSION_COOKIE_NAME: session_cookie},
    )
    assert create_res.status_code == 201

    res_csrf, res_cookie = _login(client, "resident@sabtrack.test")
    del res_csrf
    notif_res = client.get(
        "/api/v1/notifications?unread_only=true",
        cookies={settings.SESSION_COOKIE_NAME: res_cookie},
    )
    assert notif_res.status_code == 200
    matching = [
        n for n in notif_res.json()["items"]
        if n["title"] == "Formatted Notification Check"
    ]
    assert len(matching) >= 1
    assert "<strong>" not in matching[0]["message"]
    assert "Monday" in matching[0]["message"]
