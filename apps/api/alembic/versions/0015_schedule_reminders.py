"""create schedule_notification_subscriptions table

Revision ID: 0015_schedule_reminders
Revises: 0014_identity_verification
Create Date: 2026-12-01 10:36:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0015_schedule_reminders"
down_revision: Union[str, None] = "0014_identity_verification"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "schedule_notification_subscriptions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("schedule_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("recipient_email", sa.String(length=255), nullable=False),
        sa.Column("resident_name", sa.String(length=150), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_day_before_sent_for_date", sa.Date(), nullable=True),
        sa.Column("last_on_day_sent_for_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["schedule_id"], ["schedules.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("schedule_id", "recipient_email", name="uq_schedule_notif_sub_schedule_email"),
    )
    op.create_index(op.f("ix_schedule_notification_subscriptions_schedule_id"), "schedule_notification_subscriptions", ["schedule_id"], unique=False)
    op.create_index(op.f("ix_schedule_notification_subscriptions_user_id"), "schedule_notification_subscriptions", ["user_id"], unique=False)
    op.create_index(op.f("ix_schedule_notification_subscriptions_recipient_email"), "schedule_notification_subscriptions", ["recipient_email"], unique=False)
    op.create_index(op.f("ix_schedule_notification_subscriptions_is_active"), "schedule_notification_subscriptions", ["is_active"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_schedule_notification_subscriptions_is_active"), table_name="schedule_notification_subscriptions")
    op.drop_index(op.f("ix_schedule_notification_subscriptions_recipient_email"), table_name="schedule_notification_subscriptions")
    op.drop_index(op.f("ix_schedule_notification_subscriptions_user_id"), table_name="schedule_notification_subscriptions")
    op.drop_index(op.f("ix_schedule_notification_subscriptions_schedule_id"), table_name="schedule_notification_subscriptions")
    op.drop_table("schedule_notification_subscriptions")
