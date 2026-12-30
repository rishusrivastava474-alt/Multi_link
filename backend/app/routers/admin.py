from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..deps import Auth, Page, get_auth, log_activity, require_admin
from ..errors import APIError
from ..models import (ActivityLog, Assignment, Category, Credential, Link, LoginAttempt,
                      RefreshToken, User, now)
from ..schemas import (AssignIn, AssignmentUpdate, CategoryIn, CredentialCreate, CredentialUpdate,
                       LinkIn, ResetPasswordIn, StatusIn, UserCreate, UserUpdate)
from ..security import encrypt_secret, hash_password
from ..serializers import (assignment_out, category_out, credential_out, link_out, log_out,
                           user_out)
from .auth import revoke

# Every route in this router requires an administrator.
router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def get_or_404(db: Session, model, item_id: int, label: str):
    item = db.get(model, item_id)
    if not item:
        raise APIError(404, "not_found", f"{label} not found.")
    return item


def like(column, q: str):
    escaped = q.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return func.lower(column).like(f"%{escaped}%", escape="\\")


# ---------- Users ----------
def managed_user(db: Session, user_id: int) -> User:
    """Admin accounts cannot be edited, disabled or deleted through these endpoints."""
    user = db.get(User, user_id)
    if not user or user.role != "user":
        raise APIError(404, "not_found", "User not found.")
    return user


def ensure_unique_user(db: Session, username: str, email: str, ignore_id: int | None = None):
    for column, value, label in ((User.username, username, "username"),
                                 (func.lower(User.email), email.lower(), "email address")):
        found = db.scalar(select(User.id).where(column == value))
        if found and found != ignore_id:
            raise APIError(409, "conflict", f"That {label} is already in use.")


def set_user_active(db, request, admin, user, active: bool):
    if user.is_active == active:
        return
    user.is_active = active
    if not active:
        user.token_version += 1
        revoke(db, RefreshToken.user_id == user.id)
    log_activity(db, request, admin.id, "user.enabled" if active else "user.disabled",
                 "user", user.id)


@router.get("/users")
def list_users(q: str = "", is_active: bool | None = None, page: Page = Depends(),
               db: Session = Depends(get_db)):
    stmt = select(User).where(User.role == "user").order_by(User.full_name, User.id)
    if q:
        stmt = stmt.where(or_(like(User.full_name, q), like(User.email, q),
                              like(User.username, q), like(User.employee_id, q)))
    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)
    return page.run(db, stmt, user_out)


