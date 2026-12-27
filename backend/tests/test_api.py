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
