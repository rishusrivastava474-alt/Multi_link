import json

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.database import SessionLocal
from app.main import app
from app.models import ActivityLog, Credential, User
from app.security import decrypt_secret

from .conftest import CSRF, Session


def rahul():
    return Session("rahul", "UserPass123")


def cred_url(link):
    return f"/api/user/links/{link['id']}/credentials"


def test_each_user_gets_only_their_own_credentials(world):
    r = rahul().get(cred_url(world["link"]))
    assert r.json()["password"] == "rahul-site-secret"
    assert r.headers["cache-control"] == "no-store"
    priya = Session("priya@example.com", "UserPass123")
    assert priya.get(cred_url(world["link"])).json()["password"] == "priya-site-secret"


def test_unassigned_link_is_invisible(world):
    s = rahul()
    other = world["other"]["id"]
    assert [x["id"] for x in s.get("/api/user/links").json()["items"]] == [world["link"]["id"]]
    for path in ("", "/credentials"):
        assert s.get(f"/api/user/links/{other}{path}").status_code == 404
    assert s.post(f"/api/user/links/{other}/open-log").status_code == 404
    assert s.post(f"/api/user/links/{other}/copy-log", json={"field": "password"}).status_code == 404


def test_passwords_encrypted_and_never_in_other_responses(world, admin):
    s = rahul()
    s.get(cred_url(world["link"]))
    pages = [s.get(p).text for p in ("/api/user/dashboard", "/api/user/links", "/api/user/activity")]
    pages += [admin.get(f"/api/admin/{p}").text for p in (
        "credentials", "assignments", "links", "users", f"users/{world['rahul']['user']['id']}",
        "activity-logs?page_size=100", "dashboard/stats", "security")]
    blob = "".join(pages)
    for secret in ("rahul-site-secret", "priya-site-secret", "password_hash", "password_encrypted",
                   "$argon2"):
        assert secret not in blob
    assert "admin only note" not in "".join(pages[:3])
    with SessionLocal() as db:
        rows = list(db.scalars(select(Credential)))
        assert all("site-secret" not in r.password_encrypted for r in rows)
        logs = json.dumps([x.details for x in db.scalars(select(ActivityLog))])
        assert "secret" not in logs and "UserPass123" not in logs
        assert db.scalar(select(User.password_hash).where(User.username == "rahul")) \
            .startswith("$argon2id$")
        # A ciphertext moved to another assignment must not decrypt.
        with pytest.raises(Exception):
            decrypt_secret(rows[0].password_encrypted, rows[1].assignment_id)


@pytest.mark.parametrize("kind", ["link", "assignment", "credential"])
def test_disabling_hides_credentials(world, admin, kind):
    s = rahul()
    r = world["rahul"]
    if kind == "link":
        admin.patch(f"/api/admin/links/{world['link']['id']}/status", json={"is_active": False})
    elif kind == "assignment":
        admin.put(f"/api/admin/assignments/{r['assignment']}", json={"is_active": False})
    else:
        admin.put(f"/api/admin/credentials/{r['credential']['id']}", json={"is_active": False})
    assert s.get(cred_url(world["link"])).status_code == 404


def test_every_admin_route_rejects_users_and_anonymous(world):
    s, anon = rahul(), TestClient(app)
    routes = [r for r in __import__("app.routers.admin", fromlist=["router"]).router.routes
              if isinstance(r, APIRoute)]
    assert len(routes) > 25
    for route in routes:
        path = route.path.replace("{", "").replace("}", "")
        for name in ("user_id", "link_id", "category_id", "assignment_id", "credential_id",
                     "session_id"):
            path = path.replace(name, "1")
        for method in route.methods:
            assert anon.request(method, path).status_code == 401, (method, path)
            assert s.request(method, path, json={}).status_code == 403, (method, path)


def test_disable_user_ends_session(world, admin):
    s = rahul()
    uid = world["rahul"]["user"]["id"]
    admin.patch(f"/api/admin/users/{uid}/status", json={"is_active": False})
    assert s.get("/api/user/links").status_code == 401
    assert s.post("/api/auth/refresh", headers=CSRF).status_code == 401
    Session("rahul", "UserPass123", expect=401)


def test_refresh_rotation_and_reuse_detection(world):
    s = rahul()
    old = s.cookies.get("perlink_refresh")
    r = s.post("/api/auth/refresh", headers=CSRF)
    assert r.status_code == 200
    assert s.cookies.get("perlink_refresh") != old
    thief = TestClient(app)
    thief.cookies.set("perlink_refresh", old)
    assert thief.post("/api/auth/refresh", headers=CSRF).status_code == 401
    # Reuse kills the whole session, including the rotated token and access token.
    assert s.post("/api/auth/refresh", headers=CSRF).status_code == 401
    assert s.get("/api/auth/me").status_code == 401


