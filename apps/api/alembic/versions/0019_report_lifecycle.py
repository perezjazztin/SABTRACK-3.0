"""Store report disposition and identify lifecycle audit entries."""

from alembic import op
import sqlalchemy as sa

revision = "0019_report_lifecycle"
down_revision = "0018_merge_display_name_images"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("reports") as batch:
        batch.add_column(sa.Column("disposition", sa.String(20), nullable=True))
        batch.add_column(sa.Column("disposition_reason", sa.String(40), nullable=True))
        batch.add_column(sa.Column("disposition_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("duplicate_of_id", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_reports_duplicate_of", "reports", ["duplicate_of_id"], ["id"], ondelete="SET NULL")
    op.add_column("report_status_history", sa.Column("action", sa.String(20), nullable=True))


def downgrade() -> None:
    op.drop_column("report_status_history", "action")
    with op.batch_alter_table("reports") as batch:
        batch.drop_constraint("fk_reports_duplicate_of", type_="foreignkey")
        for column in ("duplicate_of_id", "disposition_at", "disposition_reason", "disposition"):
            batch.drop_column(column)
