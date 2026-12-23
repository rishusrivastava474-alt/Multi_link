"""Endpoints for end users. Every query is scoped to the signed-in user's id."""
from cryptography.exceptions import InvalidTag
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import Page, log_activity, require_user
from ..errors import APIError
from ..models import ActivityLog, Assignment, Link, User
from ..schemas import CopyLogIn, ProfileUpdate
from ..security import decrypt_secret
from ..serializers import log_out, user_link_out, user_out

router = APIRouter(prefix="/api/user", tags=["user"])


def my_assignments(db: Session, user: User) -> list[Assignment]:
    """Active assignment AND active link. This is the only visibility rule."""
    stmt = (select(Assignment).join(Link, Assignment.link_id == Link.id)
            .where(Assignment.user_id == user.id, Assignment.is_active.is_(True),
                   Link.is_active.is_(True))
            .order_by(Link.name))
    return list(db.scalars(stmt).unique())


def my_assignment(db: Session, user: User, link_id: int) -> Assignment:
    item = db.scalar(select(Assignment).join(Link, Assignment.link_id == Link.id).where(
        Assignment.user_id == user.id, Assignment.link_id == link_id,
        Assignment.is_active.is_(True), Link.is_active.is_(True)))
    if not item:
        # Same answer for "does not exist" and "not yours".
        raise APIError(404, "not_found", "Link not found.")
    return item


@router.get("/dashboard")
def dashboard(user: User = Depends(require_user), db: Session = Depends(get_db)):
    items = my_assignments(db, user)
    visible = {a.link_id: a for a in items}
    total = db.scalar(select(func.count()).select_from(Assignment)
                      .where(Assignment.user_id == user.id))
    opened = db.scalars(select(ActivityLog.resource_id).where(
        ActivityLog.user_id == user.id, ActivityLog.action.in_(["link.opened", "credential.viewed"]),
        ActivityLog.resource_type == "link")
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(50))
    recent = [i for i in dict.fromkeys(opened) if i in visible][:4]
    return {"full_name": user.full_name, "total_assigned": total, "active_links": len(items),
            "links": [user_link_out(a) for a in items],
            "recent": [user_link_out(visible[i]) for i in recent]}


@router.get("/links")
def links(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return {"items": [user_link_out(a) for a in my_assignments(db, user)]}


@router.get("/links/{link_id}")
def link_detail(link_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    return user_link_out(my_assignment(db, user, link_id))


@router.get("/links/{link_id}/credentials")
def credentials(link_id: int, request: Request, response: Response,
                user: User = Depends(require_user), db: Session = Depends(get_db)):
    item = my_assignment(db, user, link_id)
    credential = item.credential
    if not credential or not credential.is_active:
        raise APIError(404, "no_credentials", "No credentials are available for this link yet.")
    try:
        password = decrypt_secret(credential.password_encrypted, item.id)
    except (InvalidTag, ValueError):
        raise APIError(500, "decrypt_failed", "These credentials cannot be read. Contact your admin.")
    log_activity(db, request, user.id, "credential.viewed", "link", link_id)
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return {"login_identifier": credential.login_identifier, "password": password,
            "instructions": credential.instructions}


@router.post("/links/{link_id}/open-log", status_code=204)
def open_log(link_id: int, request: Request, user: User = Depends(require_user),
             db: Session = Depends(get_db)):
    my_assignment(db, user, link_id)
    log_activity(db, request, user.id, "link.opened", "link", link_id)
    db.commit()


@router.post("/links/{link_id}/copy-log", status_code=204)
def copy_log(link_id: int, data: CopyLogIn, request: Request, user: User = Depends(require_user),
             db: Session = Depends(get_db)):
    my_assignment(db, user, link_id)
    log_activity(db, request, user.id, "credential.copied", "link", link_id, field=data.field)
    db.commit()


@router.get("/activity")
def activity(page: Page = Depends(), user: User = Depends(require_user),
             db: Session = Depends(get_db)):
    stmt = (select(ActivityLog).where(ActivityLog.user_id == user.id)
            .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()))
    names = dict(db.execute(
        select(Link.id, Link.name).join(Assignment, Assignment.link_id == Link.id)
        .where(Assignment.user_id == user.id)).all())

    def serialize(entry):
        row = log_out(entry, {user.id: user.full_name})
        row["link_name"] = names.get(entry.resource_id) if entry.resource_type == "link" else None
        return row

    return page.run(db, stmt, serialize)


@router.get("/profile")
def profile(user: User = Depends(require_user)):
    return user_out(user)


@router.put("/profile")
def update_profile(data: ProfileUpdate, request: Request, user: User = Depends(require_user),
                   db: Session = Depends(get_db)):
    me = db.merge(user)
    me.full_name = data.full_name
    log_activity(db, request, me.id, "user.profile_updated", "user", me.id)
    db.commit()
    return user_out(me)
