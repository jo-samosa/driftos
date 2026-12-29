"""Floating reminder Orbs router — CRUD, constellation placement, and completion."""

from __future__ import annotations

import math
import random
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import (
    Memory,
    Orb,
    OrbClarifyRequest,
    OrbClarifyResponse,
    OrbCompleteResponse,
    OrbCreate,
    OrbGenerateRequest,
    OrbShuffleRequest,
    OrbUpdate,
    utc_now,
)
from backend.services.ai_assistant import (
    build_guided_orb_spec,
    clarify_orb_idea,
    generate_quest_guide_json,
    is_ai_enabled,
    synthesize_memories,
)
from backend.services.firebase_auth import require_writer
from backend.services.xp_engine import award_xp, build_profile_response

router = APIRouter(prefix="/api/orbs", tags=["orbs"])

# Pre-spaced constellation anchor slots (percentages inside canvas safe bounds)
CONSTELLATION_SLOTS: tuple[tuple[float, float], ...] = (
    (18.0, 26.0),
    (44.0, 20.0),
    (72.0, 24.0),
    (28.0, 52.0),
    (56.0, 48.0),
    (80.0, 54.0),
    (20.0, 74.0),
    (48.0, 74.0),
    (74.0, 76.0),
    (36.0, 34.0),
    (64.0, 36.0),
    (34.0, 68.0),
)


def pick_open_position(session: Session) -> tuple[float, float]:
    """Pick canvas coordinates furthest from currently floating orbs."""
    floating = session.exec(select(Orb).where(Orb.status == "floating")).all()
    if not floating:
        return (50.0, 46.0)

    best_slot = (50.0, 46.0)
    best_min_dist = -1.0
    candidates = list(CONSTELLATION_SLOTS)
    for _ in range(10):
        candidates.append((round(random.uniform(14.0, 86.0), 1), round(random.uniform(18.0, 78.0), 1)))

    for cx, cy in candidates:
        min_dist = min(math.hypot(cx - o.pos_x, cy - o.pos_y) for o in floating)
        if min_dist > best_min_dist:
            best_min_dist = min_dist
            best_slot = (cx, cy)
    return best_slot


@router.get("", response_model=list[Orb])
def list_orbs(
    status: Optional[str] = Query(default=None),
    track: Optional[str] = Query(default=None),
    max_effort: Optional[int] = Query(default=None, ge=1),
    session: Session = Depends(get_session),
) -> list[Orb]:
    """List orbs with optional status, track, and effort filters."""
    statement = select(Orb)
    if status:
        statement = statement.where(Orb.status == status)
    if track:
        statement = statement.where(Orb.track == track)
    if max_effort is not None:
        statement = statement.where(Orb.effort_mins <= max_effort)
    statement = statement.order_by(Orb.created_at.desc())
    return list(session.exec(statement).all())


@router.post("", response_model=Orb, status_code=201, dependencies=[Depends(require_writer)])
def create_orb(payload: OrbCreate, session: Session = Depends(get_session)) -> Orb:
    """Create a new floating reminder orb with a persisted step-by-step quest guide."""
    pos_x, pos_y = (
        (payload.pos_x, payload.pos_y)
        if payload.pos_x is not None and payload.pos_y is not None
        else pick_open_position(session)
    )
    clean_title = payload.title.strip()
    clean_desc = payload.description.strip()
    guide_json = generate_quest_guide_json(
        title=clean_title,
        description=clean_desc,
        track=payload.track,
        effort_mins=payload.effort_mins,
        source=payload.source,
    )
    orb = Orb(
        title=clean_title,
        description=clean_desc,
        track=payload.track,
        effort_mins=payload.effort_mins,
        xp_reward=payload.xp_reward,
        status="floating",
        source=payload.source,
        pos_x=pos_x,
        pos_y=pos_y,
        guide_json=guide_json,
    )
    session.add(orb)
    session.commit()
    session.refresh(orb)
    return orb


@router.post("/clarify", response_model=OrbClarifyResponse)
def clarify_orb(
    payload: OrbClarifyRequest,
    session: Session = Depends(get_session),
) -> OrbClarifyResponse:
    """Ask 2-3 quick clarifying questions before generating a tailored quest orb."""
    memories = list(
        session.exec(
            select(Memory).order_by(Memory.pinned.desc(), Memory.created_at.desc())
        ).all()
    )
    return clarify_orb_idea(
        idea=payload.idea,
        explicit_track=payload.track,
        from_memories=payload.from_memories,
        memories=memories,
    )


@router.post("/generate", response_model=Orb, status_code=201, dependencies=[Depends(require_writer)])
def generate_guided_orb(
    payload: OrbGenerateRequest,
    session: Session = Depends(get_session),
) -> Orb:
    """Generate a tailored floating orb + full step-by-step guide from idea + clarifying answers."""
    memories = list(
        session.exec(
            select(Memory).order_by(Memory.pinned.desc(), Memory.created_at.desc())
        ).all()
    )
    title, description, track, effort_mins, xp_reward, source, guide_json = build_guided_orb_spec(
        idea=payload.idea,
        explicit_track=payload.track,
        from_memories=payload.from_memories,
        memories=memories,
        answers=payload.answers,
        effort_override=payload.effort_mins,
        xp_override=payload.xp_reward,
    )
    pos_x, pos_y = pick_open_position(session)
    orb = Orb(
        title=title,
        description=description,
        track=track,
        effort_mins=effort_mins,
        xp_reward=xp_reward,
        status="floating",
        source=source,
        pos_x=pos_x,
        pos_y=pos_y,
        guide_json=guide_json,
    )
    session.add(orb)
    session.commit()
    session.refresh(orb)
    return orb


