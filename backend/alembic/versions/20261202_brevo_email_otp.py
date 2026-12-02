"""Track failed email OTP attempts.

Revision ID: 20261202_brevo_otp
Revises: 20261202_asg_resp
"""
from alembic import op
import sqlalchemy as sa

revision = "20261202_brevo_otp"
down_revision = "20261202_asg_resp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "auth_tokens",
        sa.Column("verification_attempts", sa.Integer(), server_default="0", nullable=False),
    )
    op.alter_column("auth_tokens", "verification_attempts", server_default=None)


def downgrade() -> None:
    op.drop_column("auth_tokens", "verification_attempts")
