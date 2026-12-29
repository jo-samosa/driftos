"""DriftOS FastAPI application entrypoint."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session

from backend.database import engine, get_database_dialect, get_session, init_db
from backend.models import ProfileResponse, ProfileUpdate
from backend.routers import ideas, memories, orbs, pipelines, timeline
from backend.seed import seed_database
from backend.services.ai_assistant import is_ai_enabled
from backend.services.firebase_auth import (
    is_auth_required,
    load_firebase_web_config,
    require_writer,
)
from backend.services.firestore_store import (
    get_active_firestore_store,
    init_firestore_persistence,
)
from backend.services.xp_engine import build_profile_response, get_or_create_profile

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    store = init_firestore_persistence(engine)
    hydrated_total = 0
    if store is not None:
        hydrated = store.hydrate_to_sqlite(engine)
        hydrated_total = sum(hydrated.values())
    if hydrated_total == 0 and os.getenv("DRIFTOS_AUTO_SEED", "1") == "1":
        seed_database()
    yield


app = FastAPI(
    title="DriftOS API",
    description="Gamified personal skill-growth, Memory Vault, and scheduled ETL hub.",
    version="1.0.0",
    lifespan=lifespan,
)

raw_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080",
)
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(orbs.router)
app.include_router(memories.router)
app.include_router(pipelines.router)
app.include_router(ideas.router)
app.include_router(timeline.router)


@app.get("/api/health", tags=["system"])
def health_check() -> dict[str, object]:
    """Liveness and capability check."""
    store = get_active_firestore_store()
    return {
        "status": "ok",
        "service": "driftos",
        "database": get_database_dialect(),
        "persistence": f"firestore:{store.database_id}" if store else get_database_dialect(),
        "auth_required": is_auth_required(),
        "ai_enabled": is_ai_enabled(),
    }


@app.get("/api/auth/config", tags=["system"])
def read_auth_config() -> dict[str, object]:
    """Return public Firebase Web SDK configuration and auth requirement state."""
    store = get_active_firestore_store()
    return {
        "auth_required": is_auth_required(),
        "firebase_config": load_firebase_web_config(),
        "persistence": "firestore" if store else get_database_dialect(),
        "firestore_database_id": store.database_id if store else None,
    }


@app.get("/api/profile", response_model=ProfileResponse, tags=["profile"])
def read_profile(session: Session = Depends(get_session)) -> ProfileResponse:
    """Return user level, Momentum Meter, Track XP pills, and Hyperwidget URLs."""
    return build_profile_response(session, ai_enabled=is_ai_enabled())


@app.patch(
    "/api/profile",
    response_model=ProfileResponse,
    tags=["profile"],
    dependencies=[Depends(require_writer)],
)
def update_profile(
    payload: ProfileUpdate,
    session: Session = Depends(get_session),
) -> ProfileResponse:
    """Update saved Gemini Gem or Google NotebookLM target URLs."""
    profile = get_or_create_profile(session)
    if payload.notebook_url is not None and payload.notebook_url.strip():
        profile.notebook_url = payload.notebook_url.strip()
    if payload.gemini_url is not None and payload.gemini_url.strip():
        profile.gemini_url = payload.gemini_url.strip()
    session.add(profile)
    session.commit()
    session.refresh(profile)
    return build_profile_response(session, ai_enabled=is_ai_enabled())


# Serve compiled frontend bundle automatically when present (Cloud Run & single-port preview)
if (FRONTEND_DIST_DIR / "assets").is_dir():
    app.mount(
        "/assets",
        StaticFiles(directory=FRONTEND_DIST_DIR / "assets"),
        name="assets",
    )


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str):
    """Serve frontend static files or fall back to index.html for client-side routing."""
    if full_path.startswith("api/") or full_path in ("docs", "redoc", "openapi.json"):
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Not found")

    if FRONTEND_DIST_DIR.is_dir():
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if (
            full_path
            and candidate.is_file()
            and str(candidate).startswith(str(FRONTEND_DIST_DIR.resolve()))
        ):
            return FileResponse(candidate)
        index_html = FRONTEND_DIST_DIR / "index.html"
        if index_html.is_file():
            return FileResponse(index_html)

    return {
        "service": "DriftOS API",
        "docs": "/docs",
        "health": "/api/health",
    }
