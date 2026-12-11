from datetime import datetime, timezone

from sqlalchemy import select

from app.modules.announcements.models import Announcement
from app.modules.identity.models import User
from app.modules.reports.models import Report, ReportStatus


def sign_in(client, role):
    result = client.post("/api/v1/auth/login", json={
        "email": f"{role}@sabtrack.test",
        "password": "TestSecretPassword123!",
    })
    assert result.status_code == 200


def test_report_pages_search_priority_counts_and_ownership(client, db_session):
    resident = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    admin = db_session.scalar(select(User).where(User.email == "admin@sabtrack.test"))
    tied_date = datetime(2026, 11, 1, tzinfo=timezone.utc)
    rows = [
        Report(
            resident_id=resident.id if i < 6 else admin.id,
            title="Unique 100% collection issue" if i == 0 else f"Collection issue {i}",
            category="UNCOLLECTED_GARBAGE",
            description="Collected from the documented curb area.",
            location_text="Purok 1",
            status=ReportStatus.SUBMITTED if i < 13 else ReportStatus.RESOLVED,
            created_at=tied_date,
        )
        for i in range(23)
    ]
    db_session.add_all(rows)
    db_session.flush()
    ids = [row.id for row in rows]
    db_session.commit()

    sign_in(client, "admin")
    seen = []
    for page, expected_length in [(1, 10), (2, 10), (3, 3)]:
        result = client.get(f"/api/v1/reports?page={page}&page_size=10&sort=urgent").json()
        assert result["total"] == 23
        assert result["status_counts"] == {"SUBMITTED": 13, "RESOLVED": 10}
        assert result["pagination"]["page"] == page
        assert result["pagination"]["total_pages"] == 3
        assert len(result["items"]) == expected_length
        seen.extend(item["id"] for item in result["items"])
    assert seen == ids[:13][::-1] + ids[13:][::-1]

    result = client.get("/api/v1/reports", params={"page": 9, "page_size": 10, "search": "100%"}).json()
    assert [item["id"] for item in result["items"]] == [ids[0]]
    assert result["pagination"]["page"] == 1
    assert result["pagination"]["total"] == 1
    assert result["status_counts"]["SUBMITTED"] == 13
    assert client.get("/api/v1/reports?page=0").status_code == 422
    assert client.get("/api/v1/reports?page_size=51").status_code == 422
    assert client.get("/api/v1/reports?sort=unrecognized").status_code == 422

    sign_in(client, "resident")
    result = client.get("/api/v1/reports/my?page=1&page_size=2").json()
    assert result["total"] == 6
    assert result["status_counts"] == {"SUBMITTED": 6}
    assert [item["id"] for item in result["items"]] == ids[4:6][::-1]
    assert client.get("/api/v1/reports?page=1").status_code == 403

    sign_in(client, "staff")
    assert client.get("/api/v1/reports?scope=inactive&page=1").status_code == 403


def test_public_announcement_totals_exclude_ineligible_records(client, db_session):
    author = db_session.scalar(select(User).where(User.email == "staff@sabtrack.test"))
    rows = [
        Announcement(
            author_id=author.id,
            title=f"Community notice {i}",
            content="Published information for the community.",
            is_public=i != 3,
            is_active=i != 4,
            is_pinned=i == 0,
        )
        for i in range(5)
    ]
    db_session.add_all(rows)
    db_session.flush()
    ids = [record.id for record in rows]
    db_session.commit()

    path = "/api/v1/public/announcements"
    first = client.get(f"{path}?page=1&page_size=2").json()
    last = client.get(f"{path}?page=2&page_size=2").json()
    assert first["total"] == last["total"] == 3
    visible_ids = [item["id"] for page in (first, last) for item in page["items"]]
    assert visible_ids[0] == ids[0]
    assert set(visible_ids) == set(ids[:3])
    assert len(visible_ids) == 3
    assert "author_id" not in first["items"][0]
    for hidden in ids[3:]:
        assert client.get(f"{path}/{hidden}").status_code == 404
    assert client.get(f"{path}?page=100&search=missing").json()["pagination"]["total_pages"] == 0


def test_user_directory_totals_and_aggregate_counts(client):
    assert client.get("/api/v1/users?page=1&page_size=1").status_code == 401
    sign_in(client, "admin")
    result = client.get("/api/v1/users?page=2&page_size=1").json()
    assert len(result["items"]) == 1
    assert result["total"] == 3
    assert result["counts"] == {"residents": 1, "personnel": 2, "deactivated": 0, "archived": 0}
    assert result["pagination"]["has_previous"] and result["pagination"]["has_next"]
