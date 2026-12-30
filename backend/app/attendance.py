"""Attendance records and the server side of the "Are you active?" check."""
from datetime import timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Attendance, RefreshToken, User, now


def local_date(moment):
    return moment.astimezone(ZoneInfo(get_settings().app_timezone)).date()


def mark_present(db: Session, user: User) -> None:
    """First call of the day records the login time; later calls update last activity."""
    moment = now()
    today = local_date(moment)
    row = db.scalar(select(Attendance).where(
        Attendance.user_id == user.id, Attendance.work_date == today))
    if row:
        row.last_active_at = moment
    else:
        db.add(Attendance(user_id=user.id, user_name=user.full_name, work_date=today,
                          login_at=moment, last_active_at=moment))
        db.flush()


def record_logout(db: Session, user: User, reason: str, moment=None) -> None:
    moment = moment or now()
    row = db.scalar(select(Attendance).where(Attendance.user_id == user.id,
                                             Attendance.work_date <= local_date(moment))
                    .order_by(Attendance.work_date.desc()).limit(1))
    if row:
        row.logout_at, row.logout_reason = moment, reason


def _deadline(token: RefreshToken):
    s = get_settings()
    return (token.confirmed_at or token.created_at) + timedelta(
        minutes=s.presence_interval_minutes, seconds=s.presence_response_seconds)


def is_overdue(user: User, token: RefreshToken) -> bool:
    grace = timedelta(seconds=get_settings().presence_grace_seconds)
    return user.role == "user" and now() > _deadline(token) + grace


def expire_session(db: Session, token: RefreshToken) -> None:
    """End a session that did not answer the check. The caller commits."""
    user = db.get(User, token.user_id)
    record_logout(db, user, "no_response", _deadline(token))
    db.execute(update(RefreshToken).where(
        RefreshToken.family_id == token.family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now()))


def expire_abandoned(db: Session) -> None:
    """Closes sessions whose browser was shut and never came back."""
    rows = db.execute(select(RefreshToken, User).join(User, User.id == RefreshToken.user_id).where(
        User.role == "user", RefreshToken.revoked_at.is_(None),
        RefreshToken.expires_at > now())).all()
    for token, user in rows:
        if is_overdue(user, token):
            expire_session(db, token)


def presence_info(user: User, confirmed_at):
    """What the browser needs to schedule the next prompt. None for admins."""
    if user.role != "user":
        return None
    s = get_settings()
    left = confirmed_at + timedelta(minutes=s.presence_interval_minutes) - now()
    return {"check_in_seconds": max(0, int(left.total_seconds())),
            "response_seconds": s.presence_response_seconds}
