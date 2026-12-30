import base64
import hashlib
import os
import secrets
from datetime import timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import get_settings
from .models import now

hasher = PasswordHasher()  # Argon2id by default
# Verified when the account does not exist, so response time does not reveal it.
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))


def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return hasher.verify(password_hash, password)
    except (Argon2Error, InvalidHashError):
        return False


def _cipher() -> AESGCM:
    return AESGCM(base64.b64decode(get_settings().encryption_key))


def _aad(assignment_id: int) -> bytes:
    # Binds the ciphertext to one assignment: copying it to another row fails.
    return f"perlink:assignment:{assignment_id}".encode()


def encrypt_secret(plaintext: str, assignment_id: int) -> str:
    nonce = os.urandom(12)
    sealed = _cipher().encrypt(nonce, plaintext.encode(), _aad(assignment_id))
    return base64.b64encode(nonce + sealed).decode()


def decrypt_secret(blob: str, assignment_id: int) -> str:
    raw = base64.b64decode(blob)
    return _cipher().decrypt(raw[:12], raw[12:], _aad(assignment_id)).decode()


def create_access_token(user_id: int, role: str, token_version: int, family_id: str) -> str:
    s = get_settings()
    issued = now()
    return jwt.encode(
        {"sub": str(user_id), "role": role, "ver": token_version, "sid": family_id,
         "type": "access", "iat": issued,
         "exp": issued + timedelta(minutes=s.access_token_minutes)},
        s.jwt_secret, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    payload = jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"],
                         options={"require": ["exp", "sub", "sid", "ver"]})
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("wrong token type")
    return payload


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
