from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.core.security import UserRole
from app.modules.gamification.models import PointsLedger, RedemptionRequest, RewardItem, TransactionType
from app.modules.gamification.schemas import AwardCorrectionPayload
from app.modules.gamification.service import correct_award, redeem_reward
from app.modules.identity.models import User


@pytest.mark.parametrize("race", ["duplicate", "competing", "revoke_and_redeem", "last_stock", "same_balance"])
def test_concurrent_points_and_reward_writes(tmp_path, race):
    engine = create_engine(f"sqlite:///{(tmp_path / 'points-race.db').as_posix()}")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        admin = User(email="race-admin@example.test", full_name="Concurrency Admin",
                     role=UserRole.BARANGAY_ADMIN, hashed_password="unused")
        residents = [
            User(email=f"resident-{i}@example.test", full_name=f"Resident {i}",
                 role=UserRole.RESIDENT, hashed_password="unused") for i in (1, 2)
        ]
        rewards = [
            RewardItem(name=f"Reward {i}", description="Concurrency voucher", stock_quantity=1, points_required=80)
            for i in (1, 2)
        ]
        db.add_all([admin, *residents, *rewards])
        db.flush()
        awards = [
            PointsLedger(resident_id=resident.id, points=100, description="Concurrency award",
                         transaction_type=TransactionType.CIVIC_BONUS)
            for resident in residents
        ]
        db.add_all(awards)
        db.flush()
        admin_id, award_id = admin.id, awards[0].id
        resident_ids, reward_ids = [row.id for row in residents], [row.id for row in rewards]
        db.commit()

    barrier = Barrier(2)
    request_id = uuid4()

    def mutate(worker):
        with Session(engine) as db:
            barrier.wait(timeout=10)
            try:
                if race in ("duplicate", "competing") or (race == "revoke_and_redeem" and worker == 0):
                    payload = AwardCorrectionPayload(
                        action="revoke" if race == "revoke_and_redeem" else "adjust",
                        corrected_entitlement=None if race == "revoke_and_redeem" else 50 + (worker * 20 if race == "competing" else 0),
                        reason="Concurrency test", expected_correction_id=None,
                        request_id=uuid4() if race == "competing" else request_id,
                    )
                    result, created = correct_award(db, award_id, db.get(User, admin_id), payload)
                    return "correction", result.id, created
                result = redeem_reward(
                    db, resident_ids[worker if race == "last_stock" else 0],
                    reward_ids[worker if race == "same_balance" else 0],
                )
                return "redemption", result.id, True
            except ValueError:
                return "rejected", None, False

    with ThreadPoolExecutor(max_workers=2) as workers:
        outcomes = list(workers.map(mutate, (0, 1)))

    assert sum(created for _, _, created in outcomes) == 1
    if race == "duplicate":
        assert outcomes[0][:2] == outcomes[1][:2]
    else:
        assert sum(kind == "rejected" for kind, _, _ in outcomes) == 1
    with Session(engine) as db:
        balances = db.scalars(select(func.sum(PointsLedger.points)).group_by(PointsLedger.resident_id)).all()
        assert min(balances) >= 0
        corrections = db.scalar(select(func.count(PointsLedger.id)).where(PointsLedger.original_award_id == award_id))
        redemptions = db.scalar(select(func.count(RedemptionRequest.id)))
        assert corrections + redemptions == 1
        assert db.scalar(select(func.sum(RewardItem.stock_quantity))) == 2 - redemptions
    engine.dispose()
