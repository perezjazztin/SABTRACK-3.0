"""Add optional incident_location column to reports

Revision ID: 0021_report_incident_location
Revises: 0020_public_services
Create Date: 2026-12-12 03:10:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0021_report_incident_location"
down_revision: Union[str, Sequence[str], None] = "0020_public_services"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("reports", sa.Column("incident_location", sa.String(length=120), nullable=True))
    op.create_index("ix_reports_incident_location", "reports", ["incident_location"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_reports_incident_location", table_name="reports")
    op.drop_column("reports", "incident_location")
