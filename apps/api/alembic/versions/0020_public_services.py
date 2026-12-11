"""Add explicit public visibility to existing community records."""

from alembic import op
import sqlalchemy as sa

revision = "0020_public_services"
down_revision = "0019_report_lifecycle"
branch_labels = None
depends_on = None

TABLES = ("announcements", "schedules", "schedule_advisories")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_column(table, "is_public")
