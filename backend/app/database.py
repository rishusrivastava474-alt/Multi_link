from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import get_settings

url = get_settings().database_url
is_sqlite = url.startswith("sqlite")
engine = create_engine(
    url,
    pool_pre_ping=True,
    # No server-side prepared statements, so pooled (PgBouncer) connections work.
    connect_args={"check_same_thread": False} if is_sqlite else {"prepare_threshold": None},
)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(conn, _record):
        conn.execute("PRAGMA foreign_keys=ON")

SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
