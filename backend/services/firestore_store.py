"""Persistent Firestore write-through sync & startup hydration for DriftOS.

Keeps local zero-config SQLite + SQLModel queries fast and 100% compatible with
existing endpoints/tests, while durably persisting every Orb, Memory,
PipelineRun, IdeaNode, and UserProfile document into a named Cloud Firestore
Enterprise database (`driftos-db`) on Cloud Run.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import event
from sqlmodel import Session, select

from backend.models import IdeaNode, Memory, Orb, PipelineRun, UserProfile, utc_now

logger = logging.getLogger("driftos.firestore")

MODEL_COLLECTIONS: dict[type, str] = {
    UserProfile: "profiles",
    Orb: "orbs",
    Memory: "memories",
    PipelineRun: "pipeline_runs",
    IdeaNode: "ideas",
}

_active_store: Optional["FirestoreStore"] = None
_attached_engines: set[int] = set()


def _to_iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _parse_dt(value: Any, fallback: Optional[datetime] = None) -> Optional[datetime]:
    if value is None:
        return fallback
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            return fallback
    return fallback


def model_to_firestore_doc(obj: Any, owner_id: str) -> dict[str, Any]:
    """Serialize a SQLModel entity into a camelCase Firestore document matching firebase-blueprint.json."""
    now_iso = _to_iso(utc_now()) or ""
    if isinstance(obj, UserProfile):
        return {
            "id": int(obj.id or 1),
            "ownerId": owner_id,
            "totalXp": int(obj.total_xp),
            "level": int(obj.level),
            "momentum": int(obj.momentum),
            "notebookUrl": str(obj.notebook_url),
            "geminiUrl": str(obj.gemini_url),
            "updatedAt": now_iso,
        }

    if isinstance(obj, Orb):
        doc: dict[str, Any] = {
            "id": int(obj.id or 0),
            "ownerId": owner_id,
            "title": str(obj.title),
            "description": str(obj.description or ""),
            "track": str(obj.track),
            "effortMins": int(obj.effort_mins),
            "xpReward": int(obj.xp_reward),
            "status": str(obj.status),
            "source": str(obj.source),
            "posX": float(obj.pos_x),
            "posY": float(obj.pos_y),
            "createdAt": _to_iso(obj.created_at) or now_iso,
        }
        if obj.guide_json:
            doc["guideJson"] = str(obj.guide_json)
        completed_iso = _to_iso(obj.completed_at)
        if completed_iso:
            doc["completedAt"] = completed_iso
        return doc

    if isinstance(obj, Memory):
        doc = {
            "id": int(obj.id or 0),
            "ownerId": owner_id,
            "content": str(obj.content),
            "tags": str(obj.tags or ""),
            "pinned": bool(obj.pinned),
            "createdAt": _to_iso(obj.created_at) or now_iso,
        }
        if obj.ai_summary:
            doc["aiSummary"] = str(obj.ai_summary)
        if obj.track:
            doc["track"] = str(obj.track)
        return doc

    if isinstance(obj, PipelineRun):
        doc = {
            "id": int(obj.id or 0),
            "ownerId": owner_id,
            "pipelineName": str(obj.pipeline_name),
            "runStatus": str(obj.run_status),
            "rowsExtracted": int(obj.rows_extracted),
            "rowsLoaded": int(obj.rows_loaded),
            "rowsQuarantined": int(obj.rows_quarantined),
            "anomaliesJson": str(obj.anomalies_json or "[]"),
            "reviewed": bool(obj.reviewed),
            "ranAt": _to_iso(obj.ran_at) or now_iso,
        }
        if obj.loaded_rows_json and obj.loaded_rows_json != "[]":
            doc["loadedRowsJson"] = str(obj.loaded_rows_json)
        if obj.quarantined_rows_json and obj.quarantined_rows_json != "[]":
            doc["quarantinedRowsJson"] = str(obj.quarantined_rows_json)
        if obj.run_key:
            doc["runKey"] = str(obj.run_key)
        if obj.review_notes:
            doc["reviewNotes"] = str(obj.review_notes)
        return doc

    if isinstance(obj, IdeaNode):
        doc = {
            "id": int(obj.id or 0),
            "ownerId": owner_id,
            "title": str(obj.title),
            "category": str(obj.category),
            "track": str(obj.track),
            "stage": str(obj.stage),
            "notes": str(obj.notes or ""),
            "updatedAt": _to_iso(obj.updated_at) or now_iso,
        }
        if obj.linked_url:
            doc["linkedUrl"] = str(obj.linked_url)
        return doc

    raise TypeError(f"Unsupported model type for Firestore sync: {type(obj)!r}")


def firestore_doc_to_model(model_cls: type, doc_id: str, data: dict[str, Any]) -> Any:
    """Deserialize a Firestore document back into a SQLModel instance."""
    raw_id = data.get("id")
    entity_id = int(raw_id) if raw_id is not None else int(doc_id)

    if model_cls is UserProfile:
        return UserProfile(
            id=entity_id,
            total_xp=int(data.get("totalXp", 0)),
            level=int(data.get("level", 1)),
            momentum=int(data.get("momentum", 48)),
            notebook_url=str(data.get("notebookUrl", "https://notebooklm.google.com/")),
            gemini_url=str(data.get("geminiUrl", "https://gemini.google.com/app")),
        )

    if model_cls is Orb:
        return Orb(
            id=entity_id,
            title=str(data.get("title", "Untitled Orb")),
            description=str(data.get("description", "")),
            track=str(data.get("track", "wildcard")),
            effort_mins=int(data.get("effortMins", 15)),
            xp_reward=int(data.get("xpReward", 75)),
            status=str(data.get("status", "floating")),
            source=str(data.get("source", "manual")),
            pos_x=float(data.get("posX", 50.0)),
            pos_y=float(data.get("posY", 50.0)),
            guide_json=data.get("guideJson"),
            created_at=_parse_dt(data.get("createdAt"), fallback=utc_now()) or utc_now(),
            completed_at=_parse_dt(data.get("completedAt"), fallback=None),
        )

    if model_cls is Memory:
        return Memory(
            id=entity_id,
            content=str(data.get("content", "")),
            ai_summary=data.get("aiSummary"),
            tags=str(data.get("tags", "")),
            track=data.get("track"),
            pinned=bool(data.get("pinned", False)),
            created_at=_parse_dt(data.get("createdAt"), fallback=utc_now()) or utc_now(),
        )

    if model_cls is PipelineRun:
        return PipelineRun(
            id=entity_id,
            run_key=data.get("runKey"),
            pipeline_name=str(data.get("pipelineName", "weekly-synthetic-claims-etl")),
            run_status=str(data.get("runStatus", "SUCCESS")),
            rows_extracted=int(data.get("rowsExtracted", 0)),
            rows_loaded=int(data.get("rowsLoaded", 0)),
            rows_quarantined=int(data.get("rowsQuarantined", 0)),
            anomalies_json=str(data.get("anomaliesJson", "[]")),
            loaded_rows_json=str(data.get("loadedRowsJson") or "[]"),
            quarantined_rows_json=str(data.get("quarantinedRowsJson") or "[]"),
            reviewed=bool(data.get("reviewed", False)),
            review_notes=data.get("reviewNotes"),
            ran_at=_parse_dt(data.get("ranAt"), fallback=utc_now()) or utc_now(),
        )

    if model_cls is IdeaNode:
        return IdeaNode(
            id=entity_id,
            title=str(data.get("title", "Untitled Idea")),
            category=str(data.get("category", "skill_milestone")),
            track=str(data.get("track", "portfolio")),
            stage=str(data.get("stage", "spark")),
            notes=str(data.get("notes", "")),
            linked_url=data.get("linkedUrl"),
            updated_at=_parse_dt(data.get("updatedAt"), fallback=utc_now()) or utc_now(),
        )

    raise TypeError(f"Unsupported model class: {model_cls!r}")


class FirestoreStore:
    """Thin batch-oriented Firestore persistence layer for DriftOS."""

    def __init__(self, database_id: str, client: Any = None) -> None:
        self.database_id = database_id
        self._client = client
        self._owner_id = os.getenv("DRIFTOS_DEFAULT_OWNER_ID", "owner").strip() or "owner"

    @property
    def client(self):
        if self._client is None:
            from firebase_admin import firestore as fb_firestore
            from backend.services.firebase_auth import get_firebase_app

            app = get_firebase_app()
            self._client = fb_firestore.client(app=app, database_id=self.database_id)
        return self._client

    @property
    def owner_id(self) -> str:
        return self._owner_id

    def set_active_owner_id(self, uid: str) -> None:
        if uid and uid.strip():
            self._owner_id = uid.strip()

    def upsert_user_profile(
        self,
        uid: str,
        display_name: str,
        photo_url: Optional[str] = None,
        role: str = "owner",
    ) -> None:
        """Create or refresh the non-PII /users/{uid} document."""
        doc_ref = self.client.collection("users").document(uid)
        snap = doc_ref.get()
        payload: dict[str, Any] = {
            "uid": uid,
            "displayName": (display_name or "DriftOS User")[:100],
            "role": role,
        }
        if photo_url:
            payload["photoURL"] = photo_url[:2048]
        if snap.exists:
            existing = snap.to_dict() or {}
            payload["createdAt"] = existing.get("createdAt") or (_to_iso(utc_now()) or "")
            doc_ref.set(payload, merge=True)
        else:
            payload["createdAt"] = _to_iso(utc_now()) or ""
            doc_ref.set(payload)

    def commit_changes(
        self,
        upserts: dict[tuple[str, str], dict[str, Any]],
        deletes: set[tuple[str, str]],
    ) -> None:
        """Atomically persist pending upserts and deletes to Firestore in <=450-op batches."""
        ops: list[tuple[str, str, str, Optional[dict[str, Any]]]] = []
        for (coll, doc_id), payload in upserts.items():
            ops.append(("set", coll, doc_id, payload))
        for coll, doc_id in deletes:
            ops.append(("delete", coll, doc_id, None))

        if not ops:
            return

        chunk_size = 450
        for idx in range(0, len(ops), chunk_size):
            batch = self.client.batch()
            for kind, coll, doc_id, payload in ops[idx : idx + chunk_size]:
                ref = self.client.collection(coll).document(doc_id)
                if kind == "set" and payload is not None:
                    batch.set(ref, payload)
                elif kind == "delete":
                    batch.delete(ref)
            batch.commit()

    def hydrate_to_sqlite(self, target_engine) -> dict[str, int]:
        """Pull all canonical documents from Firestore into SQLite on container cold start.

        Validates that each document's path ID matches its canonical integer `id`
        (and singleton `1` for profiles) and resolves the active workspace owner UID
        only from Admin-provisioned `/users` docs with `role == 'owner'`.
        """
        counts: dict[str, int] = {coll: 0 for coll in MODEL_COLLECTIONS.values()}
        fetched: list[tuple[type, str, dict[str, Any]]] = []

        # Resolve trusted owner UID only from Admin-SDK-written /users docs with role == "owner"
        try:
            for user_snap in self.client.collection("users").stream():
                user_data = user_snap.to_dict()
                if (
                    isinstance(user_data, dict)
                    and user_data.get("role") == "owner"
                    and str(user_data.get("uid") or "") == user_snap.id
                ):
                    self._owner_id = user_snap.id
                    break
        except Exception as exc:
            logger.debug("Skipping /users owner lookup during hydration: %s", exc)

        for model_cls, coll_name in MODEL_COLLECTIONS.items():
            for snap in self.client.collection(coll_name).stream():
                data = snap.to_dict()
                if not isinstance(data, dict):
                    continue
                raw_id = data.get("id")
                if raw_id is None or str(raw_id) != snap.id:
                    logger.warning(
                        "Skipping non-canonical Firestore doc %s/%s (id=%r)",
                        coll_name,
                        snap.id,
                        raw_id,
                    )
                    continue
                if model_cls is UserProfile and snap.id != "1":
                    logger.warning("Skipping non-singleton profile doc profiles/%s", snap.id)
                    continue
                fetched.append((model_cls, snap.id, data))

        if not fetched:
            return counts

        with Session(target_engine) as session:
            session.info["skip_firestore_sync"] = True
            for model_cls, doc_id, data in fetched:
                try:
                    entity = firestore_doc_to_model(model_cls, doc_id, data)
                except Exception as exc:
                    logger.warning(
                        "Skipping malformed Firestore doc %s/%s: %s",
                        MODEL_COLLECTIONS[model_cls],
                        doc_id,
                        exc,
                    )
                    continue
                session.merge(entity)
                counts[MODEL_COLLECTIONS[model_cls]] += 1
            session.commit()

        logger.info("Hydrated DriftOS SQLite cache from Firestore (%s): %s", self.database_id, counts)
        return counts

    def push_all_from_sqlite(self, target_engine) -> int:
        """Push all local SQLite rows to Firestore (used after initial cold-start seed)."""
        upserts: dict[tuple[str, str], dict[str, Any]] = {}
        with Session(target_engine) as session:
            for model_cls, coll_name in MODEL_COLLECTIONS.items():
                rows = session.exec(select(model_cls)).all()
                for row in rows:
                    if row.id is None:
                        continue
                    upserts[(coll_name, str(row.id))] = model_to_firestore_doc(row, self._owner_id)
        if upserts:
            self.commit_changes(upserts, set())
        return len(upserts)


def attach_firestore_sync(target_engine, store: FirestoreStore) -> None:
    """Attach SQLAlchemy session hooks so every commit writes through to Firestore."""
    engine_key = id(target_engine)
    if engine_key in _attached_engines:
        return
    _attached_engines.add(engine_key)

    @event.listens_for(Session, "after_flush")
    def _track_changes(session: Session, _flush_context) -> None:
        if session.get_bind() is not target_engine:
            return
        if session.info.get("skip_firestore_sync"):
            return

        upserts: dict[tuple[str, str], dict[str, Any]] = session.info.setdefault("fs_upserts", {})
        deletes: set[tuple[str, str]] = session.info.setdefault("fs_deletes", set())

        for obj in list(session.new) + list(session.dirty):
            coll = MODEL_COLLECTIONS.get(type(obj))
            if coll is None or obj.id is None:
                continue
            if obj in session.dirty and not session.is_modified(obj, include_collections=False):
                continue
            key = (coll, str(obj.id))
            deletes.discard(key)
            upserts[key] = model_to_firestore_doc(obj, store.owner_id)

        for obj in list(session.deleted):
            coll = MODEL_COLLECTIONS.get(type(obj))
            if coll is None or obj.id is None:
                continue
            key = (coll, str(obj.id))
            upserts.pop(key, None)
            deletes.add(key)

    @event.listens_for(Session, "after_flush_postexec")
    def _push_to_firestore(session: Session, _flush_context) -> None:
        if session.get_bind() is not target_engine:
            return
        if session.info.get("skip_firestore_sync"):
            return

        upserts = session.info.pop("fs_upserts", None) or {}
        deletes = session.info.pop("fs_deletes", None) or set()
        if upserts or deletes:
            store.commit_changes(upserts, deletes)

    @event.listens_for(Session, "after_rollback")
    def _clear_on_rollback(session: Session) -> None:
        session.info.pop("fs_upserts", None)
        session.info.pop("fs_deletes", None)


def get_active_firestore_store() -> Optional[FirestoreStore]:
    return _active_store


def init_firestore_persistence(target_engine) -> Optional[FirestoreStore]:
    """Enable Firestore hydration + write-through sync when configured."""
    global _active_store
    from backend.services.firebase_auth import get_firestore_database_id

    database_id = get_firestore_database_id()
    if not database_id:
        _active_store = None
        return None

    store = FirestoreStore(database_id=database_id)
    _active_store = store
    attach_firestore_sync(target_engine, store)
    return store
