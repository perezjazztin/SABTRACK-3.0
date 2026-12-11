from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text

from app.core.database import Base
from app.core.security import UserRole
from app.modules.identity.models import User


def test_revision_backfills_names_only_from_matching_voucher_debits(monkeypatch):
    revision_path = Path(__file__).resolve().parents[1] / "alembic/versions/0024_points_corrections_reward_history.py"
    spec = spec_from_file_location("points_reward_revision", revision_path)
    revision = module_from_spec(spec)
    spec.loader.exec_module(revision)

    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        monkeypatch.setattr(revision, "op", Operations(MigrationContext.configure(connection)))
        revision.downgrade()
        connection.execute(User.__table__.insert().values(
            id=1, email="legacy@example.test", full_name="Legacy Resident",
            hashed_password="unused", role=UserRole.RESIDENT, is_active=True,
        ))
        connection.execute(text("""
            INSERT INTO reward_items (id, name, description, points_required, category, stock_quantity,
                                      is_active, is_demo_data, created_at)
            VALUES (1, 'Renamed catalog item', 'Demo', 200, 'GOODS', 0, false, true, CURRENT_TIMESTAMP)
        """))
        connection.execute(text("""
            INSERT INTO redemption_requests (resident_id, reward_id, points_spent, claim_code, status,
                                             is_demo_data, created_at)
            VALUES (1, 1, 150, 'ORIGINAL', 'PENDING', true, CURRENT_TIMESTAMP),
                   (1, 1, 90, 'UNKNOWN', 'FULFILLED', true, CURRENT_TIMESTAMP)
        """))
        connection.execute(text("""
            INSERT INTO points_ledger (resident_id, points, transaction_type, description, created_at)
            VALUES (1, -150, 'REWARD_REDEMPTION', 'Redeemed: Original Tote (Voucher: ORIGINAL)', CURRENT_TIMESTAMP),
                   (1, -100, 'REWARD_REDEMPTION', 'Redeemed: Unverified Name (Voucher: UNKNOWN)', CURRENT_TIMESTAMP)
        """))

        revision.upgrade()
        vouchers = connection.execute(text("""
            SELECT reward_name_snapshot, points_spent, status FROM redemption_requests ORDER BY id
        """)).all()
        assert vouchers == [("Original Tote", 150, "PENDING"), (None, 90, "FULFILLED")]
        assert connection.execute(text("SELECT is_active, is_available, archived_at FROM reward_items")).one() == (0, 1, None)
        assert connection.scalar(text("SELECT COUNT(*) FROM points_ledger")) == 2
    engine.dispose()
