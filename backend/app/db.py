"""PostgreSQL access via SQLAlchemy.

DATABASE_URL points at plain PostgreSQL (PDF §4), e.g.
postgresql+psycopg://fitai:fitai@localhost:5432/fitai  (docker-compose.yml).
SQLite URLs are accepted for tests only — models are dialect-portable apart
from JSONB columns, which degrade to JSON off-PostgreSQL.
"""
from __future__ import annotations

from collections.abc import Iterator
from datetime import date, datetime

from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker

from .config import get_settings

Base = declarative_base()

_engine = None
_session_factory = None


def _normalize_database_url(url: str) -> str:
    """Accept hosted-Postgres URLs (Railway/Heroku style) and force the psycopg v3 driver."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def get_engine():
    global _engine, _session_factory
    url = _normalize_database_url(get_settings().database_url)
    if not url:
        return None
    if _engine is None:
        connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
        _engine = create_engine(url, pool_pre_ping=True, future=True, connect_args=connect_args)
        _session_factory = sessionmaker(bind=_engine, future=True, expire_on_commit=False)
    return _engine


def get_session_factory():
    get_engine()
    return _session_factory


def get_db() -> Iterator:
    factory = get_session_factory()
    if factory is None:  # pure-compute mode (no DATABASE_URL)
        yield None
        return
    session = factory()
    try:
        yield session
    finally:
        session.close()


def init_db() -> None:
    """Create tables if missing (idempotent). Canonical DDL: db/schema.sql."""
    from . import models  # noqa: F401  (registers mappers)

    engine = get_engine()
    if engine is not None:
        Base.metadata.create_all(engine)


def check_database() -> str:
    """Return 'unconfigured' | 'ok' | 'unreachable' — never raises."""
    engine = get_engine()
    if engine is None:
        return "unconfigured"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "ok"
    except Exception:
        return "unreachable"


def serialize(obj) -> dict:
    """Model -> JSON-safe dict matching the row shapes the UI expects (dates as ISO strings)."""
    out: dict = {}
    for col in obj.__table__.columns:
        value = getattr(obj, col.name)
        if isinstance(value, datetime):
            value = value.isoformat()
        elif isinstance(value, date):
            value = value.isoformat()
        out[col.name] = value
    return out
