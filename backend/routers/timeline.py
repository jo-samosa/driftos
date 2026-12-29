"""Completed Mission Log & Live Timeline router."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import (
    IdeaNode,
    Orb,
    PipelineRun,
    ProfileResponse,
    TimelineEvent,
    TimelinePoint,
    TimelineResponse,
)
from backend.services.ai_assistant import is_ai_enabled
from backend.services.xp_engine import build_profile_response

router = APIRouter(prefix="/api/timeline", tags=["timeline"])

PIPELINE_REVIEW_XP = 150
IDEA_SHIPPED_XP = 100

TRACK_LABELS: dict[str, str] = {
    "data_etl": "Data & ETL",
    "app_dev": "App Dev",
    "ai_auto": "AI Auto",
    "portfolio": "Portfolio",
    "wildcard": "Wildcard",
}

KIND_LABELS: dict[str, str] = {
    "orb_completed": "Orb Completed",
    "pipeline_reviewed": "ETL Reviewed",
    "idea_shipped": "Shipped Build",
}


def _ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def build_timeline_response(session: Session) -> TimelineResponse:
    """Build unified reverse-chronological log of completed orbs, reviewed runs, and shipped ideas."""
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


def render_progress_markdown(
    timeline: TimelineResponse,
    profile: ProfileResponse,
    generated_at: datetime | None = None,
) -> str:
    """Format the live DriftOS Timeline and Profile telemetry into PROGRESS_LOG.md."""
    ts = (generated_at or datetime.now(timezone.utc)).strftime("%Y-%m-%d %H:%M UTC")
    lines: list[str] = [
        "# DriftOS — Completed Progress Log",
        "",
        f"> Auto-synced from DriftOS Observatory (`https://driftos-orbit.cloud.run`) · Last updated: `{ts}`",
        "",
        "## Overview",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| Current Level | **Level {profile.level}** |",
        f"| Total XP | **{profile.total_xp} XP** |",
        f"| Momentum Meter | **{profile.momentum}%** |",
        f"| Completed Milestones Logged | **{timeline.total_completed}** |",
        f"| Quest Orbs Cleared | {timeline.orbs_completed} |",
        f"| Weekly ETL Runs Reviewed | {timeline.pipelines_reviewed} |",
        f"| Shipped Builds & Milestones | {timeline.ideas_shipped} |",
        "",
        "## Skill Track XP Breakdown",
        "",
        "| Skill Track | Logged XP |",
        "| --- | ---: |",
    ]
    for track_id, label in TRACK_LABELS.items():
        lines.append(f"| {label} | {profile.track_xp.get(track_id, 0)} XP |")

    lines.extend(["", "## Completed Timeline (Newest First)", ""])

    if not timeline.events:
        lines.append("_No completed milestones recorded yet._")
        lines.append("")
        return "\n".join(lines)

    current_day = None
    for ev in timeline.events:
        day_label = _ensure_aware(ev.completed_at).strftime("%Y-%m-%d")
        if day_label != current_day:
            current_day = day_label
            lines.append(f"### {day_label}")
            lines.append("")

        kind_label = KIND_LABELS.get(ev.kind, ev.kind)
        track_label = TRACK_LABELS.get(ev.track, ev.track)
        meta_bits = [kind_label, track_label, f"+{ev.xp_earned} XP"]
        if ev.effort_mins:
            meta_bits.append(f"{ev.effort_mins}m")
        lines.append(f"- **{ev.title}** (`{' · '.join(meta_bits)}`)")
        if ev.subtitle:
            lines.append(f"  - {ev.subtitle}")
        if ev.linked_url:
            lines.append(f"  - Proof: {ev.linked_url}")
    lines.append("")
    return "\n".join(lines)


@router.get("", response_model=TimelineResponse)
def get_timeline(session: Session = Depends(get_session)) -> TimelineResponse:
    """Return unified reverse-chronological log of all completed orbs, reviewed ETL runs, and shipped ideas."""
    return build_timeline_response(session)


@router.get("/markdown", response_class=PlainTextResponse)
def get_timeline_markdown(session: Session = Depends(get_session)) -> PlainTextResponse:
    """Return a clean Markdown export of the completed Timeline for GitHub or NotebookLM."""
    timeline_data = build_timeline_response(session)
    profile_data = build_profile_response(session, ai_enabled=is_ai_enabled())
    md = render_progress_markdown(timeline_data, profile_data)
    return PlainTextResponse(content=md, media_type="text/markdown; charset=utf-8")
