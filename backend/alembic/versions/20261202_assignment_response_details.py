"""Add assignment context and skipped response state.

Revision ID: 20261202_asg_resp
Revises: 77d69731c9cc
"""
from alembic import op
import sqlalchemy as sa

revision = "20261202_asg_resp"
down_revision = "77d69731c9cc"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("survey_assignments", sa.Column("assigned_area", sa.String(length=255), nullable=True))
    op.add_column("survey_assignments", sa.Column("instructions", sa.Text(), nullable=True))
    op.add_column("response_answers", sa.Column("is_skipped", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.alter_column("response_answers", "is_skipped", server_default=None)


def downgrade() -> None:
    op.drop_column("response_answers", "is_skipped")
    op.drop_column("survey_assignments", "instructions")
    op.drop_column("survey_assignments", "assigned_area")
