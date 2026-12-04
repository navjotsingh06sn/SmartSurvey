from datetime import datetime, timedelta, timezone
import math
from typing import Dict, List, Set
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
import jwt
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.core.security import decode_token
from app.db.session import SessionLocal, get_db
from app.models.field_live import CollaboratorPermission, GpsLocation, GpsLocationHistory
from app.models.operations import FieldSession, FieldSessionStatus, FieldVisit
from app.models.user import User, UserRole
from app.schemas.field_live import (
    FieldVisitRead,
    GpsPingRequest,
    LiveSurveyorLocationRead,
    LocationHistoryPointRead,
)

router = APIRouter(tags=["Live Tracking"])


class TrackingConnectionManager:
    def __init__(self) -> None:
        self.watchers: Set[WebSocket] = set()
        self.surveyor_sockets: Dict[str, WebSocket] = {}

    async def connect_watcher(self, ws: WebSocket) -> None:
        await ws.accept()
        self.watchers.add(ws)

    async def connect_surveyor(self, user_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self.surveyor_sockets[user_id] = ws

    def disconnect(self, ws: WebSocket, user_id: str) -> None:
        self.watchers.discard(ws)
        if self.surveyor_sockets.get(user_id) is ws:
            self.surveyor_sockets.pop(user_id, None)

    async def broadcast_to_watchers(self, message: dict) -> None:
        stale: List[WebSocket] = []
        for ws in list(self.watchers):
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.watchers.discard(ws)


tracking_manager = TrackingConnectionManager()


def distance_between_coordinates(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in meters between two GPS points."""
    earth_radius_m = 6_371_000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    value = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    )
    return earth_radius_m * 2 * math.asin(math.sqrt(min(1.0, value)))


def should_store_route_point(previous_point, latitude: float, longitude: float, now: datetime) -> tuple[bool, float]:
    if previous_point is None:
        return True, 0.0
    meters = distance_between_coordinates(
        previous_point.latitude,
        previous_point.longitude,
        latitude,
        longitude,
    )
    elapsed_seconds = max(0.0, (now - previous_point.recorded_at).total_seconds())
    return meters >= 5 and elapsed_seconds >= 5, meters


def _upsert_gps_location(
    db: Session,
    *,
    surveyor: User,
    session_id: uuid.UUID,
    latitude: float,
    longitude: float,
    accuracy_meters: float | None = None,
    speed: float | None = None,
    heading: float | None = None,
    captured_at: datetime | None = None,
) -> dict:
    session = (
        db.query(FieldSession)
        .filter(
            FieldSession.id == session_id,
            FieldSession.surveyor_id == surveyor.id,
            FieldSession.status == FieldSessionStatus.ACTIVE,
        )
        .first()
    )
    if not session:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="GPS tracking is only permitted during an active field session",
        )
    if accuracy_meters is not None and accuracy_meters > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="GPS accuracy is too low to save this route point",
        )

    received_at = datetime.now(timezone.utc)
    now = captured_at or received_at
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    # Keep client capture time for offline retries, while rejecting impossible timestamps.
    if now < session.started_at or now > received_at.replace(microsecond=0) + timedelta(minutes=2):
        now = received_at
    previous_point = (
        db.query(GpsLocationHistory)
        .filter(GpsLocationHistory.field_session_id == session.id)
        .order_by(GpsLocationHistory.recorded_at.desc(), GpsLocationHistory.id.desc())
        .first()
    )
    # Keep meaningful route movement while ignoring GPS jitter and rapid duplicate fixes.
    should_store_point, segment_distance = should_store_route_point(previous_point, latitude, longitude, now)

    loc = db.query(GpsLocation).filter(GpsLocation.surveyor_id == surveyor.id).first()
    if not loc:
        loc = GpsLocation(
            surveyor_id=surveyor.id,
            field_session_id=session.id,
            latitude=latitude,
            longitude=longitude,
            accuracy_meters=accuracy_meters,
            speed=speed,
            heading=heading,
            is_tracking=True,
            recorded_at=now,
        )
        db.add(loc)
    else:
        loc.field_session_id = session.id
        loc.latitude = latitude
        loc.longitude = longitude
        loc.accuracy_meters = accuracy_meters
        loc.speed = speed
        loc.heading = heading
        loc.is_tracking = True
        loc.recorded_at = now

    if should_store_point:
        db.add(
            GpsLocationHistory(
                surveyor_id=surveyor.id,
                field_session_id=session.id,
                latitude=latitude,
                longitude=longitude,
                accuracy_meters=accuracy_meters,
                recorded_at=now,
            )
        )
        if previous_point:
            session.total_distance_meters = (session.total_distance_meters or 0) + segment_distance
    session.updated_at = now
    db.commit()

    return {
        "type": "location_update",
        "surveyor_id": str(surveyor.id),
        "surveyor_name": surveyor.profile.full_name if surveyor.profile else surveyor.email,
        "surveyor_email": surveyor.email,
        "field_session_id": str(session.id),
        "latitude": latitude,
        "longitude": longitude,
        "accuracy_meters": accuracy_meters,
        "is_tracking": True,
        "recorded_at": now.isoformat(),
        "accepted": should_store_point,
        "total_distance_meters": session.total_distance_meters or 0,
    }


def _can_view_live_map(db: Session, user: User) -> bool:
    if user.role == UserRole.ADMIN:
        return True
    if user.role == UserRole.COLLABORATOR:
        perm = (
            db.query(CollaboratorPermission)
            .filter(
                CollaboratorPermission.user_id == user.id,
                CollaboratorPermission.permission_key == "view_live_map",
            )
            .first()
        )
        return perm is not None
    return False


@router.websocket("/ws/live-tracking")
async def websocket_live_tracking(websocket: WebSocket, token: str = Query(...)):
    db = SessionLocal()
    user: User | None = None
    try:
        payload = decode_token(token)
        if payload.get("type") != "access" or not payload.get("sub"):
            await websocket.close(code=4001)
            return
        user = (
            db.query(User)
            .options(joinedload(User.profile))
            .filter(User.id == uuid.UUID(payload["sub"]))
            .first()
        )
        if not user or not user.is_active or not user.is_approved:
            await websocket.close(code=4003)
            return

        is_watcher = _can_view_live_map(db, user)
        if is_watcher:
            await tracking_manager.connect_watcher(websocket)
        else:
            await tracking_manager.connect_surveyor(str(user.id), websocket)

        while True:
            data = await websocket.receive_json()
            if data.get("type") == "location_update" and user.role in (UserRole.SURVEYOR, UserRole.ADMIN):
                try:
                    event = _upsert_gps_location(
                        db,
                        surveyor=user,
                        session_id=uuid.UUID(data["field_session_id"]),
                        latitude=float(data["latitude"]),
                        longitude=float(data["longitude"]),
                        accuracy_meters=data.get("accuracy_meters"),
                        speed=data.get("speed"),
                        heading=data.get("heading"),
                        captured_at=datetime.fromisoformat(data["captured_at"]) if data.get("captured_at") else None,
                    )
                    await tracking_manager.broadcast_to_watchers(event)
                except HTTPException as exc:
                    await websocket.send_json({"type": "error", "detail": exc.detail})
    except (jwt.PyJWTError, WebSocketDisconnect, ValueError):
        pass
    finally:
        if user:
            tracking_manager.disconnect(websocket, str(user.id))
        db.close()


@router.post("/tracking/location")
async def post_gps_location(
    payload: GpsPingRequest,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    event = _upsert_gps_location(
        db,
        surveyor=current_user,
        session_id=payload.field_session_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        accuracy_meters=payload.accuracy_meters,
        speed=payload.speed,
        heading=payload.heading,
        captured_at=payload.captured_at,
    )
    await tracking_manager.broadcast_to_watchers(event)
    return event


@router.get("/tracking/live", response_model=List[LiveSurveyorLocationRead])
def get_live_locations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[LiveSurveyorLocationRead]:
    if not _can_view_live_map(db, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Live map permission required")

    rows = (
        db.query(GpsLocation)
        .options(joinedload(GpsLocation.surveyor).joinedload(User.profile))
        .order_by(GpsLocation.recorded_at.desc())
        .all()
    )
    return [
        LiveSurveyorLocationRead(
            surveyor_id=r.surveyor_id,
            surveyor_name=r.surveyor.profile.full_name if r.surveyor and r.surveyor.profile else r.surveyor.email,
            surveyor_email=r.surveyor.email if r.surveyor else "",
            field_session_id=r.field_session_id,
            latitude=r.latitude,
            longitude=r.longitude,
            accuracy_meters=r.accuracy_meters,
            is_tracking=r.is_tracking,
            recorded_at=r.recorded_at,
        )
        for r in rows
    ]


@router.get("/tracking/history/{session_id}", response_model=List[LocationHistoryPointRead])
def get_session_location_history(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[LocationHistoryPointRead]:
    session = db.query(FieldSession).filter(FieldSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field session not found")
    if current_user.role == UserRole.SURVEYOR:
        if session.surveyor_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    elif not _can_view_live_map(db, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Live map permission required")

    points = (
        db.query(GpsLocationHistory)
        .filter(GpsLocationHistory.field_session_id == session_id)
        .order_by(GpsLocationHistory.recorded_at.asc())
        .all()
    )
    return [LocationHistoryPointRead.model_validate(p) for p in points]


@router.get("/tracking/visits", response_model=List[FieldVisitRead])
def list_field_visits(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FieldVisitRead]:
    if not _can_view_live_map(db, current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Live map permission required")

    rows = (
        db.query(FieldVisit, User)
        .join(User, FieldVisit.surveyor_id == User.id)
        .options(joinedload(User.profile))
        .filter(FieldVisit.latitude.isnot(None), FieldVisit.longitude.isnot(None))
        .order_by(FieldVisit.visited_at.desc())
        .limit(100)
        .all()
    )
    return [
        FieldVisitRead(
            id=v.id,
            field_session_id=v.field_session_id,
            surveyor_id=v.surveyor_id,
            assignment_id=v.assignment_id,
            latitude=v.latitude,
            longitude=v.longitude,
            accuracy_meters=v.accuracy_meters,
            location_label=v.location_label,
            visited_at=v.visited_at,
            surveyor_name=u.profile.full_name if u.profile else u.email,
        )
        for v, u in rows
    ]
