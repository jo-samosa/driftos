"""Database engine and session configuration for DriftOS.

Defaults to local SQLite (`driftos.db`) for zero-config development and swaps
cleanly to PostgreSQL (e.g., Neon) when `DATABASE_URL` is configured.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Generator
from pathlib import Path

try:
    import sqlite3  # noqa: F401
except ImportError:
    import pysqlite3  # type: ignore[import-not-found]
    import pysqlite3.dbapi2  # type: ignore[import-not-found]

    sys.modules["sqlite3"] = pysqlite3
    sys.modules["sqlite3.dbapi2"] = pysqlite3.dbapi2

from dotenv import load_dotenv
from sqlmodel import Session, SQLModel, create_engine

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

DEFAULT_SQLITE_PATH = (
    Path("/tmp/driftos.db") if os.getenv("K_SERVICE") else ROOT_DIR / "driftos.db"
)


def normalize_database_url(raw_url: str | None) -> str:
    """Normalize PostgreSQL URLs for psycopg v3 while defaulting to SQLite."""
    if not raw_url or not raw_url.strip():
        return f"sqlite:///{DEFAULT_SQLITE_PATH}"
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def build_engine(database_url: str | None = None):
    """Create a SQLModel engine appropriate for SQLite or PostgreSQL."""
    url = normalize_database_url(database_url or os.getenv("DATABASE_URL"))
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(url, echo=False, connect_args=connect_args, pool_pre_ping=True)


DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL"))
engine = build_engine(DATABASE_URL)


def init_db(target_engine=None) -> None:
    """Create all SQLModel tables and apply lightweight additive migrations safely."""
    # Import models so metadata is populated before create_all.
    from sqlalchemy import inspect, text
    from backend import models  # noqa: F401

    active_engine = target_engine or engine
    SQLModel.metadata.create_all(active_engine)

    # Additive column migrations for existing SQLite / PostgreSQL databases
    inspector = inspect(active_engine)
    table_names = set(inspector.get_table_names())
    if "orb" in table_names:
        cols = {col["name"] for col in inspector.get_columns("orb")}
        if "guide_json" not in cols:
            with active_engine.begin() as conn:
                conn.execute(text("ALTER TABLE orb ADD COLUMN guide_json TEXT"))
    if "pipelinerun" in table_names:
        p_cols = {col["name"] for col in inspector.get_columns("pipelinerun")}
        with active_engine.begin() as conn:
            if "loaded_rows_json" not in p_cols:
                conn.execute(
                    text("ALTER TABLE pipelinerun ADD COLUMN loaded_rows_json TEXT DEFAULT '[]'")
                )
            if "quarantined_rows_json" not in p_cols:
                conn.execute(
                    text(
                        "ALTER TABLE pipelinerun ADD COLUMN quarantined_rows_json TEXT DEFAULT '[]'"
                    )
                )


def get_session() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLModel session."""
    with Session(engine) as session:
        yield session


def get_database_dialect() -> str:
    """Return a clean dialect label ('sqlite' or 'postgresql') without leaking creds."""
    return "sqlite" if DATABASE_URL.startswith("sqlite") else "postgresql"
