from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..attendance import expire_abandoned, mark_present, presence_info
from ..database import get_db
from ..deps import Auth, Page, get_auth
from ..models import Attendance, RefreshToken, now

router = APIRouter(prefix="/api", tags=["attendance"])


def current_token(db: Session, auth: Auth) -> RefreshToken:
    return db.scalar(select(RefreshToken).where(
        RefreshToken.family_id == auth.session_id, RefreshToken.revoked_at.is_(None)))


@router.get("/auth/presence")
def presence_status(auth: Auth = Depends(get_auth), db: Session = Depends(get_db)):
    token = current_token(db, auth)
    return presence_info(auth.user, token.confirmed_at or token.created_at)


@router.post("/auth/presence")
def confirm_presence(auth: Auth = Depends(get_auth), db: Session = Depends(get_db)):
    # get_auth has already rejected a session that answered too late.
    moment = now()
    db.execute(update(RefreshToken).where(
        RefreshToken.family_id == auth.session_id, RefreshToken.revoked_at.is_(None))
        .values(confirmed_at=moment))
    if auth.user.role == "user":
        mark_present(db, auth.user)
    db.commit()
    return presence_info(auth.user, moment)


def row_out(a: Attendance):
    return {"id": a.id, "user_id": a.user_id, "user_name": a.user_name,
            "date": a.work_date, "login_at": a.login_at, "last_active_at": a.last_active_at,
            "logout_at": a.logout_at, "logout_reason": a.logout_reason}


@router.get("/attendance")
def list_attendance(user_id: int | None = None, date_from: date | None = None,
                    date_to: date | None = None, page: Page = Depends(),
                    auth: Auth = Depends(get_auth), db: Session = Depends(get_db)):
    if auth.user.role != "admin":
        user_id = auth.user.id  # users only ever see their own records
    else:
        expire_abandoned(db)
        db.commit()
    stmt = select(Attendance).order_by(Attendance.work_date.desc(), Attendance.login_at.desc())
    if user_id is not None:
        stmt = stmt.where(Attendance.user_id == user_id)
    if date_from:
        stmt = stmt.where(Attendance.work_date >= date_from)
    if date_to:
        stmt = stmt.where(Attendance.work_date <= date_to)
    return page.run(db, stmt, row_out)
