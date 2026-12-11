import importlib.util
from pathlib import Path
from sqlalchemy import func, select

from app.modules.announcements.models import Announcement
from app.modules.areas.models import Area
from app.modules.gamification.models import ParticipationClaim, PointsLedger, TransactionType
from app.modules.identity.models import User
from app.modules.reports.demo_evidence import LEGACY_DEMO_PHOTO, backfill_demo_evidence
from app.modules.reports.models import Report, ReportCategory, ReportStatus
from app.modules.storage.models import StoredImage


def _load_script(name: str, filename: str):
    scripts_dir = Path(__file__).resolve().parents[3] / "scripts"
    spec = importlib.util.spec_from_file_location(name, str(scripts_dir / filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_seed_reports = _load_script("seed_reports_test", "seed-synthetic-reports.py")


def test_backfill_preserves_records_and_protects_shared_demo_evidence(client, db_session):
    owner = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    other = User(email="other-demo@sabtrack.test", full_name="Other Demo", hashed_password=owner.hashed_password)
    db_session.add(other)
    db_session.flush()

    reports = [
        Report(
            resident_id=resident_id, category=category, title="Existing demonstration report",
            description="Preserve this description", location_text="Existing area", photo_url=photo,
            is_demo_data=is_demo,
        )
        for resident_id, category, photo, is_demo in (
            (owner.id, ReportCategory.ILLEGAL_DUMPING, LEGACY_DEMO_PHOTO, True),
            (owner.id, ReportCategory.ILLEGAL_DUMPING, None, True),
            (owner.id, ReportCategory.OVERFLOWING_BIN, LEGACY_DEMO_PHOTO, True),
            (other.id, ReportCategory.ILLEGAL_DUMPING, LEGACY_DEMO_PHOTO, False),
            (other.id, ReportCategory.ILLEGAL_DUMPING, "/api/v1/uploads/existing.jpg", True),
        )
    ]
    db_session.add_all(reports)
    db_session.commit()
    original_updated_at = [report.updated_at for report in reports]
    assert sum(backfill_demo_evidence(db_session, dry_run=True).values()) == 3
    assert db_session.scalar(select(func.count()).select_from(StoredImage)) == 0
    assert sum(backfill_demo_evidence(db_session).values()) == 3
    db_session.commit()
    assert sum(backfill_demo_evidence(db_session).values()) == 0
    assert db_session.scalar(select(func.count()).select_from(StoredImage)) == 2
    assert [report.updated_at for report in reports] == original_updated_at
    assert reports[0].photo_url == reports[1].photo_url != reports[2].photo_url
    assert reports[3].photo_url == LEGACY_DEMO_PHOTO
    assert reports[4].photo_url == "/api/v1/uploads/existing.jpg"
    url = reports[0].photo_url

    assert client.get(url).status_code == 401
    for email in (owner.email, "staff@sabtrack.test", "admin@sabtrack.test"):
        assert client.post("/api/v1/auth/login", json={"email": email, "password": "TestSecretPassword123!"}).status_code == 200
        response = client.get(url)
        assert response.status_code == 200
        assert response.headers["content-type"] == "image/jpeg"
        assert response.headers["cache-control"] == "private, no-store"

    # A genuine report with a forged reference cannot grant access to sample evidence.
    reports[3].photo_url = url
    db_session.commit()
    login = client.post("/api/v1/auth/login", json={"email": other.email, "password": "TestSecretPassword123!"})
    assert login.status_code == 200
    assert client.get(url).status_code == 403
    forged = client.post("/api/v1/reports", headers={"X-CSRF-Token": login.json()["csrf_token"]}, json={
        "category": "ILLEGAL_DUMPING", "title": "Genuine report", "description": "A real report requires original evidence.",
        "incident_location": "General Luna St.", "location_text": "A curb", "photo_url": url,
    })
    assert forged.status_code == 422


def test_seed_demo_reproducible_idempotent_and_preserves_existing_records(db_session):
    # Pre-existing real user (seeded by conftest) + real report + manual ledger entry
    real_user = db_session.scalar(select(User).where(User.email == "resident@sabtrack.test"))
    assert real_user is not None

    real_area = Area(
        code="REAL_PUROK_1",
        name="Real Purok 1",
        description="Existing non-demo area",
        is_active=True,
        is_demo_data=False,
    )
    db_session.add(real_area)
    db_session.flush()

    real_report = Report(
        resident_id=real_user.id,
        category=ReportCategory.ILLEGAL_DUMPING,
        title="Existing Real Resident Report",
        description="Must remain untouched across demo seeding and cleanup.",
        location_text="Real Street Corner",
        area_id=real_area.id,
        status=ReportStatus.SUBMITTED,
        is_demo_data=False,
    )
    db_session.add(real_report)
    db_session.add(
        PointsLedger(
            resident_id=real_user.id,
            points=10,
            transaction_type=TransactionType.ARTICLE_READ_AWARD,
            description="Existing manual article award",
            task_key="article_read",
            task_source_id="article-ra-9003",
        )
    )
    db_session.commit()

    # Run 1 with fixed seed and fixed reference date
    res1 = _seed_reports.seed_synthetic_reports(
        trend="realistic",
        force=True,
        days=45,
        reports_target=120,
        seed=20261202,
        reference_date="2026-12-02",
        db_session=db_session,
    )
    assert res1["status"] == "success"
    assert res1["demo_reports"] == 120
    assert res1["real_reports"] == 1

    run1_snapshot = [
        (r.area_id, r.category.value, r.status.value, r.created_at.isoformat(), r.latitude, r.longitude)
        for r in db_session.scalars(
            select(Report).where(Report.is_demo_data == True).order_by(Report.created_at.asc(), Report.title.asc())
        ).all()
    ]

    # Run 2 with identical seed and reference date -> identical dataset & zero duplicates
    res2 = _seed_reports.seed_synthetic_reports(
        trend="realistic",
        force=True,
        days=45,
        reports_target=120,
        seed=20261202,
        reference_date="2026-12-02",
        db_session=db_session,
    )
    assert res2["demo_reports"] == 120
    run2_snapshot = [
        (r.area_id, r.category.value, r.status.value, r.created_at.isoformat(), r.latitude, r.longitude)
        for r in db_session.scalars(
            select(Report).where(Report.is_demo_data == True).order_by(Report.created_at.asc(), Report.title.asc())
        ).all()
    ]
    assert run1_snapshot == run2_snapshot

    # Verify --no-force skips cleanly without duplicating
    res_skip = _seed_reports.seed_synthetic_reports(
        trend="realistic",
        force=False,
        days=45,
        reports_target=120,
        seed=20261202,
        reference_date="2026-12-02",
        db_session=db_session,
    )
    assert res_skip["status"] == "skipped"
    assert db_session.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True)) == 120

    # Verify all 3 primary role accounts exist
    for email in _seed_reports.CORE_DEMO_EMAILS.values():
        assert db_session.scalar(select(User).where(User.email == email)) is not None

    # Verify cleanup removes synthetic data while preserving real accounts & records
    _seed_reports.cleanup_synthetic_data(db_session, remove_example_users=True, dry_run=False)
    assert db_session.scalar(select(func.count(Report.id)).where(Report.is_demo_data == True)) == 0
    assert db_session.scalar(select(func.count(Report.id)).where(Report.is_demo_data == False)) == 1
    assert db_session.scalar(select(func.count(ParticipationClaim.id)).where(ParticipationClaim.is_demo_data == True)) == 0
    assert db_session.scalar(select(func.count(Announcement.id)).where(Announcement.is_demo_data == True)) == 0
    assert db_session.scalar(select(User).where(User.email == "resident@sabtrack.test")) is not None
    assert db_session.scalar(select(Area).where(Area.code == "REAL_PUROK_1")) is not None
    assert db_session.scalar(select(PointsLedger).where(PointsLedger.resident_id == real_user.id)) is not None
