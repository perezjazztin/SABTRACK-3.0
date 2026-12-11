"""Record points corrections and preserve reward redemption details."""

from alembic import op
import sqlalchemy as sa


revision = "0024_points_reward_history"
down_revision = "0023_account_lifecycle"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("points_ledger") as batch:
        batch.add_column(sa.Column("original_award_id", sa.Integer()))
        batch.add_column(sa.Column("correction_request_id", sa.Uuid()))
        batch.add_column(sa.Column("effective_award_before", sa.Integer()))
        batch.add_column(sa.Column("correction_reason", sa.Text()))
        batch.add_column(sa.Column("correction_actor_id", sa.Integer()))
        batch.add_column(sa.Column("correction_actor_name", sa.String(150)))
        batch.create_foreign_key(
            "fk_ledger_original_award", "points_ledger", ["original_award_id"], ["id"], ondelete="RESTRICT"
        )
        batch.create_foreign_key(
            "fk_ledger_correction_actor", "users", ["correction_actor_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_points_ledger_original_award_id", ["original_award_id"])
        batch.create_unique_constraint(
            "uq_ledger_award_correction_request", ["original_award_id", "correction_request_id"]
        )
    op.add_column("reward_items", sa.Column("is_available", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("reward_items", sa.Column("archived_at", sa.DateTime(timezone=True)))
    op.add_column("redemption_requests", sa.Column("reward_name_snapshot", sa.String(150)))
    # The original debit records the voucher and name together. Some legacy vouchers
    # lack this evidence, so leave their snapshots empty.
    op.execute("""
        WITH matches AS (
            SELECT r.id,
                   MIN(SUBSTR(l.description, 11, LENGTH(l.description) - LENGTH(r.claim_code) - 22)) AS name
            FROM redemption_requests r
            JOIN points_ledger l ON l.resident_id = r.resident_id
                AND l.transaction_type = 'REWARD_REDEMPTION'
                AND l.points = -r.points_spent
                AND SUBSTR(l.description, 1, 10) = 'Redeemed: '
                AND SUBSTR(l.description, LENGTH(l.description) - LENGTH(r.claim_code) - 11)
                    = ' (Voucher: ' || r.claim_code || ')'
                AND LENGTH(l.description) - LENGTH(r.claim_code) - 22 BETWEEN 1 AND 150
            GROUP BY r.id
            HAVING COUNT(*) = 1
        )
        UPDATE redemption_requests
        SET reward_name_snapshot = (SELECT name FROM matches WHERE matches.id = redemption_requests.id)
        WHERE id IN (SELECT id FROM matches)
    """)


def downgrade() -> None:
    # Older application versions cannot read committed correction transaction types.
    if not op.get_context().as_sql and op.get_bind().scalar(
        sa.text("SELECT COUNT(*) FROM points_ledger WHERE original_award_id IS NOT NULL")
    ):
        raise RuntimeError("The migration cannot be reversed after points corrections have been recorded.")
    op.drop_column("redemption_requests", "reward_name_snapshot")
    op.drop_column("reward_items", "archived_at")
    op.drop_column("reward_items", "is_available")
    with op.batch_alter_table("points_ledger") as batch:
        batch.drop_constraint("uq_ledger_award_correction_request", type_="unique")
        batch.drop_index("ix_points_ledger_original_award_id")
        batch.drop_constraint("fk_ledger_correction_actor", type_="foreignkey")
        batch.drop_constraint("fk_ledger_original_award", type_="foreignkey")
        for name in ("correction_actor_name", "correction_actor_id", "correction_reason",
                     "effective_award_before", "correction_request_id", "original_award_id"):
            batch.drop_column(name)
