"""Completed Mission Log & Live Timeline router."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import (
    IdeaNode,
    Orb,
    PipelineRun,
    TimelineEvent,
    TimelinePoint,
    TimelineResponse,
)

router = APIRouter(prefix="/api/timeline", tags=["timeline"])

PIPELINE_REVIEW_XP = 150
IDEA_SHIPPED_XP = 100


def _ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


@router.get("", response_model=TimelineResponse)
def get_timeline(session: Session = Depends(get_session)) -> TimelineResponse:
    """Return unified reverse-chronological log of all completed orbs, reviewed ETL runs, and shipped ideas."""
    events: list[TimelineEvent] = []

    completed_orbs = session.exec(select(Orb).where(Orb.status == "completed")).all()
    for orb in completed_orbs:
        ts = _ensure_aware(orb.completed_at or orb.created_at)
        events.append(
            TimelineEvent(
                event_id=f"orb-{orb.id}",
                kind="orb_completed",
                entity_id=orb.id or 0,
                title=orb.title,
                subtitle=orb.description or f"Completed {orb.effort_mins}m quest orb",
                track=orb.track,
                xp_earned=orb.xp_reward,
                effort_mins=orb.effort_mins,
                completed_at=ts,
                orb=orb,
            )
        )

    reviewed_runs = session.exec(select(PipelineRun).where(PipelineRun.reviewed == True)).all()  # noqa: E712
    for run in reviewed_runs:
        ts = _ensure_aware(run.ran_at)
        rate = (
            round((run.rows_loaded / run.rows_extracted) * 100, 1)
            if run.rows_extracted > 0
            else 100.0
        )
        note_text = run.review_notes or f"{run.rows_loaded}/{run.rows_extracted} rows loaded ({rate}% clean)"
        events.append(
            TimelineEvent(
                event_id=f"pipeline-{run.id}",
                kind="pipeline_reviewed",
                entity_id=run.id or 0,
                title=f"Reviewed ETL: {run.pipeline_name}",
                subtitle=f"{run.run_status} · {run.rows_loaded}/{run.rows_extracted} loaded ({rate}% clean) — {note_text}",
                track="data_etl",
                xp_earned=PIPELINE_REVIEW_XP,
                completed_at=ts,
            )
        )

    shipped_ideas = session.exec(select(IdeaNode).where(IdeaNode.stage == "shipped")).all()
    for idea in shipped_ideas:
        ts = _ensure_aware(idea.updated_at)
        events.append(
            TimelineEvent(
                event_id=f"idea-{idea.id}",
                kind="idea_shipped",
                entity_id=idea.id or 0,
                title=f"Shipped: {idea.title}",
                subtitle=idea.notes or f"Shipped {idea.category.replace('_', ' ')}",
                track=idea.track,
                xp_earned=IDEA_SHIPPED_XP,
                linked_url=idea.linked_url,
                completed_at=ts,
            )
        )

    # Sort chronologically first to build cumulative XP trajectory curve
    chronological = sorted(events, key=lambda e: e.completed_at)
    xp_series: list[TimelinePoint] = []
    running_xp = 0
    for ev in chronological:
        running_xp += ev.xp_earned
        xp_series.append(
            TimelinePoint(
                label=ev.title[:28],
                xp_delta=ev.xp_earned,
                cumulative_xp=running_xp,
                track=ev.track,
            )
        )

    # Return newest-first for the live vertical timeline feed
    newest_first = list(reversed(chronological))

    return TimelineResponse(
        total_completed=len(newest_first),
        total_xp_logged=running_xp,
        orbs_completed=len(completed_orbs),
        pipelines_reviewed=len(reviewed_runs),
        ideas_shipped=len(shipped_ideas),
        xp_series=xp_series,
        events=newest_first,
    )
