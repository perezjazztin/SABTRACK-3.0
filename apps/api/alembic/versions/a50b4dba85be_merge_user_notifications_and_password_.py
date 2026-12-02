"""merge user notifications and password reset tokens

Revision ID: a50b4dba85be
Revises: 0015_user_notifications, 0016_password_reset_tokens
Create Date: 2026-12-02 07:26:35.945286

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a50b4dba85be'
down_revision: Union[str, None] = ('0015_user_notifications', '0016_password_reset_tokens')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
