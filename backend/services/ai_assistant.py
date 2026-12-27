"""Optional Gemini AI assistant with deterministic offline fallback.

Uses `google-genai` when `GEMINI_API_KEY` is configured in the environment.
When absent or unreachable, falls back cleanly to deterministic keyword tagging,
track classification, and micro-quest synthesis so DriftOS runs out of the box
with zero API keys.
"""

from __future__ import annotations

import json
import os
import re
from typing import Literal

from backend.models import Memory, ProposedQuest, TrackType, VALID_TRACKS

TRACK_KEYWORDS: dict[TrackType, tuple[str, ...]] = {
    "data_etl": (
        "etl",
        "sql",
        "mysql",
        "postgres",
        "neon",
        "bigquery",
        "dbt",
        "pipeline",
        "claim",
        "dentaldb",
        "cdt",
        "schema",
        "idempot",
        "quarantine",
        "cron",
        "csv",
        "warehouse",
        "analytics",
        "anomaly",
        "audit",
        "sox",
        "compliance",
    ),
    "app_dev": (
        "react",
        "vite",
        "tailwind",
        "fastapi",
        "frontend",
        "widget",
        "micro-saas",
        "saas",
        "ui",
        "ux",
        "css",
        "typescript",
        "component",
        "endpoint",
        "api",
        "cloud run",
        "docker",
        "dashboard",
        "streamlit",
    ),
    "ai_auto": (
        "gemini",
        "llm",
        "prompt",
        "agent",
        "automation",
        "workflow",
        "notebooklm",
        "webhook",
        "github actions",
        "bot",
        "triage",
        "summarize",
        "ai",
        "scrape",
    ),
    "portfolio": (
        "readme",
        "resume",
        "github",
        "linkedin",
        "portfolio",
        "architecture",
        "diagram",
        "mermaid",
        "interview",
        "capella",
        "cvs",
        "aetna",
        "career",
        "internal",
        "demo",
        "metric",
    ),
    "wildcard": ("idea", "spark", "brainstorm", "experiment", "note"),
}

TAG_LEXICON: tuple[str, ...] = (
    "etl",
    "sql",
    "dbt",
    "mysql",
    "postgres",
    "neon",
    "bigquery",
    "fastapi",
    "react",
    "widget",
    "micro-saas",
    "gemini",
    "notebooklm",
    "automation",
    "github-actions",
    "cloud-run",
    "dentaldb",
    "idempotency",
    "data-quality",
    "compliance",
    "portfolio",
    "readme",
    "resume",
    "architecture",
    "idea",
)


def is_ai_enabled() -> bool:
    """Return True when GEMINI_API_KEY is configured."""
    return bool(os.getenv("GEMINI_API_KEY", "").strip())


def _clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def classify_track_deterministic(content: str) -> TrackType:
    """Classify text into a DriftOS skill track via keyword scoring."""
    lowered = content.lower()
    best_track: TrackType = "wildcard"
    best_score = 0
    for track, keywords in TRACK_KEYWORDS.items():
        if track == "wildcard":
            continue
        score = sum(1 for kw in keywords if kw in lowered)
        if score > best_score:
            best_score = score
            best_track = track
    return best_track


def extract_tags_deterministic(content: str, track: str | None = None) -> list[str]:
    """Extract clean, deduplicated lowercase tags from freeform input."""
    lowered = content.lower()
    found: list[str] = []

    # Preserve explicit #hashtags first
    for match in re.findall(r"#([a-z0-9][a-z0-9_-]{1,24})", lowered):
        if match not in found:
            found.append(match)

    # Match domain lexicon
    for term in TAG_LEXICON:
        probe = term.replace("-", " ")
        if term in lowered or probe in lowered:
            if term not in found:
                found.append(term)

    if not found:
        fallback_map = {
            "data_etl": ["etl", "data-quality"],
            "app_dev": ["app-dev", "widget"],
            "ai_auto": ["ai-auto", "workflow"],
            "portfolio": ["portfolio", "career"],
            "wildcard": ["spark", "note"],
        }
        found.extend(fallback_map.get(track or "wildcard", ["note"]))

    return found[:5]


def summarize_deterministic(content: str) -> str:
    """Create a concise one-line synthesis without an external API."""
    cleaned = _clean_text(content)
    # Use the first sentence if short and readable.
    first_sentence = re.split(r"(?<=[.!?])\s+", cleaned)[0]
    candidate = first_sentence if len(first_sentence) >= 24 else cleaned
    if len(candidate) > 110:
        return candidate[:107].rstrip() + "..."
    return candidate


