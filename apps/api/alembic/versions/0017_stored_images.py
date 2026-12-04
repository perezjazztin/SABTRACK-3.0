"""Store private image payloads across serverless requests."""

import sqlalchemy as sa
from alembic import op

revision = "0017_stored_images"
down_revision = "a50b4dba85be"


def upgrade():
    op.create_table(
        "stored_images",
        sa.Column("key", sa.String(150), primary_key=True),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_stored_images_expires_at", "stored_images", ["expires_at"])
    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE stored_images ENABLE ROW LEVEL SECURITY")


def downgrade():
    op.drop_table("stored_images")
