"""SQLModel database tables and API request/response schemas for DriftOS."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field as PydanticField
from sqlmodel import Field, SQLModel

TrackType = Literal["data_etl", "app_dev", "ai_auto", "portfolio", "wildcard"]
OrbStatus = Literal["floating", "completed", "snoozed"]
OrbSource = Literal["manual", "ai_generated", "etl_webhook"]
RunStatus = Literal["SUCCESS", "WARNING", "FAILED"]
IdeaCategory = Literal["skill_milestone", "widget_idea", "automation_concept"]
IdeaStage = Literal["spark", "prototyping", "shipped"]

VALID_TRACKS: tuple[str, ...] = ("data_etl", "app_dev", "ai_auto", "portfolio", "wildcard")


def utc_now() -> datetime:
    """Return a timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# SQLModel Database Tables
# ---------------------------------------------------------------------------


class Orb(SQLModel, table=True):
    """Floating reminder / micro-quest displayed on the Drift Canvas."""

    id: Optional[int] = Field(default=None, primary_key=True)
    title: str = Field(index=True)
    description: str = Field(default="")
    track: str = Field(default="wildcard", index=True)
    effort_mins: int = Field(default=15)
    xp_reward: int = Field(default=75)
    status: str = Field(default="floating", index=True)
    source: str = Field(default="manual")
    pos_x: float = Field(default=50.0)
    pos_y: float = Field(default=50.0)
    guide_json: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utc_now)
    completed_at: Optional[datetime] = Field(default=None)


class Memory(SQLModel, table=True):
    """Persistent personal assistant thought, snippet, link, or reflection."""

    id: Optional[int] = Field(default=None, primary_key=True)
    content: str
    ai_summary: Optional[str] = Field(default=None)
    tags: str = Field(default="")
    track: Optional[str] = Field(default=None, index=True)
    pinned: bool = Field(default=False, index=True)
    created_at: datetime = Field(default_factory=utc_now)


class PipelineRun(SQLModel, table=True):
    """Automated routine ETL run received via webhook or scheduled job."""

    id: Optional[int] = Field(default=None, primary_key=True)
    run_key: Optional[str] = Field(default=None, unique=True, index=True)
    pipeline_name: str = Field(index=True)
    run_status: str = Field(default="SUCCESS")
    rows_extracted: int = Field(default=0)
    rows_loaded: int = Field(default=0)
    rows_quarantined: int = Field(default=0)
    anomalies_json: str = Field(default="[]")
    loaded_rows_json: str = Field(default="[]")
    quarantined_rows_json: str = Field(default="[]")
    reviewed: bool = Field(default=False, index=True)
    review_notes: Optional[str] = Field(default=None)
    ran_at: datetime = Field(default_factory=utc_now)


class IdeaNode(SQLModel, table=True):
    """Skill tree milestone, micro-SaaS widget idea, or automation concept."""

    id: Optional[int] = Field(default=None, primary_key=True)
    title: str = Field(index=True)
    category: str = Field(default="skill_milestone", index=True)
    track: str = Field(default="portfolio", index=True)
    stage: str = Field(default="spark", index=True)
    notes: str = Field(default="")
    linked_url: Optional[str] = Field(default=None)
    updated_at: datetime = Field(default_factory=utc_now)


class UserProfile(SQLModel, table=True):
    """Singleton gamification state and Hyperwidget launcher settings."""

    id: Optional[int] = Field(default=1, primary_key=True)
    total_xp: int = Field(default=0)
    level: int = Field(default=1)
    momentum: int = Field(default=48)
    notebook_url: str = Field(default="https://notebooklm.google.com/")
    gemini_url: str = Field(default="https://gemini.google.com/app")


# ---------------------------------------------------------------------------
# API Request / Response Schemas
# ---------------------------------------------------------------------------


