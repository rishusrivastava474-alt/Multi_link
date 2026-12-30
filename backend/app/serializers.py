"""Explicit output shapes. No password hash or external password is ever included."""


def user_out(u):
    return {"id": u.id, "full_name": u.full_name, "username": u.username, "email": u.email,
            "role": u.role, "employee_id": u.employee_id, "is_active": u.is_active,
            "created_at": u.created_at, "updated_at": u.updated_at}


def category_out(c, link_count=0):
    return {"id": c.id, "name": c.name, "description": c.description, "icon": c.icon,
            "created_at": c.created_at, "link_count": link_count}


def link_out(link, assignment_count=0):
    return {"id": link.id, "name": link.name, "url": link.url, "description": link.description,
            "notes": link.notes, "category_id": link.category_id,
            "category_name": link.category.name if link.category else None,
            "icon": link.icon, "is_active": link.is_active,
            "open_in_new_tab": link.open_in_new_tab,
            "assignment_count": assignment_count,
            "created_at": link.created_at, "updated_at": link.updated_at}


def assignment_out(a):
    c = a.credential
    return {"id": a.id, "user_id": a.user_id, "user_name": a.user.full_name,
            "link_id": a.link_id, "link_name": a.link.name, "link_active": a.link.is_active,
            "is_active": a.is_active, "assigned_by": a.assigned_by, "assigned_at": a.assigned_at,
            "credential_id": c.id if c else None}


def credential_out(c):
    a = c.assignment
    return {"id": c.id, "assignment_id": c.assignment_id, "user_id": a.user_id,
            "user_name": a.user.full_name, "link_id": a.link_id, "link_name": a.link.name,
            "login_identifier": c.login_identifier, "instructions": c.instructions,
            "is_active": c.is_active, "updated_at": c.updated_at}


def user_link_out(a):
    """What an end user may see: no admin notes, no credentials."""
    link = a.link
    return {"id": link.id, "name": link.name, "url": link.url, "description": link.description,
            "icon": link.icon, "category_id": link.category_id,
            "category_name": link.category.name if link.category else None,
            "category_icon": link.category.icon if link.category else None,
            "is_active": link.is_active,
            "open_in_new_tab": link.open_in_new_tab,
            "has_credentials": bool(a.credential and a.credential.is_active)}


def log_out(entry, users: dict):
    return {"id": entry.id, "user_id": entry.user_id, "user_name": users.get(entry.user_id),
            "action": entry.action, "resource_type": entry.resource_type,
            "resource_id": entry.resource_id, "timestamp": entry.created_at,
            "ip_address": entry.ip_address, "details": entry.details}
