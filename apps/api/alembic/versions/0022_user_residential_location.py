"""Add optional residential_location column to users

Revision ID: 0022_user_residential_location
Revises: 0021_report_incident_location
Create Date: 2026-12-12 03:45:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0022_user_residential_location"
down_revision: Union[str, Sequence[str], None] = "0021_report_incident_location"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("residential_location", sa.String(length=120), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "residential_location")
