from datetime import timedelta

from sqlalchemy import update

from app.database import SessionLocal
from app.models import RefreshToken, now

from .conftest import CSRF, Session


def age_sessions(**delta):
    with SessionLocal() as db:
        db.execute(update(RefreshToken).values(confirmed_at=now() - timedelta(**delta)))
        db.commit()


def records(session):
    return session.get("/api/attendance").json()["items"]


def test_login_marks_attendance_once_per_day(world, admin):
    first = records(Session("rahul", "UserPass123"))
    second = records(Session("rahul", "UserPass123"))
    assert len(second) == 1 and second[0]["login_at"] == first[0]["login_at"]
    assert records(Session("priya", "UserPass123"))[0]["user_id"] == world["priya"]["user"]["id"]
    assert admin.get("/api/attendance").json()["total"] == 2  # admin is not tracked


def test_user_cannot_read_others_attendance(world):
    Session("priya", "UserPass123")
    s = Session("rahul", "UserPass123")
    rows = s.get(f"/api/attendance?user_id={world['priya']['user']['id']}").json()["items"]
    assert {r["user_id"] for r in rows} == {world["rahul"]["user"]["id"]}


def test_answering_the_check_keeps_the_session(world):
    s = Session("rahul", "UserPass123")
    assert s.response.json()["presence"]["response_seconds"] == 60
    age_sessions(minutes=60, seconds=5)
    assert s.get("/api/auth/presence").json()["check_in_seconds"] == 0
    assert s.post("/api/auth/presence").json()["check_in_seconds"] > 3500


def test_unanswered_check_ends_session_on_server(world, admin):
    s = Session("rahul", "UserPass123")
    age_sessions(minutes=62)
    assert s.post("/api/auth/presence").status_code == 401
    assert s.post("/api/auth/refresh", headers=CSRF).status_code == 401
    assert admin.get("/api/attendance").json()["items"][0]["logout_reason"] == "no_response"


def test_abandoned_session_is_closed_when_admin_looks(world, admin):
    Session("rahul", "UserPass123")
    age_sessions(hours=3)
    admin = Session("admin@example.com", "AdminPass123")
    assert admin.get("/api/attendance").json()["items"][0]["logout_reason"] == "no_response"


def test_refresh_does_not_reset_the_hour(world):
    s = Session("rahul", "UserPass123")
    age_sessions(minutes=30)
    r = s.post("/api/auth/refresh", headers=CSRF).json()
    assert r["presence"]["check_in_seconds"] <= 1800


def test_logout_reason_recorded_and_admin_never_checked(world, admin):
    s = Session("rahul", "UserPass123")
    s.post("/api/auth/logout?reason=no_response", headers=CSRF)
    assert admin.get("/api/attendance").json()["items"][0]["logout_reason"] == "no_response"
    assert admin.response.json()["presence"] is None
    age_sessions(hours=3)
    assert admin.get("/api/auth/me").status_code == 200
