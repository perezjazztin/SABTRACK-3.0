"""create user_notifications table

Revision ID: 0015_user_notifications
Revises: 0014_identity_verification
Create Date: 2026-12-02 01:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0015_user_notifications"
down_revision: Union[str, None] = "0014_identity_verification"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "user_notifications",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("recipient_id", sa.Integer(), nullable=False),
        sa.Column("module", sa.String(length=40), nullable=False),
        sa.Column("sub_key", sa.String(length=60), nullable=True),
        sa.Column("event_type", sa.String(length=60), nullable=False),
        sa.Column("entity_type", sa.String(length=40), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=False),
        sa.Column("dedup_key", sa.String(length=140), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["recipient_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("recipient_id", "dedup_key", name="uq_user_notifications_recipient_dedup"),
    )
    op.create_index(op.f("ix_user_notifications_recipient_id"), "user_notifications", ["recipient_id"], unique=False)
    op.create_index(op.f("ix_user_notifications_module"), "user_notifications", ["module"], unique=False)
    op.create_index(op.f("ix_user_notifications_sub_key"), "user_notifications", ["sub_key"], unique=False)
    op.create_index(op.f("ix_user_notifications_entity_type"), "user_notifications", ["entity_type"], unique=False)
    op.create_index(op.f("ix_user_notifications_entity_id"), "user_notifications", ["entity_id"], unique=False)
    op.create_index(op.f("ix_user_notifications_is_read"), "user_notifications", ["is_read"], unique=False)
    op.create_index(op.f("ix_user_notifications_created_at"), "user_notifications", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_user_notifications_created_at"), table_name="user_notifications")
    op.drop_index(op.f("ix_user_notifications_is_read"), table_name="user_notifications")
    op.drop_index(op.f("ix_user_notifications_entity_id"), table_name="user_notifications")
    op.drop_index(op.f("ix_user_notifications_entity_type"), table_name="user_notifications")
    op.drop_index(op.f("ix_user_notifications_sub_key"), table_name="user_notifications")
    op.drop_index(op.f("ix_user_notifications_module"), table_name="user_notifications")
    op.drop_index(op.f("ix_user_notifications_recipient_id"), table_name="user_notifications")
    op.drop_table("user_notifications")
