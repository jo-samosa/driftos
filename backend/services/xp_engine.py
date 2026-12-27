"""XP, leveling curve, and anti-burnout Momentum engine for DriftOS."""

from __future__ import annotations

import math
from sqlmodel import Session, select

from backend.models import (
    Orb,
    PipelineRun,
    ProfileResponse,
    UserProfile,
    VALID_TRACKS,
)


def calculate_level(total_xp: int) -> int:
    """Level curve: floor(sqrt(total_xp / 100)) + 1."""
    safe_xp = max(0, total_xp)
    return math.floor(math.sqrt(safe_xp / 100)) + 1


def xp_threshold_for_level(level: int) -> int:
    """Total XP required to reach a given level."""
    if level <= 1:
        return 0
    return ((level - 1) ** 2) * 100


def get_or_create_profile(session: Session) -> UserProfile:
    """Return singleton UserProfile (id=1), creating it on first access."""
    profile = session.get(UserProfile, 1)
    if profile is None:
        profile = UserProfile(id=1, total_xp=0, level=1, momentum=48)
        session.add(profile)
        session.commit()
        session.refresh(profile)
    return profile


def award_xp(
    session: Session,
    xp_delta: int,
    momentum_delta: int = 10,
) -> tuple[UserProfile, bool]:
    """Award XP and boost Momentum without punishing missed days.

    Returns (updated_profile, leveled_up).
    """
    profile = get_or_create_profile(session)
    old_level = profile.level
    profile.total_xp = max(0, profile.total_xp + max(0, xp_delta))
    profile.level = calculate_level(profile.total_xp)
    profile.momentum = max(0, min(100, profile.momentum + momentum_delta))
    session.add(profile)
    session.commit()
    session.refresh(profile)
    return profile, profile.level > old_level


def bump_momentum(session: Session, delta: int) -> UserProfile:
    """Nudge Momentum on lightweight captures or reflections."""
    profile = get_or_create_profile(session)
    profile.momentum = max(0, min(100, profile.momentum + delta))
    session.add(profile)
    session.commit()
    session.refresh(profile)
    return profile


def build_profile_response(session: Session, ai_enabled: bool) -> ProfileResponse:
    """Assemble full HUD telemetry including per-track XP totals."""
    profile = get_or_create_profile(session)
    track_xp: dict[str, int] = {track: 0 for track in VALID_TRACKS}

    orbs = session.exec(select(Orb)).all()
    floating_count = 0
    completed_count = 0
    for orb in orbs:
        if orb.status == "floating":
            floating_count += 1
        elif orb.status == "completed":
            completed_count += 1
            if orb.track in track_xp:
                track_xp[orb.track] += orb.xp_reward

    runs = session.exec(select(PipelineRun)).all()
    unreviewed_runs_count = 0
    for run in runs:
        if run.reviewed:
            track_xp["data_etl"] += 150
        else:
            unreviewed_runs_count += 1

    current_level_xp = xp_threshold_for_level(profile.level)
    next_level_xp = xp_threshold_for_level(profile.level + 1)

    return ProfileResponse(
        id=profile.id or 1,
        total_xp=profile.total_xp,
        level=profile.level,
        momentum=profile.momentum,
        notebook_url=profile.notebook_url,
        gemini_url=profile.gemini_url,
        current_level_xp=current_level_xp,
        next_level_xp=next_level_xp,
        track_xp=track_xp,
        floating_orbs_count=floating_count,
        completed_orbs_count=completed_count,
        unreviewed_runs_count=unreviewed_runs_count,
        ai_enabled=ai_enabled,
    )