class ProfileResponse(BaseModel):
    id: int
    total_xp: int
    level: int
    momentum: int
    notebook_url: str
    gemini_url: str
    current_level_xp: int
    next_level_xp: int
    track_xp: dict[str, int]
    floating_orbs_count: int
    completed_orbs_count: int
    unreviewed_runs_count: int
    ai_enabled: bool


class ProfileUpdate(BaseModel):
    notebook_url: Optional[str] = None
    gemini_url: Optional[str] = None


class OrbCreate(BaseModel):
    title: str = PydanticField(min_length=1, max_length=140)
    description: str = PydanticField(default="", max_length=1200)
    track: TrackType = "wildcard"
    effort_mins: int = PydanticField(default=15, ge=5, le=180)
    xp_reward: int = PydanticField(default=75, ge=10, le=500)
    source: OrbSource = "manual"
    pos_x: Optional[float] = PydanticField(default=None, ge=8.0, le=92.0)
    pos_y: Optional[float] = PydanticField(default=None, ge=10.0, le=88.0)


class OrbUpdate(BaseModel):
    title: Optional[str] = PydanticField(default=None, min_length=1, max_length=140)
    description: Optional[str] = PydanticField(default=None, max_length=1200)
    track: Optional[TrackType] = None
    effort_mins: Optional[int] = PydanticField(default=None, ge=5, le=180)
    xp_reward: Optional[int] = PydanticField(default=None, ge=10, le=500)
    status: Optional[OrbStatus] = None
    pos_x: Optional[float] = PydanticField(default=None, ge=6.0, le=94.0)
    pos_y: Optional[float] = PydanticField(default=None, ge=8.0, le=92.0)


class OrbCompleteResponse(BaseModel):
    orb: Orb
    profile: ProfileResponse
    xp_awarded: int
    leveled_up: bool


class OrbShuffleRequest(BaseModel):
    restore_snoozed: bool = False


class MemoryCreate(BaseModel):
    content: str = PydanticField(min_length=1, max_length=4000)
    tags: Optional[str] = None
    track: Optional[TrackType] = None
    pinned: bool = False


class MemoryUpdate(BaseModel):
    content: Optional[str] = PydanticField(default=None, min_length=1, max_length=4000)
    tags: Optional[str] = None
    track: Optional[TrackType] = None
    pinned: Optional[bool] = None


class ProposedQuest(BaseModel):
    title: str
    description: str
    track: TrackType
    effort_mins: int
    xp_reward: int


class MemorySynthesizeResponse(BaseModel):
    summary: str
    engine: Literal["gemini", "deterministic"]
    proposals: list[ProposedQuest]


class ClaimRowPayload(BaseModel):
    row: int = PydanticField(default=0, ge=0)
    claim_id: str = PydanticField(default="", max_length=64)
    service_date: str = PydanticField(default="", max_length=32)
    cdt_code: Optional[str] = PydanticField(default=None, max_length=32)
    billed_amount: float = 0.0
    provider_region: str = PydanticField(default="", max_length=32)
    reasons: list[str] = PydanticField(default_factory=list)
    triggered_rules: list[str] = PydanticField(default_factory=list)


class PipelineIngestRequest(BaseModel):
    run_key: Optional[str] = PydanticField(default=None, max_length=128)
    pipeline_name: str = PydanticField(min_length=1, max_length=160)
    run_status: RunStatus = "SUCCESS"
    rows_extracted: int = PydanticField(ge=0)
    rows_loaded: int = PydanticField(ge=0)
    rows_quarantined: int = PydanticField(ge=0)
    anomalies: list[str] = PydanticField(default_factory=list)
    loaded_rows: list[ClaimRowPayload] = PydanticField(default_factory=list)
    quarantined_rows: list[ClaimRowPayload] = PydanticField(default_factory=list)
    ran_at: Optional[datetime] = None


