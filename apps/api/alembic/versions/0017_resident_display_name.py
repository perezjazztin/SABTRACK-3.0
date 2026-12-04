"""Add an optional resident leaderboard display name."""

import sqlalchemy as sa
from alembic import op


revision = "0017_resident_display_name"
down_revision = "a50b4dba85be"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("display_name", sa.String(32), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "display_name")
