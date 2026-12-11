"""Add account lifecycle archiving/restoration, announcement creator attribution, and protective foreign keys.

Revision ID: 0023_account_lifecycle_and_attribution
Revises: 0022_user_residential_location
Create Date: 2026-12-12 05:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0023_account_lifecycle"
down_revision: Union[str, Sequence[str], None] = "0022_user_residential_location"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _replace_user_fk(
    table_name: str,
    column_name: str,
    new_fk_name: str,
    ondelete: str,
    nullable: bool | None = None,
) -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_fks = [
        fk
        for fk in inspector.get_foreign_keys(table_name)
        if fk.get("constrained_columns") == [column_name]
        and fk.get("referred_table") == "users"
    ]
    with op.batch_alter_table(table_name) as batch:
        for fk in existing_fks:
            fk_name = fk.get("name")
            if fk_name:
                batch.drop_constraint(fk_name, type_="foreignkey")
        if nullable is not None:
            batch.alter_column(column_name, existing_type=sa.Integer(), nullable=nullable)
        batch.create_foreign_key(
            new_fk_name,
            "users",
            [column_name],
            ["id"],
            ondelete=ondelete,
        )


def upgrade() -> None:
    # 1. Account lifecycle metadata on users
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch.add_column(sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("archived_by_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("archive_reason", sa.Text(), nullable=True))
        batch.add_column(sa.Column("restored_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("restored_by_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("restore_reason", sa.Text(), nullable=True))
        batch.create_index("ix_users_is_archived", ["is_archived"], unique=False)
        batch.create_foreign_key(
            "fk_users_archived_by_id", "users", ["archived_by_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_foreign_key(
            "fk_users_restored_by_id", "users", ["restored_by_id"], ["id"], ondelete="SET NULL"
        )

    # 2. Announcement creator/editor attribution and archival columns
    with op.batch_alter_table("announcements") as batch:
        batch.add_column(sa.Column("creator_name_snapshot", sa.String(length=150), nullable=True))
        batch.add_column(sa.Column("creator_role_snapshot", sa.String(length=50), nullable=True))
        batch.add_column(sa.Column("last_editor_id", sa.Integer(), nullable=True))
        batch.add_column(
            sa.Column("last_editor_name_snapshot", sa.String(length=150), nullable=True)
        )
        batch.add_column(
            sa.Column("last_editor_role_snapshot", sa.String(length=50), nullable=True)
        )
        batch.add_column(sa.Column("published_by_id", sa.Integer(), nullable=True))
        batch.add_column(
            sa.Column("published_by_name_snapshot", sa.String(length=150), nullable=True)
        )
        batch.add_column(sa.Column("published_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("archived_by_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("archive_reason", sa.Text(), nullable=True))
        batch.create_foreign_key(
            "fk_announcements_last_editor_id",
            "users",
            ["last_editor_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_foreign_key(
            "fk_announcements_published_by_id",
            "users",
            ["published_by_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_foreign_key(
            "fk_announcements_archived_by_id",
            "users",
            ["archived_by_id"],
            ["id"],
            ondelete="SET NULL",
        )

    _replace_user_fk(
        "announcements",
        "author_id",
        "fk_announcements_author_id_set_null",
        ondelete="SET NULL",
        nullable=True,
    )

    # Backfill creator snapshots from verified existing author user records only
    bind = op.get_bind()
    bind.execute(
        sa.text(
            """
            UPDATE announcements
            SET
                creator_name_snapshot = COALESCE(
                    creator_name_snapshot,
                    (SELECT users.full_name FROM users WHERE users.id = announcements.author_id)
                ),
                creator_role_snapshot = COALESCE(
                    creator_role_snapshot,
                    (SELECT users.role FROM users WHERE users.id = announcements.author_id)
                ),
                published_by_id = COALESCE(published_by_id, author_id),
                published_by_name_snapshot = COALESCE(
                    published_by_name_snapshot,
                    (SELECT users.full_name FROM users WHERE users.id = announcements.author_id)
                ),
                published_at = COALESCE(published_at, created_at)
            WHERE author_id IS NOT NULL
            """
        )
    )

    # 3. Replace CASCADE on historical/operational foreign keys to prevent unintended data loss
    _replace_user_fk("reports", "resident_id", "fk_reports_resident_id_restrict", ondelete="RESTRICT")
    _replace_user_fk(
        "report_status_history",
        "changed_by_user_id",
        "fk_report_status_history_changed_by_set_null",
        ondelete="SET NULL",
        nullable=True,
    )
    _replace_user_fk(
        "schedule_advisories",
        "created_by_id",
        "fk_schedule_advisories_created_by_set_null",
        ondelete="SET NULL",
        nullable=True,
    )
    _replace_user_fk(
        "participation_claims",
        "resident_id",
        "fk_participation_claims_resident_id_restrict",
        ondelete="RESTRICT",
    )
    _replace_user_fk(
        "points_ledger",
        "resident_id",
        "fk_points_ledger_resident_id_restrict",
        ondelete="RESTRICT",
    )
    _replace_user_fk(
        "article_read_awards",
        "resident_id",
        "fk_article_read_awards_resident_id_restrict",
        ondelete="RESTRICT",
    )
    _replace_user_fk(
        "redemption_requests",
        "resident_id",
        "fk_redemption_requests_resident_id_restrict",
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    _replace_user_fk(
        "redemption_requests",
        "resident_id",
        "redemption_requests_resident_id_fkey",
        ondelete="CASCADE",
    )
    _replace_user_fk(
        "article_read_awards",
        "resident_id",
        "article_read_awards_resident_id_fkey",
        ondelete="CASCADE",
    )
    _replace_user_fk(
        "points_ledger",
        "resident_id",
        "points_ledger_resident_id_fkey",
        ondelete="CASCADE",
    )
    _replace_user_fk(
        "participation_claims",
        "resident_id",
        "participation_claims_resident_id_fkey",
        ondelete="CASCADE",
    )
    _replace_user_fk(
        "schedule_advisories",
        "created_by_id",
        "schedule_advisories_created_by_id_fkey",
        ondelete="CASCADE",
        nullable=False,
    )
    _replace_user_fk(
        "report_status_history",
        "changed_by_user_id",
        "report_status_history_changed_by_user_id_fkey",
        ondelete="CASCADE",
        nullable=False,
    )
    _replace_user_fk("reports", "resident_id", "reports_resident_id_fkey", ondelete="CASCADE")

    _replace_user_fk(
        "announcements",
        "author_id",
        "announcements_author_id_fkey",
        ondelete="CASCADE",
        nullable=False,
    )
    with op.batch_alter_table("announcements") as batch:
        batch.drop_constraint("fk_announcements_archived_by_id", type_="foreignkey")
        batch.drop_constraint("fk_announcements_published_by_id", type_="foreignkey")
        batch.drop_constraint("fk_announcements_last_editor_id", type_="foreignkey")
        for col in (
            "archive_reason",
            "archived_by_id",
            "archived_at",
            "published_at",
            "published_by_name_snapshot",
            "published_by_id",
            "last_editor_role_snapshot",
            "last_editor_name_snapshot",
            "last_editor_id",
            "creator_role_snapshot",
            "creator_name_snapshot",
        ):
            batch.drop_column(col)

    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("fk_users_restored_by_id", type_="foreignkey")
        batch.drop_constraint("fk_users_archived_by_id", type_="foreignkey")
        batch.drop_index("ix_users_is_archived")
        for col in (
            "restore_reason",
            "restored_by_id",
            "restored_at",
            "archive_reason",
            "archived_by_id",
            "archived_at",
            "is_archived",
        ):
            batch.drop_column(col)
