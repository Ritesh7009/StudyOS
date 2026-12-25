"""Initial StudyOS schema including LMS expansion tables.

Revision ID: 0001_studyos_lms
Revises:
Create Date: 2026-12-25
"""
from __future__ import annotations

from alembic import op
from app.models import Base

revision = "0001_studyos_lms"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
