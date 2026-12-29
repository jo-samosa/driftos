"""Memory Vault router — persistent assistant notes, auto-tagging, and quest synthesis."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import (
    Memory,
    MemoryCreate,
    MemorySynthesizeResponse,
    MemoryUpdate,
    Orb,
)
from backend.routers.orbs import pick_open_position
from backend.services.ai_assistant import (
    analyze_memory,
    generate_quest_guide_json,
    memory_to_orb_payload,
    synthesize_memories,
)
from backend.services.firebase_auth import require_writer
from backend.services.xp_engine import bump_momentum

router = APIRouter(prefix="/api/memories", tags=["memories"])


@router.get("", response_model=list[Memory])
def list_memories(
    q: Optional[str] = Query(default=None),
    track: Optional[str] = Query(default=None),
    pinned: Optional[bool] = Query(default=None),
    session: Session = Depends(get_session),
) -> list[Memory]:
    """List captured memories with optional keyword, track, and pinned filters."""
    statement = select(Memory)
    if track:
        statement = statement.where(Memory.track == track)
    if pinned is not None:
        statement = statement.where(Memory.pinned == pinned)
    statement = statement.order_by(Memory.pinned.desc(), Memory.created_at.desc())
    memories = list(session.exec(statement).all())

    if q and q.strip():
        needle = q.strip().lower()
        memories = [
            m
            for m in memories
            if needle in m.content.lower()
            or needle in (m.tags or "").lower()
            or needle in (m.ai_summary or "").lower()
        ]
    return memories


@router.post("", response_model=Memory, status_code=201, dependencies=[Depends(require_writer)])
def create_memory(
    payload: MemoryCreate,
    session: Session = Depends(get_session),
) -> Memory:
    """Permanently store a thought, link, or reflection with auto-tagging."""
    content = payload.content.strip()
    ai_summary, tags, track = analyze_memory(
        content=content,
        explicit_track=payload.track,
        explicit_tags=payload.tags,
    )
    memory = Memory(
        content=content,
        ai_summary=ai_summary,
        tags=tags,
        track=track,
        pinned=payload.pinned,
    )
    session.add(memory)
    session.commit()
    bump_momentum(session, delta=4)
    session.refresh(memory)
    return memory


@router.patch("/{memory_id}", response_model=Memory, dependencies=[Depends(require_writer)])
def update_memory(
    memory_id: int,
    payload: MemoryUpdate,
    session: Session = Depends(get_session),
) -> Memory:
    """Update a memory's pinned state, content, tags, or track."""
    memory = session.get(Memory, memory_id)
    if memory is None:
        raise HTTPException(status_code=404, detail="Memory not found")

    update_data = payload.model_dump(exclude_unset=True)
    if "content" in update_data and update_data["content"] is not None:
        cleaned = update_data["content"].strip()
        summary, auto_tags, auto_track = analyze_memory(
            content=cleaned,
            explicit_track=update_data.get("track", memory.track),
            explicit_tags=update_data.get("tags", memory.tags),
        )
        memory.content = cleaned
        memory.ai_summary = summary
        if "tags" not in update_data:
            memory.tags = auto_tags
        if "track" not in update_data:
            memory.track = auto_track

    if "tags" in update_data and update_data["tags"] is not None:
        memory.tags = ",".join(
            t.strip().lower() for t in update_data["tags"].split(",") if t.strip()
        )
    if "track" in update_data:
        memory.track = update_data["track"]
    if "pinned" in update_data and update_data["pinned"] is not None:
        memory.pinned = update_data["pinned"]

    session.add(memory)
    session.commit()
    session.refresh(memory)
    return memory


@router.delete("/{memory_id}", status_code=204, dependencies=[Depends(require_writer)])
def delete_memory(memory_id: int, session: Session = Depends(get_session)) -> None:
    """Remove a memory from the vault."""
    memory = session.get(Memory, memory_id)
    if memory is None:
        raise HTTPException(status_code=404, detail="Memory not found")
    session.delete(memory)
    session.commit()


@router.post(
    "/{memory_id}/to-orb",
    response_model=Orb,
    status_code=201,
    dependencies=[Depends(require_writer)],
)
def convert_memory_to_orb(
    memory_id: int,
    session: Session = Depends(get_session),
) -> Orb:
    """Convert any stored memory into a playable floating Orb on Layer 1."""
    memory = session.get(Memory, memory_id)
    if memory is None:
        raise HTTPException(status_code=404, detail="Memory not found")

    proposal = memory_to_orb_payload(memory)
    pos_x, pos_y = pick_open_position(session)
    guide_json = generate_quest_guide_json(
        title=proposal.title,
        description=proposal.description,
        track=proposal.track,
        effort_mins=proposal.effort_mins,
        source="ai_generated",
    )
    orb = Orb(
        title=proposal.title,
        description=proposal.description,
        track=proposal.track,
        effort_mins=proposal.effort_mins,
        xp_reward=proposal.xp_reward,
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


@router.post("/synthesize", response_model=MemorySynthesizeResponse)
def synthesize_recent_memories(
    session: Session = Depends(get_session),
) -> MemorySynthesizeResponse:
    """Synthesize recent memories into 3 actionable micro-quests (Gemini or deterministic)."""
    memories = list(
        session.exec(
            select(Memory).order_by(Memory.pinned.desc(), Memory.created_at.desc())
        ).all()
    )
    summary, engine_name, proposals = synthesize_memories(memories)
    return MemorySynthesizeResponse(
        summary=summary,
        engine=engine_name,
        proposals=proposals,
    )