class PipelineRunRead(BaseModel):
    id: int
    run_key: Optional[str]
    pipeline_name: str
    run_status: str
    rows_extracted: int
    rows_loaded: int
    rows_quarantined: int
    anomalies: list[str]
    loaded_rows: list[ClaimRowPayload] = PydanticField(default_factory=list)
    quarantined_rows: list[ClaimRowPayload] = PydanticField(default_factory=list)
    reviewed: bool
    review_notes: Optional[str]
    ran_at: datetime


class PipelineDeckResponse(BaseModel):
    total_runs: int
    clean_load_rate: float
    total_anomalies: int
    unreviewed_runs: int
    runs: list[PipelineRunRead]


class PipelineIngestResponse(BaseModel):
    run: PipelineRunRead
    spawned_orb: Optional[Orb]
    duplicate: bool = False


class PipelineReviewRequest(BaseModel):
    review_notes: str = PydanticField(default="", max_length=2000)


class PipelineReviewResponse(BaseModel):
    run: PipelineRunRead
    profile: ProfileResponse
    xp_awarded: int


class IdeaCreate(BaseModel):
    title: str = PydanticField(min_length=1, max_length=160)
    category: IdeaCategory = "widget_idea"
    track: TrackType = "app_dev"
    stage: IdeaStage = "spark"
    notes: str = PydanticField(default="", max_length=3000)
    linked_url: Optional[str] = PydanticField(default=None, max_length=500)


class IdeaUpdate(BaseModel):
    title: Optional[str] = PydanticField(default=None, min_length=1, max_length=160)
    category: Optional[IdeaCategory] = None
    track: Optional[TrackType] = None
    stage: Optional[IdeaStage] = None
    notes: Optional[str] = PydanticField(default=None, max_length=3000)
    linked_url: Optional[str] = PydanticField(default=None, max_length=500)


class IdeaUpdateResponse(BaseModel):
    idea: IdeaNode
    profile: ProfileResponse
    xp_awarded: int = 0


class QuestStepSchema(BaseModel):
    title: str
    detail: str
    tip: Optional[str] = None


class QuestGuideSchema(BaseModel):
    tagline: str
    narrative: str
    diagram_kind: str
    diagram_caption: str
    steps: list[QuestStepSchema]
    definition_of_done: str


class ClarifyingQuestion(BaseModel):
    id: str
    prompt: str
    options: list[str]
    allow_custom: bool = True


class OrbClarifyRequest(BaseModel):
    idea: str = PydanticField(default="", max_length=600)
    track: Optional[TrackType] = None
    from_memories: bool = False


class OrbClarifyResponse(BaseModel):
    needs_guidance: bool = True
    draft_title: str
    suggested_track: TrackType
    assistant_note: str
    engine: Literal["gemini", "deterministic"]
    questions: list[ClarifyingQuestion]


class OrbGenerateRequest(BaseModel):
    idea: str = PydanticField(default="", max_length=600)
    track: Optional[TrackType] = None
    from_memories: bool = False
    answers: dict[str, str] = PydanticField(default_factory=dict)
    effort_mins: Optional[int] = PydanticField(default=None, ge=5, le=180)
    xp_reward: Optional[int] = PydanticField(default=None, ge=10, le=500)


class TimelinePoint(BaseModel):
    label: str
    xp_delta: int
    cumulative_xp: int
    track: str


class TimelineEvent(BaseModel):
    event_id: str
    kind: Literal["orb_completed", "pipeline_reviewed", "idea_shipped"]
    entity_id: int
    title: str
    subtitle: str
    track: str
    xp_earned: int
    effort_mins: Optional[int] = None
    linked_url: Optional[str] = None
    completed_at: datetime
    orb: Optional[Orb] = None


class TimelineResponse(BaseModel):
    total_completed: int
    total_xp_logged: int
    orbs_completed: int
    pipelines_reviewed: int
    ideas_shipped: int
    xp_series: list[TimelinePoint]
    events: list[TimelineEvent]
