"""Firebase Admin initialization, public Web SDK config loader, and ID-token auth guard.

Zero-config local dev / pytest mode:
- When `DRIFTOS_REQUIRE_AUTH` is unset or `0`, write endpoints allow local requests
  without requiring Firebase sign-in.
- In production (Cloud Run), set `DRIFTOS_REQUIRE_AUTH=1` (and optionally
  `DRIFTOS_OWNER_EMAIL`) so every mutation verifies a Firebase Auth Google Sign-In
  ID token via the Firebase Admin SDK.
"""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from fastapi import Header, HTTPException

logger = logging.getLogger("driftos.auth")

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
APPLET_CONFIG_PATH = ROOT_DIR / "firebase-applet-config.json"

PUBLIC_CONFIG_KEYS: tuple[str, ...] = (
    "apiKey",
    "appId",
    "authDomain",
    "messagingSenderId",
    "projectId",
    "storageBucket",
    "firestoreDatabaseId",
)

_firebase_app = None
_synced_user_uids: set[str] = set()


@dataclass(frozen=True)
class AuthenticatedUser:
    uid: str
    email: Optional[str] = None
    name: Optional[str] = None
    picture: Optional[str] = None
    email_verified: bool = False


def load_firebase_web_config() -> Optional[dict[str, str]]:
    """Return safe public Firebase Web SDK config if present on disk or env."""
    if APPLET_CONFIG_PATH.is_file():
        try:
            raw = json.loads(APPLET_CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict) and raw.get("apiKey") and raw.get("projectId"):
                return {
                    key: str(raw[key])
                    for key in PUBLIC_CONFIG_KEYS
                    if raw.get(key) is not None and str(raw[key]).strip() != ""
                }
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Could not parse firebase-applet-config.json: %s", exc)

    api_key = os.getenv("FIREBASE_API_KEY", "").strip()
    project_id = os.getenv("FIREBASE_PROJECT_ID", "").strip()
    app_id = os.getenv("FIREBASE_APP_ID", "").strip()
    auth_domain = os.getenv("FIREBASE_AUTH_DOMAIN", "").strip()
    if api_key and project_id and app_id and auth_domain:
        cfg: dict[str, str] = {
            "apiKey": api_key,
            "projectId": project_id,
            "appId": app_id,
            "authDomain": auth_domain,
        }
        if db_id := os.getenv("FIRESTORE_DATABASE_ID", "").strip():
            cfg["firestoreDatabaseId"] = db_id
        return cfg
    return None


def get_firebase_project_id() -> Optional[str]:
    """Resolve active GCP / Firebase project ID from env or firebase-applet-config.json."""
    env_proj = (
        os.getenv("FIREBASE_PROJECT_ID")
        or os.getenv("GOOGLE_CLOUD_PROJECT")
        or os.getenv("GCLOUD_PROJECT")
        or ""
    ).strip()
    if env_proj:
        return env_proj
    cfg = load_firebase_web_config()
    return cfg.get("projectId") if cfg else None


def get_firestore_database_id() -> Optional[str]:
    """Return named Firestore Enterprise DB ID when cloud persistence is enabled.

    - Explicitly enabled whenever `FIRESTORE_DATABASE_ID` is set.
    - Automatically enabled on Cloud Run (`K_SERVICE` set) or when
      `DRIFTOS_USE_FIRESTORE=1` if `firebase-applet-config.json` defines
      `firestoreDatabaseId`.
    - Returns `None` for zero-config local SQLite dev and pytest.
    """
    explicit = os.getenv("FIRESTORE_DATABASE_ID", "").strip()
    if explicit:
        return explicit

    use_cloud = os.getenv("DRIFTOS_USE_FIRESTORE", "").strip() == "1" or bool(
        os.getenv("K_SERVICE", "").strip()
    )
    if not use_cloud:
        return None

    cfg = load_firebase_web_config()
    db_id = (cfg or {}).get("firestoreDatabaseId", "").strip()
    return db_id or None


def is_auth_required() -> bool:
    """Return True when write endpoints require a verified Firebase ID token."""
    raw = os.getenv("DRIFTOS_REQUIRE_AUTH", "").strip().lower()
    if raw in ("1", "true", "yes"):
        return True
    if raw in ("0", "false", "no"):
        return False
    # Default to requiring Firebase Auth on Cloud Run when Firebase config is present.
    return bool(os.getenv("K_SERVICE", "").strip()) and load_firebase_web_config() is not None


def get_owner_email() -> Optional[str]:
    """Return normalized owner email restricting workspace mutations, if configured."""
    raw = os.getenv("DRIFTOS_OWNER_EMAIL", "").strip().lower()
    return raw or None


def get_firebase_app():
    """Initialize and return the shared Firebase Admin app using ADC."""
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    import firebase_admin

    try:
        _firebase_app = firebase_admin.get_app()
        return _firebase_app
    except ValueError:
        pass

    options: dict[str, Any] = {}
    project_id = get_firebase_project_id()
    if project_id:
        options["projectId"] = project_id

    _firebase_app = firebase_admin.initialize_app(options=options or None)
    return _firebase_app


def verify_firebase_id_token(id_token: str) -> dict[str, Any]:
    """Verify a Firebase Auth ID token via the Firebase Admin SDK."""
    from firebase_admin import auth as firebase_auth

    app = get_firebase_app()
    return firebase_auth.verify_id_token(id_token, app=app)


def require_writer(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Optional[AuthenticatedUser]:
    """FastAPI dependency protecting mutating endpoints with Firebase Auth."""
    if not is_auth_required():
        return None

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Sign in with Google to save changes in DriftOS.",
        )

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Sign in with Google to save changes in DriftOS.",
        )

    try:
        decoded = verify_firebase_id_token(token)
    except Exception as exc:
        logger.warning("Firebase token verification failed: %s", exc)
        raise HTTPException(
            status_code=401,
            detail="Session expired or invalid Google sign-in token. Please sign in again.",
        ) from exc

    email = (decoded.get("email") or "").strip().lower() or None
    email_verified = bool(decoded.get("email_verified", False))
    uid = str(decoded.get("uid") or decoded.get("sub") or "").strip()
    if not uid:
        raise HTTPException(status_code=401, detail="Invalid Firebase user identity.")

    if not email_verified:
        raise HTTPException(
            status_code=403,
            detail="A verified Google account email is required to save changes.",
        )

    owner_email = get_owner_email()
    if owner_email and email != owner_email:
        raise HTTPException(
            status_code=403,
            detail="Read-only portfolio view — sign in with the workspace owner account to save changes.",
        )

    user = AuthenticatedUser(
        uid=uid,
        email=email,
        name=decoded.get("name"),
        picture=decoded.get("picture"),
        email_verified=email_verified,
    )

    # Record owner UID on active Firestore store and ensure non-PII /users/{uid} doc exists.
    from backend.services.firestore_store import get_active_firestore_store

    store = get_active_firestore_store()
    if store is not None:
        store.set_active_owner_id(user.uid)
        if user.uid not in _synced_user_uids:
            try:
                store.upsert_user_profile(
                    uid=user.uid,
                    display_name=user.name or "DriftOS Owner",
                    photo_url=user.picture,
                    role="owner",
                )
                _synced_user_uids.add(user.uid)
            except Exception as exc:
                logger.warning("Non-fatal error syncing /users/%s doc: %s", user.uid, exc)

    return user
