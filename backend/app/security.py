"""Authentication: PBKDF2 password hashing + JWT (HS256) access tokens.

Own auth per PDF §4 (JWT for authentication) — no third-party auth provider.
Tokens carry `sub` = users.id. AUTH_DISABLED=true (local dev only) maps every
request to a seeded dev user so the server can run token-less on a laptop.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import User

bearer_scheme = HTTPBearer(auto_error=False)
_PBKDF2_ITERATIONS = 390_000
_DEV_EMAIL = "dev@fitai.local"


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _PBKDF2_ITERATIONS)
    return "pbkdf2_sha256${}${}${}".format(
        _PBKDF2_ITERATIONS,
        base64.b64encode(salt).decode(),
        base64.b64encode(digest).decode(),
    )


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iterations, salt_b64, digest_b64 = stored.split("$", 3)
        candidate = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), base64.b64decode(salt_b64), int(iterations)
        )
        return hmac.compare_digest(candidate, base64.b64decode(digest_b64))
    except Exception:
        return False


def create_access_token(user: User) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.id,
        "email": user.email,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def verify_token(token: str | None) -> dict[str, Any]:
    settings = get_settings()
    if settings.auth_disabled:
        return {"sub": "dev", "email": _DEV_EMAIL, "dev": True}
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], options={"verify_aud": False})
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc


def get_or_create_dev_user(db: Session) -> User:
    user = db.query(User).filter(User.email == _DEV_EMAIL).one_or_none()
    if user is None:
        user = User(email=_DEV_EMAIL, password_hash=hash_password(secrets.token_urlsafe(24)), full_name="Dev User")
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    request: Request = None,  # noqa: B008 - reserved for request-scoped data
    db: Session = Depends(get_db),
) -> User:
    settings = get_settings()
    if settings.auth_disabled:
        return get_or_create_dev_user(db)
    token = credentials.credentials if credentials else None
    payload = verify_token(token)
    user = db.query(User).filter(User.id == payload.get("sub")).one_or_none() if db else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User no longer exists")
    return user
