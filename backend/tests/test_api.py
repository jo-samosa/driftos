"""End-to-end API tests covering every DriftOS router, auth, and idempotency."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from backend.database import get_session
from backend.main import app


@pytest.fixture()
def client(monkeypatch):
    """Provide a FastAPI TestClient backed by an isolated in-memory SQLite DB."""
    monkeypatch.setenv("DRIFTOS_WEBHOOK_API_KEY", "test-secret-key")
    monkeypatch.setenv("DRIFTOS_AUTO_SEED", "0")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(test_engine)

    def override_session():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_health_and_profile_settings(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["ai_enabled"] is False

    profile = client.get("/api/profile").json()
    assert profile["level"] == 1
    assert profile["notebook_url"] == "https://notebooklm.google.com/"

    updated = client.patch(
        "/api/profile",
        json={
            "notebook_url": "https://notebooklm.google.com/notebook/demo-123",
            "gemini_url": "https://gemini.google.com/gem/custom",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["notebook_url"].endswith("/demo-123")
    assert updated.json()["gemini_url"].endswith("/custom")


def test_orbs_crud_drag_complete_idempotency_and_shuffle(client: TestClient):
    created = client.post(
        "/api/orbs",
        json={
            "title": "Build SQL quarantine check",
            "description": "Reject null CDT codes cleanly",
            "track": "data_etl",
            "effort_mins": 15,
            "xp_reward": 120,
        },
    )
    assert created.status_code == 201
    orb = created.json()
    orb_id = orb["id"]
    assert orb["status"] == "floating"

    # Persist dragged coordinates
    moved = client.patch(f"/api/orbs/{orb_id}", json={"pos_x": 33.5, "pos_y": 61.0})
    assert moved.status_code == 200
    assert moved.json()["pos_x"] == 33.5

    # Complete orb awards XP once
    completed = client.post(f"/api/orbs/{orb_id}/complete")
    assert completed.status_code == 200
    data = completed.json()
    assert data["xp_awarded"] == 120
    assert data["profile"]["total_xp"] == 120
    assert data["profile"]["level"] == 2
    assert data["profile"]["track_xp"]["data_etl"] == 120

    # Re-completing same orb is idempotent (no duplicate XP)
    completed_again = client.post(f"/api/orbs/{orb_id}/complete")
    assert completed_again.status_code == 200
    assert completed_again.json()["xp_awarded"] == 0
    assert completed_again.json()["profile"]["total_xp"] == 120

    # Snooze + shuffle restore
    orb2 = client.post("/api/orbs", json={"title": "Snooze test", "track": "wildcard"}).json()
    client.patch(f"/api/orbs/{orb2['id']}", json={"status": "snoozed"})
    shuffled = client.post("/api/orbs/shuffle", json={"restore_snoozed": True})
    assert shuffled.status_code == 200
    assert any(item["id"] == orb2["id"] and item["status"] == "floating" for item in shuffled.json())

    # Delete floating orb directly
    deleted = client.delete(f"/api/orbs/{orb2['id']}")
    assert deleted.status_code == 204
    remaining = client.get("/api/orbs").json()
    assert all(item["id"] != orb2["id"] for item in remaining)
    assert client.delete(f"/api/orbs/{orb2['id']}").status_code == 404


def test_memories_capture_search_synthesize_and_convert_to_orb(client: TestClient):
    m1 = client.post(
        "/api/memories",
        json={
            "content": "Add Mermaid architecture diagram to DentalDB README showing MySQL and MongoDB boundaries #portfolio",
            "pinned": True,
        },
    )
    assert m1.status_code == 201
    mem = m1.json()
    assert mem["pinned"] is True
    assert "portfolio" in mem["tags"] or "dentaldb" in mem["tags"]
    assert mem["ai_summary"]

    # Search by keyword
    found = client.get("/api/memories", params={"q": "mermaid"})
    assert found.status_code == 200
    assert len(found.json()) == 1

    # Convert memory directly into a floating orb
    spawned = client.post(f"/api/memories/{mem['id']}/to-orb")
    assert spawned.status_code == 201
    assert spawned.json()["source"] == "ai_generated"

    # Synthesize with deterministic fallback (no GEMINI_API_KEY)
    synth = client.post("/api/memories/synthesize")
    assert synth.status_code == 200
    synth_body = synth.json()
    assert synth_body["engine"] == "deterministic"
    assert len(synth_body["proposals"]) == 3


def test_pipeline_webhook_auth_idempotency_orb_spawn_and_review(client: TestClient):
    payload = {
        "run_key": "2026-12-27-weekly-claims-001",
        "pipeline_name": "weekly-synthetic-claims-etl",
        "run_status": "WARNING",
        "rows_extracted": 50,
        "rows_loaded": 47,
        "rows_quarantined": 3,
        "anomalies": [
            "1 duplicate claim_id skipped",
            "2 invalid CDT codes quarantined",
        ],
    }

    # Missing/wrong API key is rejected
    unauth = client.post("/api/pipelines/ingest", json=payload)
    assert unauth.status_code == 401
    wrong = client.post("/api/pipelines/ingest", json=payload, headers={"X-API-Key": "nope"})
    assert wrong.status_code == 401

    # Valid ingest saves run AND spawns a floating Review Orb (+150 XP)
    ok = client.post(
        "/api/pipelines/ingest",
        json=payload,
        headers={"X-API-Key": "test-secret-key"},
    )
    assert ok.status_code == 201
    ingested = ok.json()
    assert ingested["duplicate"] is False
    assert ingested["spawned_orb"] is not None
    assert ingested["spawned_orb"]["source"] == "etl_webhook"
    assert ingested["spawned_orb"]["xp_reward"] == 150
    run_id = ingested["run"]["id"]

    # Re-sending with identical run_key is idempotent (no duplicate run or orb)
    dup = client.post(
        "/api/pipelines/ingest",
        json=payload,
        headers={"X-API-Key": "test-secret-key"},
    )
    assert dup.status_code == 201
    assert dup.json()["duplicate"] is True
    assert dup.json()["spawned_orb"] is None

    deck = client.get("/api/pipelines").json()
    assert deck["total_runs"] == 1
    assert deck["unreviewed_runs"] == 1
    assert deck["clean_load_rate"] == 94.0

    # Reviewing awards +150 XP and closes the spawned Review Orb
    reviewed = client.post(
        f"/api/pipelines/{run_id}/review",
        json={"review_notes": "Duplicate claim guard worked; tighten upstream CDT check."},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["xp_awarded"] == 150
    assert reviewed.json()["run"]["reviewed"] is True
    assert reviewed.json()["profile"]["total_xp"] == 150

    # Floating webhook orb was automatically marked completed
    floating = client.get("/api/orbs", params={"status": "floating"}).json()
    assert len(floating) == 0


def test_ideas_crud_shipped_xp_and_spawn_orb(client: TestClient):
    created = client.post(
        "/api/ideas",
        json={
            "title": "COB Out-of-Pocket Calculator Widget",
            "category": "widget_idea",
            "track": "app_dev",
            "stage": "spark",
            "notes": "Zero-PHI embeddable estimator for dental benefits.",
        },
    )
    assert created.status_code == 201
    idea_id = created.json()["id"]

    # Spawning orb from idea creates floating orb
    orb = client.post(f"/api/ideas/{idea_id}/spawn-orb")
    assert orb.status_code == 201
    assert "COB Out-of-Pocket Calculator Widget" in orb.json()["title"]

    # Promoting idea to shipped awards +100 XP bonus
    shipped = client.patch(
        f"/api/ideas/{idea_id}",
        json={"stage": "shipped", "linked_url": "https://github.com/example/cob-widget"},
    )
    assert shipped.status_code == 200
    assert shipped.json()["xp_awarded"] == 100
    assert shipped.json()["profile"]["total_xp"] == 100


def test_guided_orb_clarify_generate_with_persisted_guide(client: TestClient):
    import json

    clarify = client.post(
        "/api/orbs/clarify",
        json={"idea": "Build SQL quarantine monitor", "track": "data_etl"},
    )
    assert clarify.status_code == 200
    clarify_data = clarify.json()
    assert clarify_data["needs_guidance"] is True
    assert len(clarify_data["questions"]) >= 2

    generated = client.post(
        "/api/orbs/generate",
        json={
            "idea": "Build SQL quarantine monitor",
            "track": "data_etl",
            "answers": {
                "project": "DentalDB (MySQL/Mongo)",
                "deliverable": "Idempotent loader + pytest",
                "depth": "30m focused build (+120 XP)",
            },
        },
    )
    assert generated.status_code == 201
    orb = generated.json()
    assert orb["effort_mins"] == 30
    assert orb["guide_json"]
    guide = json.loads(orb["guide_json"])
    assert "DentalDB" in guide["narrative"]
    assert len(guide["steps"]) >= 4
    assert guide["diagram_kind"]
    assert guide["definition_of_done"]


def test_timeline_aggregates_all_completed_events(client: TestClient):
    # Complete an orb
    orb = client.post(
        "/api/orbs",
        json={"title": "Verify SQL schema tests", "track": "data_etl", "xp_reward": 90},
    ).json()
    assert orb["guide_json"] is not None
    client.post(f"/api/orbs/{orb['id']}/complete")

    # Review an ingested pipeline run
    ingested = client.post(
        "/api/pipelines/ingest",
        json={
            "run_key": "timeline-test-001",
            "pipeline_name": "weekly-claims",
            "run_status": "SUCCESS",
            "rows_extracted": 40,
            "rows_loaded": 40,
            "rows_quarantined": 0,
            "anomalies": [],
        },
        headers={"X-API-Key": "test-secret-key"},
    ).json()
    client.post(
        f"/api/pipelines/{ingested['run']['id']}/review",
        json={"review_notes": "Clean baseline."},
    )

    # Ship an idea
    idea = client.post(
        "/api/ideas",
        json={
            "title": "Deductible Estimator",
            "category": "widget_idea",
            "track": "app_dev",
            "stage": "shipped",
            "notes": "Shipped v1 widget.",
        },
    ).json()
    assert idea["stage"] == "shipped"

    timeline = client.get("/api/timeline")
    assert timeline.status_code == 200
    body = timeline.json()
    assert body["orbs_completed"] >= 1
    assert body["pipelines_reviewed"] == 1
    assert body["ideas_shipped"] == 1
    assert body["total_completed"] == len(body["events"])
    assert len(body["xp_series"]) == body["total_completed"]
    assert body["xp_series"][-1]["cumulative_xp"] == body["total_xp_logged"]

    # Markdown export endpoint mirrors live Timeline
    md_res = client.get("/api/timeline/markdown")
    assert md_res.status_code == 200
    assert "# DriftOS — Completed Progress Log" in md_res.text
    assert "Verify SQL schema tests" in md_res.text
    assert "Deductible Estimator" in md_res.text


def test_firebase_auth_writer_guard(client: TestClient, monkeypatch):
    from backend.services import firebase_auth

    monkeypatch.setenv("DRIFTOS_REQUIRE_AUTH", "1")
    monkeypatch.setenv("DRIFTOS_OWNER_EMAIL", "owner@example.com")

    # Public reads still work (no login wall + GitHub Actions timeline sync)
    assert client.get("/api/orbs").status_code == 200
    assert client.get("/api/timeline").status_code == 200
    cfg = client.get("/api/auth/config").json()
    assert cfg["auth_required"] is True

    # Write without token is rejected with 401
    res_missing = client.post("/api/orbs", json={"title": "Blocked orb", "track": "app_dev"})
    assert res_missing.status_code == 401

    # Verified non-owner is rejected with 403
    monkeypatch.setattr(
        firebase_auth,
        "verify_firebase_id_token",
        lambda _tok: {
            "uid": "visitor-123",
            "email": "visitor@example.com",
            "email_verified": True,
        },
    )
    res_other = client.post(
        "/api/orbs",
        json={"title": "Visitor orb", "track": "app_dev"},
        headers={"Authorization": "Bearer fake-visitor-token"},
    )
    assert res_other.status_code == 403

    # Unverified owner email is rejected with 403
    monkeypatch.setattr(
        firebase_auth,
        "verify_firebase_id_token",
        lambda _tok: {
            "uid": "owner-uid-1",
            "email": "owner@example.com",
            "email_verified": False,
        },
    )
    res_unverified = client.post(
        "/api/orbs",
        json={"title": "Unverified orb", "track": "app_dev"},
        headers={"Authorization": "Bearer fake-unverified-token"},
    )
    assert res_unverified.status_code == 403

    # Verified owner succeeds
    monkeypatch.setattr(
        firebase_auth,
        "verify_firebase_id_token",
        lambda _tok: {
            "uid": "owner-uid-1",
            "email": "owner@example.com",
            "email_verified": True,
            "name": "Owner",
        },
    )
    res_ok = client.post(
        "/api/orbs",
        json={"title": "Owner orb", "track": "app_dev"},
        headers={"Authorization": "Bearer fake-owner-token"},
    )
    assert res_ok.status_code == 201
    assert res_ok.json()["title"] == "Owner orb"


def test_firestore_write_through_and_cold_start_hydration():
    """Verify SQLite mutations persist to Firestore and survive a full container cold start."""
    from sqlmodel import select
    from backend.models import Orb, UserProfile
    from backend.services.firestore_store import FirestoreStore, attach_firestore_sync

    # Minimal in-memory fake Firestore client implementing collection/document/batch/stream
    storage: dict[str, dict[str, dict]] = {}

    class FakeSnap:
        def __init__(self, doc_id: str, data: dict | None):
            self.id = doc_id
            self._data = data
            self.exists = data is not None

        def to_dict(self):
            return dict(self._data) if self._data is not None else None

    class FakeDocRef:
        def __init__(self, coll: str, doc_id: str):
            self.coll = coll
            self.doc_id = doc_id

        def get(self):
            return FakeSnap(self.doc_id, storage.get(self.coll, {}).get(self.doc_id))

        def set(self, payload: dict, merge: bool = False):
            bucket = storage.setdefault(self.coll, {})
            if merge and self.doc_id in bucket:
                bucket[self.doc_id].update(payload)
            else:
                bucket[self.doc_id] = dict(payload)

    class FakeColl:
        def __init__(self, name: str):
            self.name = name

        def document(self, doc_id: str):
            return FakeDocRef(self.name, doc_id)

        def stream(self):
            return [FakeSnap(k, v) for k, v in storage.get(self.name, {}).items()]

    class FakeBatch:
        def __init__(self):
            self.ops = []

        def set(self, ref: FakeDocRef, payload: dict):
            self.ops.append(("set", ref, payload))

        def delete(self, ref: FakeDocRef):
            self.ops.append(("delete", ref, None))

        def commit(self):
            for kind, ref, payload in self.ops:
                bucket = storage.setdefault(ref.coll, {})
                if kind == "set":
                    bucket[ref.doc_id] = dict(payload)
                elif kind == "delete":
                    bucket.pop(ref.doc_id, None)

    class FakeFirestoreClient:
        def collection(self, name: str):
            return FakeColl(name)

        def batch(self):
            return FakeBatch()

    fake_client = FakeFirestoreClient()
    store = FirestoreStore(database_id="driftos-db", client=fake_client)
    store.set_active_owner_id("uid-test-owner")

    # Container 1 writes an orb, completes it, and updates profile
    engine_1 = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine_1)
    attach_firestore_sync(engine_1, store)

    with Session(engine_1) as s1:
        p = UserProfile(id=1, total_xp=250, level=2, momentum=72)
        o1 = Orb(title="Persistent Quest", track="data_etl", xp_reward=120, status="completed")
        o2 = Orb(title="Temporary Quest", track="wildcard", xp_reward=50, status="floating")
        s1.add(p)
        s1.add(o1)
        s1.add(o2)
        s1.commit()
        temp_id = o2.id

    with Session(engine_1) as s1:
        to_del = s1.get(Orb, temp_id)
        assert to_del is not None
        s1.delete(to_del)
        s1.commit()

    assert len(storage["orbs"]) == 1
    assert storage["profiles"]["1"]["totalXp"] == 250
    assert storage["profiles"]["1"]["ownerId"] == "uid-test-owner"

    # Inject a forged shadow document with non-canonical path ID — hydration must ignore it
    storage["profiles"]["zzz"] = {
        "id": 1,
        "ownerId": "attacker-uid",
        "totalXp": 99999,
        "level": 99,
        "momentum": 100,
        "notebookUrl": "https://evil.example/",
        "geminiUrl": "https://evil.example/",
        "updatedAt": "2026-12-29T00:00:00+00:00",
    }

    # Container 2 cold-starts with a brand-new empty SQLite DB and hydrates from Firestore
    engine_2 = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine_2)
    attach_firestore_sync(engine_2, store)

    counts = store.hydrate_to_sqlite(engine_2)
    assert counts["orbs"] == 1
    assert counts["profiles"] == 1

    with Session(engine_2) as s2:
        orbs = s2.exec(select(Orb)).all()
        assert len(orbs) == 1
        assert orbs[0].title == "Persistent Quest"
        assert orbs[0].status == "completed"
        prof = s2.get(UserProfile, 1)
        assert prof is not None and prof.total_xp == 250
        assert prof.notebook_url == "https://notebooklm.google.com/"

        # Inserting a brand new orb after hydration gets a clean non-colliding ID
        o3 = Orb(title="Post-Restart Quest", track="app_dev", xp_reward=80)
        s2.add(o3)
        s2.commit()
        assert o3.id is not None and o3.id > orbs[0].id
    assert len(storage["orbs"]) == 2


def test_pipeline_ingest_persists_claim_rows_and_stays_backward_compatible(client: TestClient):
    from backend.models import PipelineRun
    from backend.services.firestore_store import firestore_doc_to_model, model_to_firestore_doc

    # 1. New ingest payload WITH loaded_rows + quarantined_rows
    res = client.post(
        "/api/pipelines/ingest",
        json={
            "run_key": "rows-test-2026-w53",
            "pipeline_name": "weekly-synthetic-claims-etl",
            "run_status": "WARNING",
            "rows_extracted": 3,
            "rows_loaded": 2,
            "rows_quarantined": 1,
            "anomalies": ["invalid non-positive billed_amount (-185.50) quarantined (row #3)"],
            "loaded_rows": [
                {
                    "row": 1,
                    "claim_id": "SYN-20261229-0001",
                    "service_date": "2026-12-29",
                    "cdt_code": "D1110",
                    "billed_amount": 145.0,
                    "provider_region": "NE-01",
                    "reasons": [],
                    "triggered_rules": [],
                },
                {
                    "row": 2,
                    "claim_id": "SYN-20261229-0002",
                    "service_date": "2026-12-29",
                    "cdt_code": "D0120",
                    "billed_amount": 95.0,
                    "provider_region": "MW-02",
                    "reasons": [],
                    "triggered_rules": [],
                },
            ],
            "quarantined_rows": [
                {
                    "row": 3,
                    "claim_id": "SYN-20261229-0003",
                    "service_date": "2026-12-29",
                    "cdt_code": "D2391",
                    "billed_amount": -185.5,
                    "provider_region": "SE-03",
                    "reasons": ["invalid non-positive billed_amount (-185.50) quarantined (row #3)"],
                    "triggered_rules": ["billed_amount <= 0 check"],
                }
            ],
        },
        headers={"X-API-Key": "test-secret-key"},
    )
    assert res.status_code == 201
    run_body = res.json()["run"]
    assert len(run_body["loaded_rows"]) == 2
    assert len(run_body["quarantined_rows"]) == 1
    assert run_body["quarantined_rows"][0]["billed_amount"] == -185.5
    assert "billed_amount <= 0 check" in run_body["quarantined_rows"][0]["triggered_rules"]

    # 2. Legacy ingest payload WITHOUT loaded_rows / quarantined_rows still succeeds cleanly
    legacy = client.post(
        "/api/pipelines/ingest",
        json={
            "run_key": "legacy-test-2026-w52",
            "pipeline_name": "weekly-synthetic-claims-etl",
            "run_status": "SUCCESS",
            "rows_extracted": 10,
            "rows_loaded": 10,
            "rows_quarantined": 0,
            "anomalies": [],
        },
        headers={"X-API-Key": "test-secret-key"},
    )
    assert legacy.status_code == 201
    assert legacy.json()["run"]["loaded_rows"] == []
    assert legacy.json()["run"]["quarantined_rows"] == []

    # 3. Legacy Firestore document (missing loadedRowsJson/quarantinedRowsJson) hydrates cleanly
    legacy_doc = {
        "id": 9,
        "ownerId": "owner",
        "pipelineName": "weekly-synthetic-claims-etl",
        "runStatus": "WARNING",
        "rowsExtracted": 50,
        "rowsLoaded": 47,
        "rowsQuarantined": 3,
        "anomaliesJson": '["1 duplicate skipped"]',
        "reviewed": False,
        "ranAt": "2026-12-28T00:00:00+00:00",
    }
    hydrated = firestore_doc_to_model(PipelineRun, "9", legacy_doc)
    assert hydrated.loaded_rows_json == "[]"
    assert hydrated.quarantined_rows_json == "[]"
    serialized = model_to_firestore_doc(hydrated, "owner")
    assert "loadedRowsJson" not in serialized
    assert "quarantinedRowsJson" not in serialized


