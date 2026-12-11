"""Add draft and scheduled announcement publication."""

from alembic import op
import sqlalchemy as sa

revision = "0025_announcement_publication"
down_revision = "0024_points_reward_history"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("announcements") as batch:
        batch.add_column(sa.Column("publication_state", sa.String(12), nullable=False, server_default="PUBLISHED"))
        batch.add_column(sa.Column("scheduled_at", sa.DateTime(timezone=True)))
        batch.add_column(sa.Column("scheduled_by_id", sa.Integer()))
        batch.add_column(sa.Column("scheduled_by_name_snapshot", sa.String(150)))
        batch.add_column(sa.Column("schedule_review_reason", sa.String(250)))
        batch.create_foreign_key("fk_announcements_scheduled_by", "users", ["scheduled_by_id"], ["id"], ondelete="SET NULL")
        batch.create_check_constraint(
            "ck_announcements_publication_state",
            "publication_state IN ('DRAFT', 'SCHEDULED', 'PUBLISHED') AND "
            "(publication_state != 'SCHEDULED' OR scheduled_at IS NOT NULL)",
        )
        batch.create_index("ix_announcements_due_publication", ["publication_state", "is_active", "scheduled_at"])


def downgrade():
    if op.get_context().as_sql or op.get_bind().scalar(sa.text(
        "SELECT count(*) FROM announcements WHERE publication_state != 'PUBLISHED' OR scheduled_at IS NOT NULL"
    )):
        raise RuntimeError("Downgrade would expose unpublished announcements or discard scheduling history.")
    with op.batch_alter_table("announcements") as batch:
        batch.drop_index("ix_announcements_due_publication")
        batch.drop_constraint("ck_announcements_publication_state", type_="check")
        batch.drop_constraint("fk_announcements_scheduled_by", type_="foreignkey")
        for field in ("publication_state", "scheduled_at", "scheduled_by_id",
                      "scheduled_by_name_snapshot", "schedule_review_reason"):
            batch.drop_column(field)
