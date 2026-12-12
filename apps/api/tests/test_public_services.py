from datetime import datetime
from unittest.mock import Mock

import pytest
from sqlalchemy import func, select

from app.modules.areas.models import Area
from app.modules.notifications.models import UserNotification
from app.modules.notifications.service import email_service


PUBLIC = "/api/v1/public"
ANNOUNCEMENTS = "/api/v1/announcements"
SCHEDULES = "/api/v1/schedules"


def sign_in(client, role):
    result = client.post("/api/v1/auth/login", json={
        "email": f"{role}@sabtrack.test",
        "password": "TestSecretPassword123!",
    })
    assert result.status_code == 200
    return {"x-csrf-token": result.json()["csrf_token"]}


@pytest.mark.parametrize("path", [ANNOUNCEMENTS, ANNOUNCEMENTS + "?active_only=false", SCHEDULES,
                                  SCHEDULES + "/advisories", SCHEDULES + "/areas"])
def test_guest_cannot_bypass_the_scoped_public_responses(client, path):
    assert client.get(path).status_code == 401


def test_public_announcement_visibility_and_details(client, db_session, monkeypatch):
    staff = sign_in(client, "staff")
    payload = {
        "title": "Community cleanup on Saturday",
        "content": "Meet at the barangay hall for cleanup supplies and instructions.",
        "category": "CLEANUP_DRIVE",
        "is_pinned": True,
    }
    public_post = client.post(ANNOUNCEMENTS, json={**payload, "is_public": True}, headers=staff)
    private_post = client.post(ANNOUNCEMENTS, json=payload, headers=staff)
    assert public_post.status_code == private_post.status_code == 201
    public_id = public_post.json()["id"]
    private_id = private_post.json()["id"]
    detail = f"{PUBLIC}/announcements/{public_id}"
    private_detail = f"{PUBLIC}/announcements/{private_id}"
    visibility = f"{ANNOUNCEMENTS}/{public_id}/public-visibility"
    client.cookies.clear()

    feed = client.get(f"{PUBLIC}/announcements?active_only=false&is_public=false")
    assert feed.status_code == 200
    assert feed.headers["cache-control"] == "no-store"
    assert len(feed.json()) == 1
    item = feed.json()[0]
    assert set(item) == {"id", "title", "content", "category", "is_pinned", "published_by", "created_at", "published_at"}
    assert item["published_at"] == public_post.json()["published_at"]
    assert item["id"] == public_id
    assert item["published_by"] == "Barangay Sabang"
    assert datetime.fromisoformat(item["created_at"]).tzinfo is not None
    assert client.get(detail).json() == item
    assert client.get(private_detail).status_code == 404
    assert client.get(f"{PUBLIC}/announcements/99999").json() == client.get(private_detail).json()
    assert client.post(f"{PUBLIC}/announcements", json=payload).status_code == 405
    assert client.patch(visibility, json={"is_public": False}).status_code == 401

    resident = sign_in(client, "resident")
    assert client.get(ANNOUNCEMENTS).json()["total"] == 2
    assert client.get(ANNOUNCEMENTS + "?active_only=false").status_code == 403
    assert client.patch(visibility, json={"is_public": False}, headers=resident).status_code == 403

    staff = sign_in(client, "staff")
    send_broadcast = Mock()
    monkeypatch.setattr(email_service, "send_announcement_broadcast", send_broadcast)
    notification_count = select(func.count()).select_from(UserNotification)
    count_before_toggle = db_session.scalar(notification_count)
    assert client.patch(visibility, json={"is_public": False}).status_code == 403
    assert client.patch(visibility, json={"is_public": False}, headers=staff).status_code == 200
    assert client.get(f"{PUBLIC}/announcements").json() == []
    withdrawn = client.get(detail)
    assert withdrawn.status_code == 404
    assert withdrawn.headers["cache-control"] == "no-store"

    assert client.patch(visibility, json={"is_public": True}, headers=staff).status_code == 200
    assert client.get(detail).status_code == 200
    assert db_session.scalar(notification_count) == count_before_toggle
    send_broadcast.assert_not_called()
    assert client.delete(f"{ANNOUNCEMENTS}/{public_id}", headers=staff).status_code == 200
    client.cookies.clear()
    assert client.get(detail).status_code == 404
    assert client.get(f"{PUBLIC}/announcements").json() == []