def test_logout_and_csrf(world):
    s = rahul()
    assert s.post("/api/auth/refresh").status_code == 403
    assert s.post("/api/auth/refresh",
                  headers={**CSRF, "Origin": "https://evil.example"}).status_code == 403
    assert s.post("/api/auth/logout", headers=CSRF).status_code == 204
    assert s.get("/api/auth/me").status_code == 401


def test_cookie_flags(world):
    header = rahul().response.headers["set-cookie"].lower()
    assert "httponly" in header and "samesite=strict" in header and "path=/api/auth" in header


def test_password_change_and_reset(world, admin):
    s, second = rahul(), rahul()
    r = s.post("/api/auth/change-password",
               json={"current_password": "UserPass123", "new_password": "NewPass4567"})
    assert r.status_code == 200
    s.use(r.json()["access_token"])
    assert s.get("/api/auth/me").status_code == 200
    assert second.get("/api/auth/me").status_code == 401
    uid = world["rahul"]["user"]["id"]
    assert admin.post(f"/api/admin/users/{uid}/reset-password",
                      json={"new_password": "Reset12345x"}).status_code == 204
    assert s.get("/api/auth/me").status_code == 401
    Session("rahul", "Reset12345x")


def test_login_rate_limit_covers_email_and_username(world):
    for i in range(5):
        Session("rahul" if i % 2 else "rahul@example.com", "wrong-password1", expect=401)
    Session("rahul", "UserPass123", expect=429)


@pytest.mark.parametrize("url", ["javascript:alert(1)", "data:text/html,x", "ftp://example.com",
                                 "https://", "//example.com", "https://user:pw@example.com",
                                 "https://exa mple.com"])
def test_bad_urls_rejected(admin, url):
    assert admin.post("/api/admin/links", json={"name": "x", "url": url}).status_code == 422


def test_validation_errors_do_not_echo_passwords(admin):
    r = admin.post("/api/admin/users", json={"full_name": "A", "username": "abc",
                                             "email": "a@example.com", "password": "shortpw"})
    assert r.status_code == 422 and "shortpw" not in r.text


def test_delete_link_needs_confirmation(world, admin):
    path = f"/api/admin/links/{world['link']['id']}"
    r = admin.delete(path)
    assert r.status_code == 409 and r.json()["error"]["details"]["assignment_count"] == 2
    assert admin.delete(path + "?force=true").status_code == 204
    assert admin.get("/api/admin/credentials").json()["total"] == 0


def test_delete_user_and_category(world, admin):
    assert admin.delete(f"/api/admin/users/{world['rahul']['user']['id']}").status_code == 204
    assert admin.get("/api/admin/credentials").json()["total"] == 1
    assert admin.delete(f"/api/admin/categories/{world['category']['id']}").status_code == 204
    assert admin.get(f"/api/admin/links/{world['link']['id']}").json()["category_id"] is None


def test_admin_account_is_protected(admin):
    me = admin.get("/api/auth/me").json()["id"]
    assert admin.delete(f"/api/admin/users/{me}").status_code == 404
    assert admin.patch(f"/api/admin/users/{me}/status", json={"is_active": False}).status_code == 404


def test_duplicates_history_and_filters(world, admin):
    uid = world["rahul"]["user"]["id"]
    assert admin.post("/api/admin/users", json={
        "full_name": "X", "username": "RAHUL", "email": "new@example.com",
        "password": "UserPass123"}).status_code == 409
    r = admin.post("/api/admin/assignments",
                   json={"user_id": uid, "link_ids": [world["link"]["id"], world["other"]["id"]]})
    assert r.json()["skipped_existing"] == 1 and len(r.json()["created"]) == 1
    assert admin.get(f"/api/admin/assignments/history?user_id={uid}").json()["total"] == 2
    logs = admin.get("/api/admin/activity-logs?action=user.created").json()
    assert logs["total"] == 2
    assert admin.get("/api/admin/activity-logs?date_to=2000-01-01").json()["total"] == 0


def test_user_activity_is_private(world):
    rahul().get(cred_url(world["link"]))
    items = Session("priya", "UserPass123").get("/api/user/activity").json()["items"]
    assert {i["user_id"] for i in items} == {world["priya"]["user"]["id"]}
