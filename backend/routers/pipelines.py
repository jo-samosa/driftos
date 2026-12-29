"""Pipeline Deck router — API-key protected ETL webhook ingest and review workflow."""

from __future__ import annotations

import json
import os
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import (
    ClaimRowPayload,
    Orb,
    PipelineDeckResponse,
    PipelineIngestRequest,
    PipelineIngestResponse,
    PipelineReviewRequest,
    PipelineReviewResponse,
    PipelineRun,
    PipelineRunRead,
    utc_now,
)
from backend.routers.orbs import pick_open_position
from backend.services.ai_assistant import generate_quest_guide_json, is_ai_enabled
from backend.services.firebase_auth import require_writer
from backend.services.xp_engine import award_xp, build_profile_response

router = APIRouter(prefix="/api/pipelines", tags=["pipelines"])

PIPELINE_REVIEW_XP = 150
MAX_STORED_CLAIM_ROWS = 200


def _parse_claim_rows(raw_json: Optional[str]) -> list[ClaimRowPayload]:
    """Safely deserialize row-level claim details (backward-compatible with older runs)."""
    if not raw_json:
        return []
    try:
        parsed = json.loads(raw_json)
    except json.JSONDecodeError:
        return []
    if not isinstance(parsed, list):
        return []
    rows: list[ClaimRowPayload] = []
    for item in parsed:
        if not isinstance(item, dict):
            continue
        try:
            rows.append(ClaimRowPayload.model_validate(item))
        except Exception:
            continue
    return rows


def _serialize_run(run: PipelineRun) -> PipelineRunRead:
    try:
        anomalies = json.loads(run.anomalies_json or "[]")
        if not isinstance(anomalies, list):
            anomalies = [str(anomalies)]
    except json.JSONDecodeError:
        anomalies = []

    return PipelineRunRead(
        id=run.id or 0,
        run_key=run.run_key,
        pipeline_name=run.pipeline_name,
        run_status=run.run_status,
        rows_extracted=run.rows_extracted,
        rows_loaded=run.rows_loaded,
        rows_quarantined=run.rows_quarantined,
        anomalies=[str(a) for a in anomalies],
        loaded_rows=_parse_claim_rows(getattr(run, "loaded_rows_json", None)),
        quarantined_rows=_parse_claim_rows(getattr(run, "quarantined_rows_json", None)),
        reviewed=run.reviewed,
        review_notes=run.review_notes,
        ran_at=run.ran_at,
    )


def _get_expected_api_key() -> str:
    return os.getenv("DRIFTOS_WEBHOOK_API_KEY", "driftos-dev-key").strip() or "driftos-dev-key"


@router.get("", response_model=PipelineDeckResponse)
def list_pipelines(session: Session = Depends(get_session)) -> PipelineDeckResponse:
    """Return Pipeline Deck summary stats and all ingested runs newest first."""
    runs = list(session.exec(select(PipelineRun).order_by(PipelineRun.ran_at.desc())).all())
    serialized = [_serialize_run(r) for r in runs]

    total_extracted = sum(r.rows_extracted for r in runs)
    total_loaded = sum(r.rows_loaded for r in runs)
    clean_load_rate = round((total_loaded / total_extracted) * 100, 1) if total_extracted > 0 else 100.0
    total_anomalies = sum(len(r.anomalies) for r in serialized)
    unreviewed_runs = sum(1 for r in runs if not r.reviewed)

    return PipelineDeckResponse(
        total_runs=len(runs),
        clean_load_rate=clean_load_rate,
        total_anomalies=total_anomalies,
        unreviewed_runs=unreviewed_runs,
        runs=serialized,
    )


