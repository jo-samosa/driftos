"""Idea Forge & Skill Tree router."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import (
    IdeaCreate,
    IdeaNode,
    IdeaUpdate,
    IdeaUpdateResponse,
    Orb,
    utc_now,
)
from backend.routers.orbs import pick_open_position
from backend.services.ai_assistant import generate_quest_guide_json, is_ai_enabled
from backend.services.firebase_auth import require_writer
from backend.services.xp_engine import award_xp, build_profile_response

router = APIRouter(prefix="/api/ideas", tags=["ideas"])

SHIPPED_BONUS_XP = 100


@router.get("", response_model=list[IdeaNode])
def list_ideas(
    category: Optional[str] = Query(default=None),
    track: Optional[str] = Query(default=None),
    stage: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
) -> list[IdeaNode]:
    """List skill milestones and micro-SaaS/widget ideas."""
    statement = select(IdeaNode)
    if category:
        statement = statement.where(IdeaNode.category == category)
    if track:
        statement = statement.where(IdeaNode.track == track)
    if stage:
        statement = statement.where(IdeaNode.stage == stage)
    statement = statement.order_by(IdeaNode.updated_at.desc())
    return list(session.exec(statement).all())


@router.post("", response_model=IdeaNode, status_code=201, dependencies=[Depends(require_writer)])
def create_idea(
    payload: IdeaCreate,
    session: Session = Depends(get_session),
) -> IdeaNode:
    """Create a new skill tree node or widget/automation concept."""
    idea = IdeaNode(
        title=payload.title.strip(),
        category=payload.category,
        track=payload.track,
        stage=payload.stage,
        notes=payload.notes.strip(),
        linked_url=payload.linked_url.strip() if payload.linked_url else None,
        updated_at=utc_now(),
    )
    session.add(idea)
    session.commit()
    session.refresh(idea)
    return idea


@router.patch(
    "/{idea_id}",
    response_model=IdeaUpdateResponse,
    dependencies=[Depends(require_writer)],
)
def update_idea(
    idea_id: int,
    payload: IdeaUpdate,
    session: Session = Depends(get_session),
) -> IdeaUpdateResponse:
    """Update idea stage, notes, or proof link (shipping awards +100 XP)."""
    idea = session.get(IdeaNode, idea_id)
    if idea is None:
        raise HTTPException(status_code=404, detail="Idea node not found")

    prev_stage = idea.stage
    update_data = payload.model_dump(exclude_unset=True)
    for field_name, value in update_data.items():
        if isinstance(value, str):
            value = value.strip()
            if field_name == "linked_url" and not value:
                value = None
        setattr(idea, field_name, value)
    idea.updated_at = utc_now()

    session.add(idea)
    session.commit()
    session.refresh(idea)

    xp_awarded = 0
    if prev_stage != "shipped" and idea.stage == "shipped":
        award_xp(session, SHIPPED_BONUS_XP, momentum_delta=15)
        session.refresh(idea)
        xp_awarded = SHIPPED_BONUS_XP

    profile = build_profile_response(session, ai_enabled=is_ai_enabled())
    return IdeaUpdateResponse(idea=idea, profile=profile, xp_awarded=xp_awarded)


@router.delete("/{idea_id}", status_code=204, dependencies=[Depends(require_writer)])
def delete_idea(idea_id: int, session: Session = Depends(get_session)) -> None:
    """Delete an idea node."""
    idea = session.get(IdeaNode, idea_id)
    if idea is None:
        raise HTTPException(status_code=404, detail="Idea node not found")
    session.delete(idea)
    session.commit()


@router.post(
    "/{idea_id}/spawn-orb",
    response_model=Orb,
    status_code=201,
    dependencies=[Depends(require_writer)],
)
def spawn_orb_from_idea(
    idea_id: int,
    session: Session = Depends(get_session),
) -> Orb:
    """Spawn an active floating Orb on the Drift Canvas from a skill milestone or widget idea."""
    idea = session.get(IdeaNode, idea_id)
    if idea is None:
        raise HTTPException(status_code=404, detail="Idea node not found")

    pos_x, pos_y = pick_open_position(session)
    stage_verb = {
        "spark": "Prototype",
        "prototyping": "Advance",
        "shipped": "Polish & share",
    }.get(idea.stage, "Build")
    title = f"{stage_verb}: {idea.title}"[:120]
    description = idea.notes or f"Move '{idea.title}' forward in the {idea.track} track."
    guide_json = generate_quest_guide_json(
        title=title,
        description=description[:600],
        track=idea.track,
        effort_mins=30,
        source="manual",
    )
    orb = Orb(
        title=title,
        description=description[:600],
        track=idea.track,
        effort_mins=30,
        xp_reward=100,
        status="floating",
        source="manual",
        pos_x=pos_x,
        pos_y=pos_y,
        guide_json=guide_json,
    )
    session.add(orb)
    session.commit()
    session.refresh(orb)
    return orb