def _call_gemini_json(prompt: str) -> dict | None:
    """Optional Gemini JSON helper; returns None on missing key or any failure."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.35,
            ),
        )
        raw = (response.text or "").strip()
        if not raw:
            return None
        return json.loads(raw)
    except Exception:
        return None


def analyze_memory(
    content: str,
    explicit_track: str | None = None,
    explicit_tags: str | None = None,
) -> tuple[str, str, str]:
    """Return (ai_summary, comma_separated_tags, track) for a newly captured memory."""
    det_track = explicit_track if explicit_track in VALID_TRACKS else classify_track_deterministic(content)
    det_tags = extract_tags_deterministic(content, det_track)
    det_summary = summarize_deterministic(content)

    if is_ai_enabled():
        prompt = (
            "You are DriftOS, a concise career & technical skill growth assistant. "
            "Analyze this captured note and return strict JSON with keys: "
            '`summary` (1 concise sentence <= 105 chars), '
            '`track` (one of: "data_etl", "app_dev", "ai_auto", "portfolio", "wildcard"), '
            "`tags` (array of 2 to 4 lowercase kebab-case tags).\n\n"
            f"Note: {content}"
        )
        parsed = _call_gemini_json(prompt)
        if isinstance(parsed, dict):
            summary = str(parsed.get("summary") or det_summary).strip()[:140]
            ai_track = str(parsed.get("track") or det_track).strip()
            track = explicit_track if explicit_track in VALID_TRACKS else (
                ai_track if ai_track in VALID_TRACKS else det_track
            )
            raw_tags = parsed.get("tags")
            if isinstance(raw_tags, list) and raw_tags:
                ai_tags = [re.sub(r"[^a-z0-9_-]", "", str(t).lower()) for t in raw_tags]
                ai_tags = [t for t in ai_tags if t]
            else:
                ai_tags = det_tags

            merged_tags = _merge_tags(explicit_tags, ai_tags)
            return summary, merged_tags, track

    return det_summary, _merge_tags(explicit_tags, det_tags), det_track


def _merge_tags(explicit_tags: str | None, inferred_tags: list[str]) -> str:
    combined: list[str] = []
    if explicit_tags:
        for item in explicit_tags.split(","):
            cleaned = re.sub(r"[^a-z0-9_-]", "", item.strip().lower())
            if cleaned and cleaned not in combined:
                combined.append(cleaned)
    for item in inferred_tags:
        if item and item not in combined:
            combined.append(item)
    return ",".join(combined[:6])


def _trim_words(text: str, max_len: int) -> str:
    if len(text) <= max_len:
        return text
    cut = text[: max_len - 3].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return f"{cut}..." if cut else f"{text[: max_len - 3]}..."


def memory_to_orb_payload(memory: Memory) -> ProposedQuest:
    """Convert a single Memory into a crisp, playable micro-quest Orb."""
    cleaned = _clean_text(memory.content)
    track: TrackType = (
        memory.track  # type: ignore[assignment]
        if memory.track in VALID_TRACKS
        else classify_track_deterministic(cleaned)
    )
    headline = memory.ai_summary or summarize_deterministic(cleaned)
    if not re.match(
        r"^(add|build|ship|write|draft|test|review|wire|refactor|create|explore|check|sketch|quantify|document)\b",
        headline,
        re.I,
    ):
        headline = f"Explore: {headline}"
    title = _trim_words(headline, 62)

    effort = 15 if len(cleaned) < 160 else 30
    xp_reward = 75 if effort <= 15 else 110
    return ProposedQuest(
        title=title,
        description=f"Spawned from Memory #{memory.id}: {cleaned[:420]}",
        track=track,
        effort_mins=effort,
        xp_reward=xp_reward,
    )


def synthesize_memories(
    memories: list[Memory],
) -> tuple[str, Literal["gemini", "deterministic"], list[ProposedQuest]]:
    """Synthesize recent memories into an executive summary and 3 concrete micro-quests."""
    if not memories:
        return (
            "Your Memory Vault is ready for your first spark. Capture a project note, SQL idea, or micro-SaaS thought below.",
            "deterministic",
            [
                ProposedQuest(
                    title="Sketch DentalDB architecture diagram in Mermaid",
                    description="Map data flow, system boundaries, and MySQL vs. MongoDB storage choices at the top of your README.",
                    track="portfolio",
                    effort_mins=15,
                    xp_reward=90,
                ),
                ProposedQuest(
                    title="Add duplicate-ID quarantine test to weekly ETL",
                    description="Verify that running the weekly synthetic claims pipeline twice never creates duplicate rows.",
                    track="data_etl",
                    effort_mins=30,
                    xp_reward=125,
                ),
                ProposedQuest(
                    title="Prototype a 1-page benefit calculator micro-widget",
                    description="Build a small, standalone calculator widget with clean state handling and zero PHI.",
                    track="app_dev",
                    effort_mins=30,
                    xp_reward=115,
                ),
            ],
        )

    recent_slice = memories[:8]
    if is_ai_enabled():
        bullet_list = "\n".join(
            f"- [{m.track or 'wildcard'}] ({m.tags}) {m.content[:280]}" for m in recent_slice
        )
        prompt = (
            "You are DriftOS, a gamified skill-growth assistant for an IT Analytics & App Dev builder. "
            "Synthesize these recent captured notes and return strict JSON:\n"
            '{"summary": "2-sentence synthesis of current themes and momentum", '
            '"proposals": ['
            '{"title": "short action <= 62 chars", "description": "concrete next step <= 220 chars", '
            '"track": "data_etl|app_dev|ai_auto|portfolio|wildcard", "effort_mins": 15, "xp_reward": 90}'
            "]}\n"
            "Return exactly 3 concrete micro-quests (effort_mins must be 5, 15, 30, or 60; xp_reward 50-150).\n\n"
            f"Memories:\n{bullet_list}"
        )
        parsed = _call_gemini_json(prompt)
        if isinstance(parsed, dict) and isinstance(parsed.get("proposals"), list):
            proposals: list[ProposedQuest] = []
            for item in parsed["proposals"][:3]:
                if not isinstance(item, dict):
                    continue
                raw_track = str(item.get("track", "wildcard"))
                track: TrackType = raw_track if raw_track in VALID_TRACKS else "wildcard"  # type: ignore[assignment]
                effort = int(item.get("effort_mins", 15))
                if effort not in (5, 15, 30, 60):
                    effort = 15
                xp = max(50, min(150, int(item.get("xp_reward", 90))))
                proposals.append(
                    ProposedQuest(
                        title=str(item.get("title", "Ship next micro-milestone"))[:70],
                        description=str(item.get("description", ""))[:300],
                        track=track,
                        effort_mins=effort,
                        xp_reward=xp,
                    )
                )
            if proposals:
                summary = str(parsed.get("summary") or "Synthesized your latest notes into focused quests.").strip()
                return summary, "gemini", proposals

    # Deterministic synthesis fallback
    track_counts: dict[str, int] = {}
    all_tags: list[str] = []
    for mem in recent_slice:
        trk = mem.track or classify_track_deterministic(mem.content)
        track_counts[trk] = track_counts.get(trk, 0) + 1
        for tag in mem.tags.split(","):
            t = tag.strip()
            if t and t not in all_tags:
                all_tags.append(t)

    dominant_track = max(track_counts, key=track_counts.get)  # type: ignore[arg-type]
    track_labels = {
        "data_etl": "Data & ETL Engineering",
        "app_dev": "Web Apps & Micro-Widgets",
        "ai_auto": "AI Workflow Automation",
        "portfolio": "Production Portfolio Polish",
        "wildcard": "Exploratory Sparks",
    }
    top_tags = ", ".join(f"#{t}" for t in all_tags[:4]) or "#growth"
    summary = (
        f"Across your last {len(recent_slice)} notes, your strongest pull is toward "
        f"{track_labels.get(dominant_track, 'hands-on building')} ({top_tags}). "
        "Here are 3 concrete micro-quests distilled directly from what you've been exploring."
    )

    proposals: list[ProposedQuest] = []
    used_titles: set[str] = set()
    # Prioritize pinned memories first when crafting quests
    ordered = sorted(recent_slice, key=lambda m: (not m.pinned, -(m.id or 0)))
    for mem in ordered:
        if len(proposals) >= 3:
            break
        q = memory_to_orb_payload(mem)
        if q.title not in used_titles:
            used_titles.add(q.title)
            proposals.append(q)

    # Pad up to 3 proposals with track-aligned builder quests if fewer than 3 memories exist
    curated_backups: list[ProposedQuest] = [
        ProposedQuest(
            title="Document MySQL vs. MongoDB trade-off in DentalDB README",
            description="Write a crisp 5-bullet architecture decision record explaining why structured claims live in relational tables while unstructured notes fit documents.",
            track="portfolio",
            effort_mins=15,
            xp_reward=85,
        ),
        ProposedQuest(
            title="Run weekly synthetic claims ETL & inspect quarantine log",
            description="Execute automation/weekly_etl.py locally, verify duplicate claim IDs are caught, and log your anomaly review.",
            track="data_etl",
            effort_mins=15,
            xp_reward=120,
        ),
        ProposedQuest(
            title="Wire a 1-click prompt pack workflow into your daily routine",
            description="Pin 2 active project notes in the Memory Vault and launch a focused Gemini + NotebookLM architecture session.",
            track="ai_auto",
            effort_mins=15,
            xp_reward=80,
        ),
    ]
    for backup in curated_backups:
        if len(proposals) >= 3:
            break
        if backup.title not in used_titles:
            proposals.append(backup)

    return summary, "deterministic", proposals[:3]
