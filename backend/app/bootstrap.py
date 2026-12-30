"""Creates the first administrator from ADMIN_* variables if none exists."""
import logging

from pydantic import TypeAdapter
from sqlalchemy import select

from .config import get_settings
from .database import SessionLocal
from .models import User
from .schemas import Password
from .security import hash_password

log = logging.getLogger("perlink")


def ensure_admin() -> None:
    s = get_settings()
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.role == "admin").limit(1)):
            return
        if not (s.admin_email and s.admin_password):
            log.warning("No admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD, then restart.")
            return
        try:
            TypeAdapter(Password).validate_python(s.admin_password)
        except ValueError:
            log.error("Admin NOT created: ADMIN_PASSWORD needs 9 to 128 characters with at "
                      "least one letter and one number. Change it and redeploy.")
            return
        db.add(User(full_name="Super Admin", username=s.admin_username.lower(),
                    email=s.admin_email.lower(), role="admin",
                    password_hash=hash_password(s.admin_password)))
        db.commit()
        log.info("Created the first administrator account.")