def test_public_collection_data_tracks_management_records(client, db_session):
    area = Area(name="Purok 1", code="P1", is_active=True)
    inactive_area = Area(name="Inactive", code="P2", is_active=False)
    db_session.add_all([area, inactive_area])
    db_session.commit()
    admin = sign_in(client, "admin")
    schedule = {
        "area_id": area.id,
        "day_of_week": "MONDAY",
        "waste_type": "RECYCLABLE",
        "start_time": "06:00 AM",
        "end_time": "09:00 AM",
        "notes": "Internal routing information",
    }
    result = client.post(SCHEDULES, json={**schedule, "is_public": False}, headers=admin)
    assert result.status_code == 201
    schedule_id = result.json()["id"]
    schedule_path = f"{SCHEDULES}/{schedule_id}"
    assert client.post(SCHEDULES, json={**schedule, "area_id": inactive_area.id, "is_public": True}, headers=admin).status_code == 201
    advisory = {
        "title": "Holiday pickup suspended",
        "message": "Collection resumes on the next scheduled day.",
        "advisory_type": "HOLIDAY_SUSPENSION",
        "effective_date": "December 25, 2026",
    }
    result = client.post(SCHEDULES + "/advisories", json=advisory, headers=admin)
    assert result.status_code == 201
    advisory_path = f"{SCHEDULES}/advisories/{result.json()['id']}"
    visibility = advisory_path + "/public-visibility"
    public_path = f"{PUBLIC}/collection-schedules"
    assert client.get(public_path).json() == {"schedules": [], "advisories": []}
    updates = select(func.count()).select_from(UserNotification).where(
        UserNotification.entity_type == "schedule",
        UserNotification.entity_id == str(schedule_id),
        UserNotification.event_type == "SCHEDULE_UPDATED",
    )
    # The management form sends the entire schedule on save, even for visibility-only changes.
    assert client.put(schedule_path, json={**schedule, "is_public": True}, headers=admin).status_code == 200
    assert db_session.scalar(updates) == 0
    assert client.put(schedule_path, json={"is_public": True, "start_time": "07:00 AM"}, headers=admin).status_code == 200
    assert db_session.scalar(updates) > 0
    assert client.patch(visibility, json={"is_public": True}, headers=admin).status_code == 200
    client.cookies.clear()

    feed = client.get(public_path)
    assert feed.headers["cache-control"] == "no-store"
    data = feed.json()
    assert data["schedules"] == [{
        "id": schedule_id, "area_id": area.id, "area_name": "Purok 1",
        "day_of_week": "MONDAY", "waste_type": "RECYCLABLE",
        "start_time": "07:00 AM", "end_time": "09:00 AM",
    }]
    assert len(data["advisories"]) == 1
    assert {k: v for k, v in data["advisories"][0].items() if k != "id"} == {
        **advisory, "area_id": None, "area_name": None,
    }
    assert client.put(schedule_path, json={"is_public": False}).status_code == 401
    assert client.patch(visibility, json={"is_public": False}).status_code == 401
    assert client.post(public_path, json=schedule).status_code == 405

    admin = sign_in(client, "admin")
    assert client.delete(schedule_path, headers=admin).status_code == 200
    assert client.delete(advisory_path, headers=admin).status_code == 200
    assert client.get(public_path).json() == {"schedules": [], "advisories": []}


def test_new_regular_schedule_defaults_to_public_and_allows_private_opt_out(client, db_session):
    area = Area(name="Demo service area", code="DEMO", is_active=True)
    db_session.add(area)
    db_session.commit()
    admin = sign_in(client, "admin")
    payload = {
        "area_id": area.id,
        "day_of_week": "MONDAY",
        "waste_type": "RECYCLABLE",
        "start_time": "07:00 AM",
        "end_time": "09:00 AM",
    }
    public = client.post(SCHEDULES, json=payload, headers=admin)
    private = client.post(SCHEDULES, json={**payload, "day_of_week": "TUESDAY", "is_public": False}, headers=admin)
    assert public.status_code == private.status_code == 201
    assert public.json()["is_public"] is True
    assert private.json()["is_public"] is False
    client.cookies.clear()
    feed = client.get(f"{PUBLIC}/collection-schedules")
    assert feed.status_code == 200
    assert [item["id"] for item in feed.json()["schedules"]] == [public.json()["id"]]


def test_community_stats_count_active_areas_and_public_waste_types(client, db_session):
    from app.modules.identity.models import User
    from app.modules.schedules.models import Schedule

    def stats():
        response = client.get(f"{PUBLIC}/community-stats")
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        return response.json()

    assert stats() == {"service_areas": 0, "resident_accounts": 1, "waste_types": 0}
    area = Area(name="Test zone", code="TEST")
    db_session.add(area)
    db_session.commit()
    assert stats() == {"service_areas": 1, "resident_accounts": 1, "waste_types": 0}
    for day, kind, visible in [
        ("MONDAY", "RECYCLABLE", True), ("FRIDAY", "RECYCLABLE", True),
        ("SATURDAY", "BIODEGRADABLE", False),
    ]:
        db_session.add(Schedule(area_id=area.id, day_of_week=day, waste_type=kind,
                                is_public=visible, start_time="06:00 AM", end_time="09:00 AM"))
    db_session.commit()
    assert stats() == {"service_areas": 1, "resident_accounts": 1, "waste_types": 1}
    area.is_active = False
    db_session.scalar(select(User).where(User.email == "resident@sabtrack.test")).is_archived = True
    db_session.commit()
    assert stats() == {"service_areas": 0, "resident_accounts": 0, "waste_types": 0}
