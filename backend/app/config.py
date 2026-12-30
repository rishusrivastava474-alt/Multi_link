import base64
from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"
    database_url: str = "sqlite:///./perlink.db"
    jwt_secret: str
    encryption_key: str  # base64 of exactly 32 random bytes
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    cors_origins: str = "http://localhost:5173"
    cookie_secure: bool = True
    cookie_samesite: str = "strict"
    # Number of reverse proxies that append to X-Forwarded-For in front of the app.
    trusted_proxy_hops: int = 0
    login_window_minutes: int = 15
    login_max_failures: int = 5  # per account from one IP
    login_max_failures_per_ip: int = 30
    login_max_failures_per_account: int = 25  # across all IPs
    # Attendance and the "Are you active?" check (applies to users, not the admin)
    app_timezone: str = "Asia/Kolkata"
    presence_interval_minutes: int = 60
    presence_response_seconds: int = 60
    presence_grace_seconds: int = 60  # server allowance for slow networks and background tabs
    admin_email: str | None = None
    admin_username: str = "admin"
    admin_password: str | None = None

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, v: str) -> str:
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    @field_validator("encryption_key")
    @classmethod
    def check_key(cls, v: str) -> str:
        try:
            raw = base64.b64decode(v, validate=True)
        except Exception as exc:
            raise ValueError("ENCRYPTION_KEY must be base64") from exc
        if len(raw) != 32:
            raise ValueError("ENCRYPTION_KEY must decode to exactly 32 bytes")
        return v

    @field_validator("jwt_secret")
    @classmethod
    def check_secret(cls, v: str) -> str:
        if len(v) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters")
        return v

    @model_validator(mode="after")
    def production_rules(self):
        if self.environment == "production":
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
            if self.database_url.startswith("sqlite"):
                raise ValueError("Use PostgreSQL in production, not SQLite")
        if "*" in self.cors_origins:
            raise ValueError("CORS_ORIGINS cannot contain '*' because cookies are used")
        return self

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
