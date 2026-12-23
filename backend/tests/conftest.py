import base64
import os
import tempfile

# Configure before the app is imported. Set TEST_DATABASE_URL to run against PostgreSQL.
os.environ.update(
    ENVIRONMENT="test",
    DATABASE_URL=os.environ.get("TEST_DATABASE_URL")
    or f"sqlite:///{tempfile.mkdtemp()}/test.db",
    JWT_SECRET="test-secret-" * 4,
    ENCRYPTION_KEY=base64.b64encode(os.urandom(32)).decode(),
    COOKIE_SECURE="false",
    CORS_ORIGINS="http://testserver",
    ADMIN_EMAIL="admin@example.com",
    ADMIN_PASSWORD="AdminPass123",
    TRUSTED_PROXY_HOPS="0",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402

CSRF = {"X-Requested-With": "PerLink"}


class Session:
    def __init__(self, identifier, password, expect=200):
        self.client = TestClient(app)
        self.response = self.client.post("/api/auth/login", headers=CSRF,
                                         json={"identifier": identifier, "password": password})
        assert self.response.status_code == expect, self.response.text
        if expect == 200:
            self.use(self.response.json()["access_token"])

    def use(self, token):
        self.client.headers["Authorization"] = f"Bearer {token}"

    def __getattr__(self, name):
        return getattr(self.client, name)


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    from app.bootstrap import ensure_admin
    ensure_admin()
    yield


@pytest.fixture
def admin():
    return Session("admin@example.com", "AdminPass123")


@pytest.fixture
def world(admin):
    """Two users with separate credentials for the same link."""
    def post(path, **data):
        r = admin.post(f"/api/admin/{path}", json=data)
        assert r.status_code == 201, r.text
        return r.json()

    cat = post("categories", name="HR", icon="users")
    link = post("links", name="Recruitment", url="https://jobs.example.com", category_id=cat["id"],
                notes="admin only note")
    other = post("links", name="Invoices", url="https://inv.example.com")
    out = {"link": link, "other": other, "category": cat}
    for key, secret in (("rahul", "rahul-site-secret"), ("priya", "priya-site-secret")):
        user = post("users", full_name=key.title(), username=key, email=f"{key}@example.com",
                    password="UserPass123")
        aid = post("assignments", user_id=user["id"], link_ids=[link["id"]])["created"][0]
        cred = post("credentials", assignment_id=aid, login_identifier=f"{key}@site.com",
                    password=secret)
        out[key] = {"user": user, "assignment": aid, "credential": cred, "secret": secret}
    return out