@router.post("/users", status_code=201)
def create_user(data: UserCreate, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    ensure_unique_user(db, data.username, data.email)
    user = User(full_name=data.full_name, username=data.username, email=data.email.lower(),
                password_hash=hash_password(data.password), employee_id=data.employee_id or None,
                is_active=data.is_active, role="user")
    db.add(user)
    db.flush()
    log_activity(db, request, admin.id, "user.created", "user", user.id)
    db.commit()
    return user_out(user)


@router.get("/users/{user_id}")
def get_user(user_id: int, db: Session = Depends(get_db)):
    user = managed_user(db, user_id)
    rows = db.scalars(select(Assignment).where(Assignment.user_id == user.id)).unique()
    return {**user_out(user), "assignments": [assignment_out(a) for a in rows]}


@router.put("/users/{user_id}")
def update_user(user_id: int, data: UserUpdate, request: Request,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = managed_user(db, user_id)
    ensure_unique_user(db, data.username, data.email, user.id)
    user.full_name, user.username = data.full_name, data.username
    user.email, user.employee_id = data.email.lower(), data.employee_id or None
    set_user_active(db, request, admin, user, data.is_active)
    log_activity(db, request, admin.id, "user.updated", "user", user.id)
    db.commit()
    return user_out(user)


@router.patch("/users/{user_id}/status")
def user_status(user_id: int, data: StatusIn, request: Request,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = managed_user(db, user_id)
    set_user_active(db, request, admin, user, data.is_active)
    db.commit()
    return user_out(user)


@router.post("/users/{user_id}/reset-password", status_code=204)
def reset_password(user_id: int, data: ResetPasswordIn, request: Request,
                   admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = managed_user(db, user_id)
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1
    revoke(db, RefreshToken.user_id == user.id)
    # Lift any lockout so the user can sign in with the new password.
    db.query(LoginAttempt).filter(LoginAttempt.identifier == f"user:{user.id}").delete()
    log_activity(db, request, admin.id, "user.password_reset", "user", user.id)
    db.commit()


@router.delete("/users/{user_id}", status_code=204)
def delete_user(user_id: int, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    user = managed_user(db, user_id)
    log_activity(db, request, admin.id, "user.deleted", "user", user.id, username=user.username)
    db.delete(user)
    db.commit()


# ---------- Categories ----------
def link_count(db: Session, category_id: int) -> int:
    return db.scalar(select(func.count()).select_from(Link).where(Link.category_id == category_id))


def ensure_unique_category(db: Session, name: str, ignore_id: int | None = None):
    found = db.scalar(select(Category.id).where(func.lower(Category.name) == name.lower()))
    if found and found != ignore_id:
        raise APIError(409, "conflict", "A category with that name already exists.")


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    counts = dict(db.execute(select(Link.category_id, func.count()).group_by(Link.category_id)).all())
    rows = db.scalars(select(Category).order_by(Category.name))
    return {"items": [category_out(c, counts.get(c.id, 0)) for c in rows]}


@router.post("/categories", status_code=201)
def create_category(data: CategoryIn, request: Request, admin: User = Depends(require_admin),
                    db: Session = Depends(get_db)):
    ensure_unique_category(db, data.name)
    category = Category(**data.model_dump())
    db.add(category)
    db.flush()
    log_activity(db, request, admin.id, "category.created", "category", category.id)
    db.commit()
    return category_out(category)


@router.put("/categories/{category_id}")
def update_category(category_id: int, data: CategoryIn, request: Request,
                    admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    category = get_or_404(db, Category, category_id, "Category")
    ensure_unique_category(db, data.name, category.id)
    for key, value in data.model_dump().items():
        setattr(category, key, value)
    log_activity(db, request, admin.id, "category.updated", "category", category.id)
    db.commit()
    return category_out(category, link_count(db, category.id))


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: int, request: Request, admin: User = Depends(require_admin),
                    db: Session = Depends(get_db)):
    category = get_or_404(db, Category, category_id, "Category")
    log_activity(db, request, admin.id, "category.deleted", "category", category.id,
                 name=category.name)
    db.delete(category)  # its links become uncategorised
    db.commit()


# ---------- Links ----------
def assignment_count(db: Session, link_id: int) -> int:
    return db.scalar(select(func.count()).select_from(Assignment).where(Assignment.link_id == link_id))


@router.get("/links")
def list_links(q: str = "", category_id: int | None = None, is_active: bool | None = None,
               page: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Link).order_by(Link.name, Link.id)
    if q:
        stmt = stmt.where(or_(like(Link.name, q), like(Link.url, q), like(Link.description, q)))
    if category_id is not None:
        stmt = stmt.where(Link.category_id == category_id)
    if is_active is not None:
        stmt = stmt.where(Link.is_active == is_active)
    counts = dict(db.execute(
        select(Assignment.link_id, func.count()).group_by(Assignment.link_id)).all())
    return page.run(db, stmt, lambda link: link_out(link, counts.get(link.id, 0)))


def check_category(db: Session, category_id: int | None):
    if category_id is not None:
        get_or_404(db, Category, category_id, "Category")


@router.post("/links", status_code=201)
def create_link(data: LinkIn, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    check_category(db, data.category_id)
    link = Link(**data.model_dump())
    db.add(link)
    db.flush()
    db.refresh(link)
    log_activity(db, request, admin.id, "link.created", "link", link.id)
    db.commit()
    return link_out(link)


@router.get("/links/{link_id}")
def get_link(link_id: int, db: Session = Depends(get_db)):
    link = get_or_404(db, Link, link_id, "Link")
    return link_out(link, assignment_count(db, link.id))


@router.put("/links/{link_id}")
def update_link(link_id: int, data: LinkIn, request: Request,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    link = get_or_404(db, Link, link_id, "Link")
    check_category(db, data.category_id)
    for key, value in data.model_dump().items():
        setattr(link, key, value)
    log_activity(db, request, admin.id, "link.updated", "link", link.id)
    db.commit()
    db.refresh(link)
    return link_out(link, assignment_count(db, link.id))


@router.patch("/links/{link_id}/status")
def link_status(link_id: int, data: StatusIn, request: Request,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    link = get_or_404(db, Link, link_id, "Link")
    link.is_active = data.is_active
    log_activity(db, request, admin.id, "link.enabled" if data.is_active else "link.disabled",
                 "link", link.id)
    db.commit()
    return link_out(link, assignment_count(db, link.id))


@router.delete("/links/{link_id}", status_code=204)
def delete_link(link_id: int, request: Request, force: bool = False,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    link = get_or_404(db, Link, link_id, "Link")
    count = assignment_count(db, link.id)
    if count and not force:
        raise APIError(409, "has_assignments",
                       f"This link has {count} assignment(s). Deleting it also permanently deletes "
                       "those assignments and their stored credentials.",
                       {"assignment_count": count})
    log_activity(db, request, admin.id, "link.deleted", "link", link.id,
                 name=link.name, removed_assignments=count)
    db.delete(link)
    db.commit()


# ---------- Assignments ----------
@router.get("/assignments")
def list_assignments(user_id: int | None = None, link_id: int | None = None,
                     page: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Assignment).order_by(Assignment.assigned_at.desc(), Assignment.id.desc())
    if user_id is not None:
        stmt = stmt.where(Assignment.user_id == user_id)
    if link_id is not None:
        stmt = stmt.where(Assignment.link_id == link_id)
    return page.run(db, stmt, assignment_out)


@router.get("/assignments/history")
def assignment_history(user_id: int | None = None, page: Page = Depends(),
                       db: Session = Depends(get_db)):
    stmt = (select(ActivityLog).where(ActivityLog.action.like("assignment.%"))
            .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()))
    if user_id is not None:
        stmt = stmt.where(ActivityLog.details["user_id"].as_integer() == user_id)
    users = dict(db.execute(select(User.id, User.full_name)).all())
    return page.run(db, stmt, lambda e: log_out(e, users))


@router.post("/assignments", status_code=201)
def create_assignments(data: AssignIn, request: Request, admin: User = Depends(require_admin),
                       db: Session = Depends(get_db)):
    user = managed_user(db, data.user_id)
    ids = set(data.link_ids)
    links = {link.id: link for link in db.scalars(select(Link).where(Link.id.in_(ids))).unique()}
    if len(links) != len(ids):
        raise APIError(404, "not_found", "One or more links do not exist.")
    existing = set(db.scalars(select(Assignment.link_id).where(Assignment.user_id == user.id)))
    created = []
    for link_id in sorted(ids - existing):
        item = Assignment(user_id=user.id, link_id=link_id, assigned_by=admin.id)
        db.add(item)
        db.flush()
        created.append(item.id)
        log_activity(db, request, admin.id, "assignment.created", "assignment", item.id,
                     user_id=user.id, link_id=link_id, link_name=links[link_id].name)
    db.commit()
    return {"created": created, "skipped_existing": len(ids & existing)}


@router.put("/assignments/{assignment_id}")
def update_assignment(assignment_id: int, data: AssignmentUpdate, request: Request,
                      admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    item = get_or_404(db, Assignment, assignment_id, "Assignment")
    item.is_active = data.is_active
    log_activity(db, request, admin.id,
                 "assignment.enabled" if data.is_active else "assignment.disabled",
                 "assignment", item.id, user_id=item.user_id, link_id=item.link_id,
                 link_name=item.link.name)
    db.commit()
    return assignment_out(item)


@router.delete("/assignments/{assignment_id}", status_code=204)
def delete_assignment(assignment_id: int, request: Request, admin: User = Depends(require_admin),
                      db: Session = Depends(get_db)):
    item = get_or_404(db, Assignment, assignment_id, "Assignment")
    log_activity(db, request, admin.id, "assignment.removed", "assignment", item.id,
                 user_id=item.user_id, link_id=item.link_id, link_name=item.link.name)
    db.delete(item)  # cascades to the credential
    db.commit()


# ---------- Credentials (passwords are write-only for admins) ----------
@router.get("/credentials")
def list_credentials(user_id: int | None = None, link_id: int | None = None,
                     page: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Credential).join(Assignment).order_by(Credential.updated_at.desc(), Credential.id)
    if user_id is not None:
        stmt = stmt.where(Assignment.user_id == user_id)
    if link_id is not None:
        stmt = stmt.where(Assignment.link_id == link_id)
    return page.run(db, stmt, credential_out)


@router.post("/credentials", status_code=201)
def create_credential(data: CredentialCreate, request: Request,
                      admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    item = get_or_404(db, Assignment, data.assignment_id, "Assignment")
    if item.credential:
        raise APIError(409, "conflict", "This assignment already has credentials.")
    credential = Credential(
        assignment=item, login_identifier=data.login_identifier,
        password_encrypted=encrypt_secret(data.password, item.id),
        instructions=data.instructions, is_active=data.is_active)
    db.add(credential)
    db.flush()
    log_activity(db, request, admin.id, "credential.created", "credential", credential.id,
                 user_id=item.user_id, link_id=item.link_id)
    db.commit()
    return credential_out(credential)


@router.put("/credentials/{credential_id}")
def update_credential(credential_id: int, data: CredentialUpdate, request: Request,
                      admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    credential = get_or_404(db, Credential, credential_id, "Credential")
    changed = data.model_dump(exclude_unset=True)
    password = changed.pop("password", None)
    if password:
        credential.password_encrypted = encrypt_secret(password, credential.assignment_id)
    for key, value in changed.items():
        if value is not None or key == "instructions":
            setattr(credential, key, value)
    log_activity(db, request, admin.id, "credential.updated", "credential", credential.id,
                 fields=sorted(data.model_fields_set), user_id=credential.assignment.user_id,
                 link_id=credential.assignment.link_id)
    db.commit()
    return credential_out(credential)


@router.delete("/credentials/{credential_id}", status_code=204)
def delete_credential(credential_id: int, request: Request, admin: User = Depends(require_admin),
                      db: Session = Depends(get_db)):
    credential = get_or_404(db, Credential, credential_id, "Credential")
    log_activity(db, request, admin.id, "credential.deleted", "credential", credential.id,
                 user_id=credential.assignment.user_id, link_id=credential.assignment.link_id)
    credential.assignment.credential = None
    db.commit()


# ---------- Dashboard, logs, security ----------
@router.get("/dashboard/stats")
def stats(db: Session = Depends(get_db)):
    def count(model, *cond):
        return db.scalar(select(func.count()).select_from(model).where(*cond))

    users = dict(db.execute(select(User.id, User.full_name)).all())
    recent = db.scalars(select(ActivityLog)
                        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(10))
    start = now().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=6)
    per_day = {(start + timedelta(days=i)).date().isoformat(): 0 for i in range(7)}
    for created in db.scalars(select(ActivityLog.created_at).where(ActivityLog.created_at >= start)):
        key = created.astimezone(timezone.utc).date().isoformat()
        if key in per_day:
            per_day[key] += 1
    by_category = db.execute(
        select(func.coalesce(Category.name, "Uncategorised"), func.count(Link.id))
        .select_from(Link).outerjoin(Category).group_by(Category.name)).all()
    is_user = User.role == "user"
    return {
        "total_users": count(User, is_user),
        "active_users": count(User, is_user, User.is_active.is_(True)),
        "disabled_users": count(User, is_user, User.is_active.is_(False)),
        "total_links": count(Link),
        "active_links": count(Link, Link.is_active.is_(True)),
        "total_assignments": count(Assignment),
        "assignments_without_credentials": count(Assignment, ~Assignment.credential.has()),
        "activity_by_day": [{"date": d, "count": c} for d, c in per_day.items()],
        "links_by_category": [{"name": n, "count": c} for n, c in by_category],
        "recent_activity": [log_out(e, users) for e in recent],
    }


@router.get("/activity-logs")
def activity_logs(user_id: int | None = None, action: str = "", date_from: date | None = None,
                  date_to: date | None = None, tz_offset: int = 0, page: Page = Depends(),
                  db: Session = Depends(get_db)):
    """tz_offset is minutes east of UTC, so date filters match the viewer's calendar."""
    zone = timezone(timedelta(minutes=max(-840, min(840, tz_offset))))
    stmt = select(ActivityLog).order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
    if user_id is not None:
        stmt = stmt.where(ActivityLog.user_id == user_id)
    if action:
        stmt = stmt.where(ActivityLog.action == action)
    if date_from:
        stmt = stmt.where(ActivityLog.created_at >= datetime.combine(date_from, time.min, zone))
    if date_to:
        stmt = stmt.where(ActivityLog.created_at < datetime.combine(
            date_to + timedelta(days=1), time.min, zone))
    users = dict(db.execute(select(User.id, User.full_name)).all())
    return page.run(db, stmt, lambda e: log_out(e, users))


@router.get("/activity-logs/filters")
def log_filters(db: Session = Depends(get_db)):
    return {"actions": list(db.scalars(select(ActivityLog.action).distinct()
                                       .order_by(ActivityLog.action))),
            "users": [{"id": i, "name": n} for i, n in
                      db.execute(select(User.id, User.full_name).order_by(User.full_name))]}


@router.get("/security")
def security_overview(auth: Auth = Depends(get_auth), db: Session = Depends(get_db)):
    s = get_settings()
    users = dict(db.execute(select(User.id, User.full_name)).all())
    sessions = db.scalars(select(RefreshToken).where(
        RefreshToken.revoked_at.is_(None), RefreshToken.expires_at > now())
        .order_by(RefreshToken.created_at.desc()).limit(100))
    failed = db.scalars(select(LoginAttempt).where(LoginAttempt.success.is_(False))
                        .order_by(LoginAttempt.created_at.desc()).limit(50))

    def who(identifier: str) -> str:
        if identifier.startswith("user:"):
            return users.get(int(identifier[5:]), "Deleted user")
        # Unknown identifiers can be a password typed into the wrong box.
        return "Unknown account"

    return {
        "policy": {"access_token_minutes": s.access_token_minutes,
                   "refresh_token_days": s.refresh_token_days,
                   "max_failed_logins": s.login_max_failures,
                   "lockout_window_minutes": s.login_window_minutes},
        "sessions": [{"id": r.family_id, "user_name": users.get(r.user_id),
                      "ip_address": r.ip_address, "user_agent": r.user_agent,
                      "last_refreshed": r.created_at, "current": r.family_id == auth.session_id}
                     for r in sessions],
        "failed_logins": [{"account": who(a.identifier), "ip_address": a.ip_address,
                           "timestamp": a.created_at} for a in failed],
    }


@router.delete("/security/sessions/{session_id}", status_code=204)
def end_session(session_id: str, request: Request, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    revoke(db, RefreshToken.family_id == session_id)
    log_activity(db, request, admin.id, "security.session_revoked")
    db.commit()
    return Response(status_code=204)
