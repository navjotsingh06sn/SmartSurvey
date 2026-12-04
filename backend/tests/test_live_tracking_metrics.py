from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.models.operations import FieldSessionStatus
from app.routers.field_sessions import _duration_seconds
from app.routers.live_tracking import distance_between_coordinates, should_store_route_point


def test_distance_between_coordinates_returns_meters():
    # Chandigarh coordinates roughly 111 meters apart in latitude.
    meters = distance_between_coordinates(30.7400, 76.7824, 30.7410, 76.7824)
    assert 110 <= meters <= 112


def test_route_point_filter_discards_jitter_and_keeps_movement_after_interval():
    recorded_at = datetime(2026, 12, 4, tzinfo=timezone.utc)
    previous = SimpleNamespace(latitude=30.7400, longitude=76.7824, recorded_at=recorded_at)

    accepted_jitter, _ = should_store_route_point(previous, 30.740001, 76.7824, recorded_at + timedelta(seconds=8))
    accepted_too_soon, _ = should_store_route_point(previous, 30.7401, 76.7824, recorded_at + timedelta(seconds=3))
    accepted_movement, distance = should_store_route_point(previous, 30.7401, 76.7824, recorded_at + timedelta(seconds=8))

    assert accepted_jitter is False
    assert accepted_too_soon is False
    assert accepted_movement is True
    assert distance > 10


def test_session_duration_excludes_paused_time_and_ends_at_completion():
    started_at = datetime(2026, 12, 4, 10, tzinfo=timezone.utc)
    ended_at = started_at + timedelta(hours=2)
    session = SimpleNamespace(
        started_at=started_at,
        ended_at=ended_at,
        paused_at=None,
        paused_duration_seconds=30 * 60,
        status=FieldSessionStatus.COMPLETED,
    )

    assert _duration_seconds(session) == 90 * 60


def test_open_paused_session_duration_excludes_current_pause():
    started_at = datetime(2026, 12, 4, 10, tzinfo=timezone.utc)
    now = started_at + timedelta(hours=2)
    session = SimpleNamespace(
        started_at=started_at,
        ended_at=None,
        paused_at=now - timedelta(minutes=20),
        paused_duration_seconds=10 * 60,
        status=FieldSessionStatus.PAUSED,
    )

    assert _duration_seconds(session, now) == 90 * 60