@router.patch("/{orb_id}", response_model=Orb, dependencies=[Depends(require_writer)])
def update_orb(
    orb_id: int,
    payload: OrbUpdate,
    session: Session = Depends(get_session),
) -> Orb:
    """Update orb coordinates (after drag), snooze/restore status, or metadata."""
    orb = session.get(Orb, orb_id)
    if orb is None:
        raise HTTPException(status_code=404, detail="Orb not found")

    update_data = payload.model_dump(exclude_unset=True)
    for field_name, value in update_data.items():
        if isinstance(value, str) and field_name in ("title", "description"):
            value = value.strip()
        setattr(orb, field_name, value)

    if update_data.get("status") == "floating":
        orb.completed_at = None

    session.add(orb)
    session.commit()
    session.refresh(orb)
    return orb


@router.delete("/{orb_id}", status_code=204, dependencies=[Depends(require_writer)])
def delete_orb(orb_id: int, session: Session = Depends(get_session)) -> None:
    """Delete an orb permanently."""
    orb = session.get(Orb, orb_id)
    if orb is None:
        raise HTTPException(status_code=404, detail="Orb not found")
    session.delete(orb)
    session.commit()


@router.post(
    "/{orb_id}/complete",
    response_model=OrbCompleteResponse,
    dependencies=[Depends(require_writer)],
)
def complete_orb(orb_id: int, session: Session = Depends(get_session)) -> OrbCompleteResponse:
    """Mark an orb completed, awarding Track XP and Momentum idempotently."""
    orb = session.get(Orb, orb_id)
    if orb is None:
        raise HTTPException(status_code=404, detail="Orb not found")

    xp_awarded = 0
    leveled_up = False
    if orb.status != "completed":
        orb.status = "completed"
        orb.completed_at = utc_now()
        session.add(orb)
        session.commit()
        momentum_gain = 14 if orb.effort_mins >= 30 else 10
        _, leveled_up = award_xp(session, orb.xp_reward, momentum_delta=momentum_gain)
        session.refresh(orb)
        xp_awarded = orb.xp_reward

    profile = build_profile_response(session, ai_enabled=is_ai_enabled())
    return OrbCompleteResponse(
        orb=orb,
        profile=profile,
        xp_awarded=xp_awarded,
        leveled_up=leveled_up,
    )


@router.post("/shuffle", response_model=list[Orb], dependencies=[Depends(require_writer)])
def shuffle_orbs(
    payload: OrbShuffleRequest | None = None,
    session: Session = Depends(get_session),
) -> list[Orb]:
    """Aesthetically re-scatter floating orbs (and optionally wake snoozed orbs)."""
    restore_snoozed = payload.restore_snoozed if payload else False
    if restore_snoozed:
        snoozed = session.exec(select(Orb).where(Orb.status == "snoozed")).all()
        for orb in snoozed:
            orb.status = "floating"
            session.add(orb)
        session.commit()

    floating = list(session.exec(select(Orb).where(Orb.status == "floating")).all())
    slots = list(CONSTELLATION_SLOTS)
    random.shuffle(slots)

    for idx, orb in enumerate(floating):
        base_x, base_y = slots[idx % len(slots)]
        jitter_x = random.uniform(-4.0, 4.0)
        jitter_y = random.uniform(-3.5, 3.5)
        orb.pos_x = round(max(12.0, min(88.0, base_x + jitter_x)), 1)
        orb.pos_y = round(max(16.0, min(80.0, base_y + jitter_y)), 1)
        session.add(orb)

    session.commit()
    for orb in floating:
        session.refresh(orb)
    return floating


@router.post(
    "/spawn-from-memories",
    response_model=Orb,
    status_code=201,
    dependencies=[Depends(require_writer)],
)
def spawn_orb_from_memories(session: Session = Depends(get_session)) -> Orb:
    """Generate and spawn a fresh orb inspired by pinned and recent memories."""
    memories = list(
        session.exec(
            select(Memory).order_by(Memory.pinned.desc(), Memory.created_at.desc())
        ).all()
    )
    _, _, proposals = synthesize_memories(memories)

    existing_titles = {
        o.title.lower()
        for o in session.exec(select(Orb).where(Orb.status == "floating")).all()
    }
    chosen = next(
        (p for p in proposals if p.title.lower() not in existing_titles),
        proposals[0],
    )

    pos_x, pos_y = pick_open_position(session)
    guide_json = generate_quest_guide_json(
        title=chosen.title,
        description=chosen.description,
        track=chosen.track,
        effort_mins=chosen.effort_mins,
        source="ai_generated",
    )
    orb = Orb(
        title=chosen.title,
        description=chosen.description,
        track=chosen.track,
        effort_mins=chosen.effort_mins,
        xp_reward=chosen.xp_reward,
        status="floating",
        source="ai_generated",
        pos_x=pos_x,
        pos_y=pos_y,
        guide_json=guide_json,
    )
    session.add(orb)
    session.commit()
    session.refresh(orb)
    return orb
