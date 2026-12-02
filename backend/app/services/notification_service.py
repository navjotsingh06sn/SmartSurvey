from typing import Optional
import uuid

from sqlalchemy.orm import Session

from app.models.field_live import Notification, NotificationType


def create_notification(
    db: Session,
    *,
    user_id: uuid.UUID,
    title: str,
    message: str,
    notification_type: NotificationType = NotificationType.SYSTEM,
    link_url: Optional[str] = None,
) -> Notification:
    """Stage a notification for a user in the current database session."""
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        notification_type=notification_type,
        link_url=link_url,
    )
    db.add(notif)
    return notif
