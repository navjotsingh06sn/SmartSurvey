import logging

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User, UserProfile, UserRole

logger = logging.getLogger("smart_survey.seed")


def seed_admin_from_env() -> None:
    """Create the initial example admin user from .env if configured and not yet present."""
    email = settings.SEED_ADMIN_EMAIL.strip().lower()
    password = settings.SEED_ADMIN_PASSWORD
    if not email or not password:
        return

    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            logger.info("Seed admin already exists: %s", email)
            return

        admin = User(
            email=email,
            password_hash=hash_password(password),
            role=UserRole.ADMIN,
            is_email_verified=True,
            is_approved=True,
            is_active=True,
        )
        db.add(admin)
        db.flush()
        db.add(
            UserProfile(
                user_id=admin.id,
                full_name=settings.SEED_ADMIN_NAME.strip() or "System Administrator",
            )
        )
        db.commit()
        logger.info("Created seed admin account: %s", email)
    except Exception as exc:
        db.rollback()
        logger.warning("Could not seed admin account (%s): %s", email, exc)
    finally:
        db.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    seed_admin_from_env()
