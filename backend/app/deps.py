from dataclasses import dataclass

import jwt
from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .attendance import expire_session, is_overdue
from .config import get_settings
from .database import get_db
from .errors import APIError
from .models import ActivityLog, RefreshToken, User, now
from .security import decode_access_token

bearer = HTTPBearer(auto_error=False)


def client_ip(request: Request) -> str:
    hops = get_settings().trusted_proxy_hops
    if hops > 0:
        parts = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if len(parts) >= hops:
            return parts[-hops][:64]
    return request.client.host if request.client else "unknown"


@dataclass
class Auth:
    user: User
    session_id: str


def get_auth(creds: HTTPAuthorizationCredentials | None = Depends(bearer),
             db: Session = Depends(get_db)) -> Auth:
    unauthorized = APIError(401, "not_authenticated", "Please sign in again.")
    if not creds:
        raise unauthorized
    try:
        payload = decode_access_token(creds.credentials)
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized
    user = db.get(User, user_id)
    if not user or not user.is_active or user.token_version != payload["ver"]:
        raise unauthorized
    # Logout or session revocation takes effect immediately, not at token expiry.
    live = db.scalar(select(RefreshToken).where(
        RefreshToken.user_id == user.id, RefreshToken.family_id == payload["sid"],
        RefreshToken.revoked_at.is_(None), RefreshToken.expires_at > now()).limit(1))
    if not live:
        raise unauthorized
    if is_overdue(user, live):
        expire_session(db, live)
        db.commit()
        raise unauthorized
    return Auth(user, payload["sid"])


def require_admin(auth: Auth = Depends(get_auth)) -> User:
    if auth.user.role != "admin":
        raise APIError(403, "forbidden", "Administrator access is required.")
    return auth.user


def require_user(auth: Auth = Depends(get_auth)) -> User:
    if auth.user.role != "user":
        raise APIError(403, "forbidden", "This area is for user accounts.")
    return auth.user


def log_activity(db: Session, request: Request, actor_id: int | None, action: str,
                 resource_type: str | None = None, resource_id: int | None = None,
                 **details) -> None:
    """Queue a log row; the caller commits. Never pass secrets in details."""
    db.add(ActivityLog(user_id=actor_id, action=action, resource_type=resource_type,
                       resource_id=resource_id, ip_address=client_ip(request),
                       details=details or None))


@dataclass
class Page:
    page: int = Query(1, ge=1)
    page_size: int = Query(20, ge=1, le=100)

    def run(self, db: Session, stmt, serialize):
        total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
        rows = db.scalars(stmt.limit(self.page_size).offset((self.page - 1) * self.page_size)).unique()
        return {"items": [serialize(r) for r in rows], "total": total,
                "page": self.page, "page_size": self.page_size}