@router.post("/ingest", response_model=PipelineIngestResponse, status_code=201)
def ingest_pipeline_run(
    payload: PipelineIngestRequest,
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    session: Session = Depends(get_session),
) -> PipelineIngestResponse:
    """Ingest a scheduled ETL run via API-key protected webhook and spawn a Review Orb.

    Supports idempotency via `run_key` in the JSON body or `Idempotency-Key` header:
    re-delivering the same key returns the existing run without creating duplicate
    rows or duplicate floating orbs.
    """
    expected = _get_expected_api_key()
    if not x_api_key or not secrets.compare_digest(x_api_key.strip(), expected):
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key header")

    effective_run_key = (payload.run_key or idempotency_key or "").strip() or None
    if effective_run_key:
        existing = session.exec(
            select(PipelineRun).where(PipelineRun.run_key == effective_run_key)
        ).first()
        if existing is not None:
            return PipelineIngestResponse(
                run=_serialize_run(existing),
                spawned_orb=None,
                duplicate=True,
            )

    loaded_serialized = [r.model_dump() for r in payload.loaded_rows[:MAX_STORED_CLAIM_ROWS]]
    quarantined_serialized = [
        r.model_dump() for r in payload.quarantined_rows[:MAX_STORED_CLAIM_ROWS]
    ]

    run = PipelineRun(
        run_key=effective_run_key,
        pipeline_name=payload.pipeline_name.strip(),
        run_status=payload.run_status,
        rows_extracted=payload.rows_extracted,
        rows_loaded=payload.rows_loaded,
        rows_quarantined=payload.rows_quarantined,
        anomalies_json=json.dumps(payload.anomalies),
        loaded_rows_json=json.dumps(loaded_serialized),
        quarantined_rows_json=json.dumps(quarantined_serialized),
        reviewed=False,
        ran_at=payload.ran_at or utc_now(),
    )
    session.add(run)
    session.commit()
    session.refresh(run)

    anomaly_preview = (
        "; ".join(payload.anomalies[:2])
        if payload.anomalies
        else "Clean run with zero quarantined rows"
    )
    pos_x, pos_y = pick_open_position(session)
    orb_title = f"Review ETL Run: {run.pipeline_name}"
    orb_desc = (
        f"Status: {run.run_status} | {run.rows_loaded}/{run.rows_extracted} loaded, "
        f"{run.rows_quarantined} quarantined. Notes: {anomaly_preview}."
    )
    guide_json = generate_quest_guide_json(
        title=orb_title,
        description=orb_desc,
        track="data_etl",
        effort_mins=15,
        source="etl_webhook",
    )
    orb = Orb(
        title=orb_title,
        description=orb_desc,
        track="data_etl",
        effort_mins=15,
        xp_reward=PIPELINE_REVIEW_XP,
        status="floating",
        source="etl_webhook",
        pos_x=pos_x,
        pos_y=pos_y,
        guide_json=guide_json,
    )
    session.add(orb)
    session.commit()
    session.refresh(orb)

    return PipelineIngestResponse(
        run=_serialize_run(run),
        spawned_orb=orb,
        duplicate=False,
    )


@router.post(
    "/{run_id}/review",
    response_model=PipelineReviewResponse,
    dependencies=[Depends(require_writer)],
)
def review_pipeline_run(
    run_id: int,
    payload: PipelineReviewRequest,
    session: Session = Depends(get_session),
) -> PipelineReviewResponse:
    """Mark an ETL run reviewed with human-in-the-loop reflection notes (+150 XP)."""
    run = session.get(PipelineRun, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="Pipeline run not found")

    xp_awarded = 0
    already_reviewed = run.reviewed
    run.review_notes = payload.review_notes.strip() or run.review_notes
    run.reviewed = True
    session.add(run)

    if not already_reviewed:
        # Also close out the oldest matching floating webhook orb if still floating
        matching_orb = session.exec(
            select(Orb)
            .where(Orb.status == "floating")
            .where(Orb.source == "etl_webhook")
            .where(Orb.title == f"Review ETL Run: {run.pipeline_name}")
            .order_by(Orb.created_at.asc())
        ).first()
        if matching_orb is not None:
            matching_orb.status = "completed"
            matching_orb.completed_at = utc_now()
            session.add(matching_orb)

        session.commit()
        award_xp(session, PIPELINE_REVIEW_XP, momentum_delta=15)
        session.refresh(run)
        xp_awarded = PIPELINE_REVIEW_XP
    else:
        session.commit()
        session.refresh(run)

    profile = build_profile_response(session, ai_enabled=is_ai_enabled())
    return PipelineReviewResponse(
        run=_serialize_run(run),
        profile=profile,
        xp_awarded=xp_awarded,
    )
