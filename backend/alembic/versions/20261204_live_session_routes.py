"""Add pause/resume and distance metadata to field sessions.

Revision ID: 20261204_live_routes
Revises: 20261202_brevo_otp
"""
from alembic import op
import sqlalchemy as sa


revision = "20261204_live_routes"
down_revision = "20261202_brevo_otp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE field_session_status ADD VALUE IF NOT EXISTS 'paused'")
    op.add_column("field_sessions", sa.Column("survey_id", sa.UUID(), nullable=True))
    op.add_column("field_sessions", sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("field_sessions", sa.Column("resumed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "field_sessions",
        sa.Column("paused_duration_seconds", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "field_sessions",
        sa.Column("total_distance_meters", sa.Float(), server_default="0", nullable=False),
    )
    op.add_column(
        "field_sessions",
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_foreign_key(
        "fk_field_sessions_survey_id_surveys",
        "field_sessions",
        "surveys",
        ["survey_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_field_sessions_survey_id", "field_sessions", ["survey_id"])
    op.execute(
        "UPDATE field_sessions fs SET survey_id = sa.survey_id "
        "FROM survey_assignments sa WHERE fs.assignment_id = sa.id AND fs.survey_id IS NULL"
    )
    op.execute(
        """WITH route_points AS (
               SELECT field_session_id, latitude, longitude,
                      lag(latitude) OVER (PARTITION BY field_session_id ORDER BY recorded_at, id) AS prev_lat,
                      lag(longitude) OVER (PARTITION BY field_session_id ORDER BY recorded_at, id) AS prev_lon
               FROM gps_location_history
           ), route_distances AS (
               SELECT field_session_id,
                      sum(2 * 6371000 * asin(sqrt(
                          power(sin(radians(latitude - prev_lat) / 2), 2) +
                          cos(radians(prev_lat)) * cos(radians(latitude)) *
                          power(sin(radians(longitude - prev_lon) / 2), 2)
                      ))) AS meters
               FROM route_points
               WHERE prev_lat IS NOT NULL AND prev_lon IS NOT NULL
               GROUP BY field_session_id
           )
           UPDATE field_sessions fs SET total_distance_meters = rd.meters
           FROM route_distances rd WHERE fs.id = rd.field_session_id"""
    )
    op.alter_column("field_sessions", "paused_duration_seconds", server_default=None)
    op.alter_column("field_sessions", "total_distance_meters", server_default=None)
    op.alter_column("field_sessions", "updated_at", server_default=None)
    op.create_index(
        "uq_field_sessions_one_open_per_surveyor",
        "field_sessions",
        ["surveyor_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('active', 'paused')"),
    )


def downgrade() -> None:
    op.drop_index("uq_field_sessions_one_open_per_surveyor", table_name="field_sessions")
    op.drop_index("ix_field_sessions_survey_id", table_name="field_sessions")
    op.drop_constraint("fk_field_sessions_survey_id_surveys", "field_sessions", type_="foreignkey")
    op.drop_column("field_sessions", "updated_at")
    op.drop_column("field_sessions", "total_distance_meters")
    op.drop_column("field_sessions", "paused_duration_seconds")
    op.drop_column("field_sessions", "resumed_at")
    op.drop_column("field_sessions", "paused_at")
    op.drop_column("field_sessions", "survey_id")
    # PostgreSQL enum values are intentionally retained: they cannot be safely removed
    # without rebuilding the type and invalidating sessions that may already be paused.
