import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from ..attendance import (expire_session, is_overdue, mark_present, presence_info,
                          record_logout)
from ..config import get_settings
from ..database import get_db
from ..deps import Auth, client_ip, get_auth, log_activity
from ..errors import APIError
from ..models import LoginAttempt, RefreshToken, User, now
from ..schemas import ChangePasswordIn, LoginIn
from ..security import (DUMMY_HASH, create_access_token, hash_password, hash_token, hasher,
                        new_refresh_token, verify_password)
from ..serializers import user_out

router = APIRouter(prefix="/api/auth", tags=["auth"])
COOKIE = "perlink_refresh"
COOKIE_PATH = "/api/auth"


def require_same_site(request: Request):
    """CSRF guard for cookie-authenticated endpoints."""
    origin = request.headers.get("origin")
    if request.headers.get("x-requested-with") != "PerLink":
        raise APIError(403, "csrf", "Missing request header.")
    if origin and origin.rstrip("/") not in get_settings().origins:
        raise APIError(403, "csrf", "Origin not allowed.")


def set_cookie(response: Response, token: str):
    s = get_settings()
    response.set_cookie(COOKIE, token, httponly=True, secure=s.cookie_secure,
                        samesite=s.cookie_samesite, path=COOKIE_PATH,
                        max_age=s.refresh_token_days * 86400)


def clear_cookie(response: Response):
    s = get_settings()
    response.delete_cookie(COOKIE, path=COOKIE_PATH, httponly=True, secure=s.cookie_secure,
                           samesite=s.cookie_samesite)


def issue(db: Session, request: Request, response: Response, user: User, family_id: str,
          expires_at=None, confirmed_at=None):
    s = get_settings()
    token = new_refresh_token()
    confirmed_at = confirmed_at or now()
    if user.role == "user":
        mark_present(db, user)
    db.add(RefreshToken(
        user_id=user.id, family_id=family_id, token_hash=hash_token(token),
        expires_at=expires_at or now() + timedelta(days=s.refresh_token_days),
        ip_address=client_ip(request), user_agent=request.headers.get("user-agent", "")[:255],
        confirmed_at=confirmed_at))
    set_cookie(response, token)
    return {"access_token": create_access_token(user.id, user.role, user.token_version, family_id),
            "token_type": "bearer", "expires_in": s.access_token_minutes * 60,
            "user": user_out(user), "presence": presence_info(user, confirmed_at)}


def revoke(db: Session, *conditions):
    db.execute(update(RefreshToken).where(RefreshToken.revoked_at.is_(None), *conditions)
               .values(revoked_at=now()))


def check_rate_limit(db: Session, identifier: str, ip: str):
    s = get_settings()
    since = now() - timedelta(minutes=s.login_window_minutes)

    def failures(*cond):
        return db.scalar(select(func.count()).select_from(LoginAttempt).where(
            LoginAttempt.success.is_(False), LoginAttempt.created_at > since, *cond))

    pair = (LoginAttempt.identifier == identifier, LoginAttempt.ip_address == ip)
    if (failures(*pair) >= s.login_max_failures
            or failures(LoginAttempt.ip_address == ip) >= s.login_max_failures_per_ip
            or failures(LoginAttempt.identifier == identifier) >= s.login_max_failures_per_account):
        raise APIError(429, "rate_limited", "Too many failed attempts. Try again later.",
                       headers={"Retry-After": str(s.login_window_minutes * 60)})


@router.post("/login", dependencies=[Depends(require_same_site)])
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    identifier = data.identifier.lower()
    ip = client_ip(request)
    user = db.scalar(select(User).where(
        or_(func.lower(User.email) == identifier, User.username == identifier)))
    # Count email and username logins for one account together.
    # Hash unknown identifiers: people sometimes type a password into this box.
    key = f"user:{user.id}" if user else f"anon:{hash_token(identifier)[:40]}"
    check_rate_limit(db, key, ip)
    ok = verify_password(user.password_hash if user else DUMMY_HASH, data.password)
    success = bool(ok and user and user.is_active)
    db.add(LoginAttempt(identifier=key, ip_address=ip, success=success))
    db.execute(delete(LoginAttempt).where(LoginAttempt.created_at < now() - timedelta(days=30)))
    if not success:
        log_activity(db, request, user.id if user else None, "auth.login_failed")
        db.commit()
        raise APIError(401, "invalid_credentials", "Incorrect login or password.")
    if hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
    db.execute(delete(RefreshToken).where(RefreshToken.user_id == user.id,
                                          RefreshToken.expires_at < now()))
    result = issue(db, request, response, user, str(uuid.uuid4()))
    log_activity(db, request, user.id, "auth.login")
    db.commit()
    return result


@router.post("/refresh", dependencies=[Depends(require_same_site)])
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    expired = APIError(401, "session_expired", "Your session has expired.")
    token = request.cookies.get(COOKIE)
    if not token:
        raise expired
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(token)))
    if not row or row.expires_at <= now():
        raise expired
    # Atomic claim: only one request can rotate a given token.
    claimed = db.execute(update(RefreshToken).where(
        RefreshToken.id == row.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now())).rowcount
    if not claimed:
        # A used token came back: assume theft and end the whole session.
        revoke(db, RefreshToken.family_id == row.family_id)
        log_activity(db, request, row.user_id, "auth.refresh_reuse_detected")
        db.commit()
        raise expired
    user = db.get(User, row.user_id)
    if not user or not user.is_active:
        db.commit()
        raise expired
    if is_overdue(user, row):
        expire_session(db, row)
        db.commit()
        raise expired
    # Rotation keeps the original expiry, so a session has an absolute lifetime.
    result = issue(db, request, response, user, row.family_id, row.expires_at,
                   row.confirmed_at or row.created_at)
    db.commit()
    return result


@router.post("/logout", status_code=204, dependencies=[Depends(require_same_site)])
def logout(request: Request, reason: str = "manual", db: Session = Depends(get_db)):
    response = Response(status_code=204)
    token = request.cookies.get(COOKIE)
    if token:
        row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(token)))
        if row:
            reason = "no_response" if reason == "no_response" else "manual"
            user = db.get(User, row.user_id)
            if user and user.role == "user" and row.revoked_at is None:
                record_logout(db, user, reason)
            revoke(db, RefreshToken.family_id == row.family_id)
            log_activity(db, request, row.user_id, "auth.logout", reason=reason)
            db.commit()
    clear_cookie(response)
    return response


@router.post("/change-password")
def change_password(data: ChangePasswordIn, request: Request, response: Response,
                    auth: Auth = Depends(get_auth), db: Session = Depends(get_db)):
    user = auth.user
    key = f"user:{user.id}"
    ip = client_ip(request)
    check_rate_limit(db, key, ip)
    if not verify_password(user.password_hash, data.current_password):
        db.add(LoginAttempt(identifier=key, ip_address=ip, success=False))
        db.commit()
        raise APIError(400, "wrong_password", "Your current password is incorrect.")
    if data.current_password == data.new_password:
        raise APIError(400, "same_password", "Choose a password you are not already using.")
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1
    revoke(db, RefreshToken.user_id == user.id)
    log_activity(db, request, user.id, "auth.password_changed")
    result = issue(db, request, response, user, str(uuid.uuid4()))
    db.commit()
    return result


@router.get("/me")
def me(auth: Auth = Depends(get_auth)):
    return user_out(auth.user)
