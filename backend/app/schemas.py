import re
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import (AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints,
                      model_validator)


def _strong_password(v: str) -> str:
    if len(v) < 9 or len(v) > 128:
        raise ValueError("Password must be 9 to 128 characters")
    if not (re.search(r"[A-Za-z]", v) and re.search(r"\d", v)):
        raise ValueError("Password must contain a letter and a number")
    return v


def _web_url(v: str) -> str:
    v = v.strip()
    if any(c.isspace() or ord(c) < 32 for c in v) or "\\" in v:
        raise ValueError("URL contains invalid characters")
    try:
        parts = urlsplit(v)
        _ = parts.port  # raises on a bad port
    except ValueError as exc:
        raise ValueError("Enter a valid URL") from exc
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        raise ValueError("Only full http:// or https:// URLs are allowed")
    if parts.username or parts.password:
        raise ValueError("Do not put usernames or passwords in the URL")
    return v


def _icon(v: str) -> str:
    v = v.strip()
    if not v or re.fullmatch(r"[a-z0-9-]{1,40}", v):
        return v
    if v.lower().startswith("https://"):
        return _web_url(v)
    raise ValueError("Icon must be a built-in icon name or an https:// image URL")


Password = Annotated[str, AfterValidator(_strong_password)]
WebURL = Annotated[str, Field(max_length=2048), AfterValidator(_web_url)]
Icon = Annotated[str, Field(max_length=500), AfterValidator(_icon)]
Username = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True,
                                            pattern=r"^[A-Za-z0-9_.-]{3,50}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
ShortName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Text_ = Annotated[str, Field(max_length=2000)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginIn(Strict):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordIn(Strict):
    current_password: str = Field(max_length=128)
    new_password: Password


class UserCreate(Strict):
    full_name: Name
    email: EmailStr
    username: Username
    password: Password
    employee_id: str | None = Field(None, max_length=50)
    is_active: bool = True


class UserUpdate(Strict):
    full_name: Name
    email: EmailStr
    username: Username
    employee_id: str | None = Field(None, max_length=50)
    is_active: bool = True


class ProfileUpdate(Strict):
    full_name: Name


class StatusIn(Strict):
    is_active: bool


class ResetPasswordIn(Strict):
    new_password: Password


class CategoryIn(Strict):
    name: ShortName
    description: Text_ | None = None
    icon: Icon | None = None


class LinkIn(Strict):
    name: Name
    url: WebURL
    description: Text_ | None = None
    notes: Text_ | None = None
    category_id: int | None = None
    icon: Icon | None = None
    is_active: bool = True
    open_in_new_tab: bool = False


class AssignIn(Strict):
    user_id: int
    link_ids: list[int] = Field(min_length=1, max_length=200)


class AssignmentUpdate(Strict):
    is_active: bool


Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=320)]
Secret = Annotated[str, Field(min_length=1, max_length=1024)]


class CredentialCreate(Strict):
    assignment_id: int
    login_identifier: Identifier
    password: Secret
    instructions: Text_ | None = None
    is_active: bool = True


class CredentialUpdate(Strict):
    """Omitted fields are left unchanged."""
    login_identifier: Identifier | None = None
    password: Secret | None = None
    instructions: Text_ | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def not_empty(self):
        if not self.model_fields_set:
            raise ValueError("Nothing to update")
        return self


class CopyLogIn(Strict):
    field: Annotated[str, StringConstraints(pattern="^(username|password)$")]
