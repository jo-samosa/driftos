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

from backend.models import (
    ClarifyingQuestion,
    Memory,
    OrbClarifyResponse,
    ProposedQuest,
    QuestGuideSchema,
    QuestStepSchema,
    TrackType,
    VALID_TRACKS,
)

VALID_DIAGRAM_KINDS: tuple[str, ...] = (
    "etl_review",
    "architecture_diagram",
    "idempotent_upsert",
    "benefit_widget",
    "gemini_triage",
    "resume_metrics",
    "dbt_lineage",
    "generic_build",
)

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


def _pick_diagram_kind(title: str, description: str, track: str, source: str) -> str:
    combined = f"{title} {description}".lower()
    if source == "etl_webhook" or "review etl" in combined or "quarantine" in combined:
        return "etl_review"
    if "mermaid" in combined or "architecture" in combined or "diagram" in combined:
        return "architecture_diagram"
    if "idempot" in combined or "upsert" in combined or "duplicate" in combined:
        return "idempotent_upsert"
    if any(k in combined for k in ("benefit", "estimator", "calculator", "cob", "deductible")):
        return "benefit_widget"
    if "dbt" in combined or "staging" in combined or "mart_" in combined or "warehouse" in combined:
        return "dbt_lineage"
    if any(k in combined for k in ("gemini", "triage", "prompt", "llm", "summarize", "agent")):
        return "gemini_triage"
    if any(k in combined for k in ("resume", "metric", "readme", "portfolio", "interview", "linkedin")):
        return "resume_metrics"
    track_defaults = {
        "data_etl": "etl_review",
        "app_dev": "generic_build",
        "ai_auto": "gemini_triage",
        "portfolio": "resume_metrics",
        "wildcard": "generic_build",
    }
    return track_defaults.get(track, "generic_build")


def _diagram_caption_for(kind: str, subject: str) -> str:
    captions = {
        "etl_review": f"Flow for {subject}: validate raw non-PHI rows, split clean loads from quarantined anomalies, and log your review.",
        "architecture_diagram": f"System map for {subject}: keep boundaries, APIs, and storage choices legible at a glance.",
        "idempotent_upsert": f"Idempotency blueprint for {subject}: repeating the exact same run leaves row counts clean with zero duplicates.",
        "benefit_widget": f"Calculation blueprint for {subject}: transparent step-by-step inputs and breakdown using strictly synthetic data.",
        "gemini_triage": f"AI workflow blueprint for {subject}: deterministic guardrails wrap a structured prompt with safe offline fallback.",
        "resume_metrics": f"Impact blueprint for {subject}: turn raw tools into concrete Action + Stack + Verifiable Metric proof.",
        "dbt_lineage": f"Lineage blueprint for {subject}: raw landing data → tested staging layer → decision-ready mart summary.",
        "generic_build": f"Execution loop for {subject}: scope one crisp slice, build hands-on, verify edge cases, and log your takeaway.",
    }
    return captions.get(kind, captions["generic_build"])


def generate_quest_guide_json(
    title: str,
    description: str,
    track: str,
    effort_mins: int = 15,
    source: str = "manual",
    answers: dict[str, str] | None = None,
) -> str:
    """Generate and serialize a rich QuestGuideSchema for any newly created/spawned orb."""
    clean_title = _clean_text(title)
    clean_desc = _clean_text(description)
    safe_track = track if track in VALID_TRACKS else "wildcard"
    clean_answers = {
        k: _clean_text(v) for k, v in (answers or {}).items() if _clean_text(v)
    }

    if is_ai_enabled():
        answers_block = (
            "\n".join(f"- {k}: {v}" for k, v in clean_answers.items())
            if clean_answers
            else "(none)"
        )
        prompt = (
            "You are DriftOS, a practical IT Analytics, Data Engineering, Web App, and AI Automation coach. "
            "Create a motivating, concrete step-by-step quest guide in strict JSON for this floating orb:\n"
            '{"tagline": "short <= 80 char hook", '
            '"narrative": "2-3 clear plain-English sentences explaining what this task achieves and why it builds real engineering credibility", '
            f'"diagram_kind": "one of {", ".join(VALID_DIAGRAM_KINDS)}", '
            '"diagram_caption": "1 clear sentence explaining the simple visual diagram", '
            '"steps": [{"title": "action title", "detail": "concrete step instruction", "tip": "optional concise pro tip"}], '
            '"definition_of_done": "1 concrete verifiable completion check"}\n'
            "Provide 4 actionable steps. Strictly non-PHI.\n\n"
            f"Title: {clean_title}\n"
            f"Description: {clean_desc or '(none)'}\n"
            f"Track: {safe_track}\n"
            f"Effort: {effort_mins} minutes\n"
            f"User clarifying answers:\n{answers_block}"
        )
        parsed = _call_gemini_json(prompt)
        if isinstance(parsed, dict) and isinstance(parsed.get("steps"), list) and parsed["steps"]:
            raw_kind = str(parsed.get("diagram_kind") or "")
            diagram_kind = (
                raw_kind
                if raw_kind in VALID_DIAGRAM_KINDS
                else _pick_diagram_kind(clean_title, clean_desc, safe_track, source)
            )
            steps: list[QuestStepSchema] = []
            for s in parsed["steps"][:5]:
                if isinstance(s, dict) and s.get("title"):
                    steps.append(
                        QuestStepSchema(
                            title=str(s["title"]).strip()[:110],
                            detail=str(s.get("detail") or "").strip()[:360],
                            tip=str(s["tip"]).strip()[:220] if s.get("tip") else None,
                        )
                    )
            if steps:
                guide = QuestGuideSchema(
                    tagline=str(parsed.get("tagline") or f"Focused {effort_mins}m builder sprint").strip()[:120],
                    narrative=str(parsed.get("narrative") or clean_desc or clean_title).strip()[:700],
                    diagram_kind=diagram_kind,
                    diagram_caption=str(
                        parsed.get("diagram_caption") or _diagram_caption_for(diagram_kind, clean_title)
                    ).strip()[:240],
                    steps=steps,
                    definition_of_done=str(
                        parsed.get("definition_of_done")
                        or f"Completed '{clean_title}' and logged your key takeaway in DriftOS."
                    ).strip()[:280],
                )
                return guide.model_dump_json()

    # Deterministic context-aware guide builder (tailored to exact title, track & answers)
    diagram_kind = _pick_diagram_kind(clean_title, clean_desc, safe_track, source)
    target_project = clean_answers.get("project") or clean_answers.get("context") or ""
    deliverable = clean_answers.get("deliverable") or clean_answers.get("output") or ""
    focus_angle = clean_answers.get("focus") or ""

    track_narratives = {
        "data_etl": (
            f"This quest sharpens real-world data engineering discipline around '{clean_title}'. "
            "Instead of one-off scripts, focusing on explicit validation rules, clean quarantine handling, "
            "and repeatable execution gives you verifiable engineering proof for analytics and compliance roles."
        ),
        "app_dev": (
            f"Shipping '{clean_title}' builds momentum through a small, tactile product slice you can actually click and demo. "
            "Keeping scope tight, state predictable, and configuration environment-driven ensures it stays portfolio-ready."
        ),
        "ai_auto": (
            f"'{clean_title}' connects deterministic software guardrails with focused AI assistance. "
            "Pairing structured prompts with predictable fallbacks makes your workflow reliable enough to run on a schedule or show clients."
        ),
        "portfolio": (
            f"'{clean_title}' turns behind-the-scenes effort into clear, 30-second proof of engineering judgment. "
            "Hiring managers look for concrete architecture, trade-offs, and measurable outcomes rather than bare tool lists."
        ),
        "wildcard": (
            f"Treat '{clean_title}' as a guilt-free {effort_mins}-minute exploration sprint. "
            "Testing a hunch hands-on quickly reveals whether it deserves a full prototype in Idea Forge or a quick note in your Memory Vault."
        ),
    }

    narrative_parts = []
    if clean_desc:
        narrative_parts.append(clean_desc if clean_desc.endswith((".", "!", "?")) else f"{clean_desc}.")
    narrative_parts.append(track_narratives[safe_track])
    if target_project or deliverable:
        tailor_bits = [
            f"Target workspace: {target_project}" if target_project else "",
            f"Concrete deliverable: {deliverable}" if deliverable else "",
        ]
        narrative_parts.append(" ".join(b for b in tailor_bits if b) + ".")

    scope_target = target_project or "your target project folder or scratch repo"
    output_target = deliverable or "a working mini-artifact, clean diff, or saved note"

    step_templates: dict[str, list[QuestStepSchema]] = {
        "data_etl": [
            QuestStepSchema(
                title=f"Define synthetic inputs & edge cases for '{_trim_words(clean_title, 42)}'",
                detail=f"In {scope_target}, prepare a small non-PHI sample including at least 2 realistic bad rows (duplicate ID, missing code, or invalid range).",
                tip="Always keep synthetic test fixtures strictly non-PHI so you can safely publish them on GitHub.",
            ),
            QuestStepSchema(
                title=f"Implement the core rule ({focus_angle or 'validation & quarantine'})",
                detail=f"Write clean, modular transform/validation code that isolates bad rows with human-readable reasons instead of failing silently.",
            ),
            QuestStepSchema(
                title="Run twice to prove idempotency",
                detail="Execute your script or query twice on the same batch and confirm row counts remain exact with zero duplicates.",
                tip="Add a 10-line pytest assertion locking in your double-run check so future edits can't regress it.",
            ),
            QuestStepSchema(
                title=f"Deliver {output_target} & log takeaway",
                detail="Save a brief 1–2 line summary in Memory Vault or Pipeline Deck noting what anomalies or controls you verified, then complete this orb.",
            ),
        ],
        "app_dev": [
            QuestStepSchema(
                title=f"Sketch the single-screen flow for '{_trim_words(clean_title, 42)}'",
                detail=f"In {scope_target}, outline the exact inputs, core interactive output, and empty/error states before writing code.",
            ),
            QuestStepSchema(
                title=f"Build the core vertical slice ({focus_angle or 'interactive UI + clean state'})",
                detail=f"Implement {output_target} with clean responsive spacing, accessible labels, and zero hardcoded secrets.",
                tip="Start with a pure helper function for calculations or data shaping before wiring UI state.",
            ),
            QuestStepSchema(
                title="Smoke-test on narrow & desktop widths",
                detail="Run a production build (`npm run build` or `pytest`), click through happy paths + edge cases, and confirm zero console errors.",
            ),
            QuestStepSchema(
                title="Log demo proof & claim XP",
                detail="Drop a link or short progress note into Idea Forge or Memory Vault so this win compounds into your portfolio.",
            ),
        ],
        "ai_auto": [
            QuestStepSchema(
                title=f"Define clean non-PHI inputs for '{_trim_words(clean_title, 40)}'",
                detail=f"In {scope_target}, structure the exact context fields (counts, tags, or snippets) your prompt or workflow will consume.",
            ),
            QuestStepSchema(
                title=f"Draft a strict structured output ({focus_angle or 'JSON or crisp Markdown brief'})",
                detail="Specify exact output keys or bullet limits so responses stay predictable, scannable, and easy to render downstream.",
                tip="Use the Brainstorm Hyperwidget below to test-drive your prompt directly in Gemini in one click.",
            ),
            QuestStepSchema(
                title="Add a deterministic fallback path",
                detail="Ensure the workflow still returns a useful default or clean error banner when API keys are unset or quotas pause.",
            ),
            QuestStepSchema(
                title=f"Save {output_target} to Memory Vault",
                detail="Pin your working prompt template or automation link in Memory Vault and mark this orb complete.",
            ),
        ],
        "portfolio": [
            QuestStepSchema(
                title=f"Pull 2–3 concrete facts for '{_trim_words(clean_title, 42)}'",
                detail=f"Review {scope_target} and write down verifiable numbers: rows validated, test suites passing, endpoints built, or manual steps eliminated.",
            ),
            QuestStepSchema(
                title=f"Draft {output_target} ({focus_angle or 'clarity + trade-offs'})",
                detail="Lead with what the system does, why you chose each storage/framework piece, and how it handles bad inputs cleanly.",
                tip="Aim for 30-second scannability—short headings, crisp diagrams, and bold metrics beat walls of prose.",
            ),
            QuestStepSchema(
                title="Do a quick hiring-manager skim check",
                detail="Read your draft as if you only had 30 seconds on a phone screen: cut fluff and verify zero internal/PHI data appears.",
            ),
            QuestStepSchema(
                title="Publish or pin your finished artifact",
                detail="Commit the update or save your final wording to Memory Vault, then complete this orb to log it on your Timeline.",
            ),
        ],
        "wildcard": [
            QuestStepSchema(
                title=f"Start a focused {effort_mins}-minute sprint on '{_trim_words(clean_title, 36)}'",
                detail=f"Keep scope light and playful inside {scope_target}—focus on learning fast rather than perfecting everything.",
            ),
            QuestStepSchema(
                title=f"Explore hands-on ({focus_angle or 'prototype, sketch, or brainstorm'})",
                detail=f"Work toward {output_target}, using the Brainstorm Hyperwidget if you want a quick sounding board in Gemini or NotebookLM.",
            ),
            QuestStepSchema(
                title="Capture 1 surprising insight",
                detail="Jot down what clicked (or what didn't!) as a sub-note into your Memory Vault so future quests build on it.",
            ),
            QuestStepSchema(
                title="Decide next step & complete orb",
                detail="Promote promising discoveries to Idea Forge, or celebrate the experiment and bank your XP.",
            ),
        ],
    }

    tagline_map = {
        "data_etl": f"{effort_mins}m Data & ETL reliability sprint",
        "app_dev": f"{effort_mins}m interactive app & widget vertical slice",
        "ai_auto": f"{effort_mins}m structured AI workflow build",
        "portfolio": f"{effort_mins}m high-signal portfolio upgrade",
        "wildcard": f"{effort_mins}m curiosity-driven exploration sprint",
    }

    guide = QuestGuideSchema(
        tagline=tagline_map[safe_track],
        narrative=" ".join(narrative_parts),
        diagram_kind=diagram_kind,
        diagram_caption=_diagram_caption_for(diagram_kind, clean_title),
        steps=step_templates[safe_track],
        definition_of_done=(
            f"Delivered {output_target} for '{clean_title}'"
            + (f" in {target_project}" if target_project else "")
            + " and verified it cleanly."
        ),
    )
    return guide.model_dump_json()


def clarify_orb_idea(
    idea: str,
    explicit_track: str | None,
    from_memories: bool,
    memories: list[Memory],
) -> OrbClarifyResponse:
    """Ask 2-3 quick clarifying questions when a new/spawned quest idea needs direction."""
    cleaned_idea = _clean_text(idea)

    # When spawning from memories with no typed idea, pull top memory proposal as starting seed
    if from_memories and not cleaned_idea:
        _, _, proposals = synthesize_memories(memories)
        seed = proposals[0]
        cleaned_idea = seed.title
        suggested_track: TrackType = (
            explicit_track  # type: ignore[assignment]
            if explicit_track in VALID_TRACKS
            else seed.track
        )
    else:
        suggested_track = (
            explicit_track  # type: ignore[assignment]
            if explicit_track in VALID_TRACKS
            else classify_track_deterministic(cleaned_idea or "new skill growth quest")
        )

    draft_title = _trim_words(cleaned_idea or "Next micro-quest", 62)

    if is_ai_enabled():
        mem_hint = "\n".join(f"- {m.content[:140]}" for m in memories[:3]) if memories else "(none)"
        prompt = (
            "You are DriftOS, a friendly skill-growth assistant preparing to generate a floating quest orb "
            "with step-by-step instructions. Ask 3 crisp clarifying questions so the generated orb and guide "
            "fit what the user actually wants. Return strict JSON:\n"
            '{"draft_title": "clean action title <= 60 chars", '
            '"suggested_track": "data_etl|app_dev|ai_auto|portfolio|wildcard", '
            '"assistant_note": "1 friendly sentence explaining how these quick choices tailor the guide", '
            '"questions": ['
            '{"id": "project", "prompt": "short question", "options": ["opt1", "opt2", "opt3"]}, '
            '{"id": "deliverable", "prompt": "short question", "options": ["opt1", "opt2", "opt3"]}, '
            '{"id": "depth", "prompt": "short question", "options": ["15m quick win", "30m focused build", "60m deep dive"]}'
            "]}\n\n"
            f"User seed idea: {cleaned_idea or '(suggest from recent memories)'}\n"
            f"Preferred track: {explicit_track or 'auto'}\n"
            f"Recent memories:\n{mem_hint}"
        )
        parsed = _call_gemini_json(prompt)
        if isinstance(parsed, dict) and isinstance(parsed.get("questions"), list) and parsed["questions"]:
            questions: list[ClarifyingQuestion] = []
            for idx, q in enumerate(parsed["questions"][:3]):
                if isinstance(q, dict) and q.get("prompt"):
                    opts = [str(o).strip() for o in (q.get("options") or []) if str(o).strip()][:4]
                    if len(opts) >= 2:
                        questions.append(
                            ClarifyingQuestion(
                                id=str(q.get("id") or f"q{idx + 1}")[:24],
                                prompt=str(q["prompt"]).strip()[:140],
                                options=opts,
                                allow_custom=True,
                            )
                        )
            if questions:
                raw_trk = str(parsed.get("suggested_track") or suggested_track)
                final_trk: TrackType = raw_trk if raw_trk in VALID_TRACKS else suggested_track  # type: ignore[assignment]
                return OrbClarifyResponse(
                    needs_guidance=True,
                    draft_title=str(parsed.get("draft_title") or draft_title).strip()[:70],
                    suggested_track=final_trk,
                    assistant_note=str(
                        parsed.get("assistant_note")
                        or "Pick a quick direction below (or skip) so I can tailor your step-by-step quest guide."
                    ).strip()[:200],
                    engine="gemini",
                    questions=questions,
                )

    # Smart track-tailored deterministic clarifying questions
    track_questions: dict[TrackType, list[ClarifyingQuestion]] = {
        "data_etl": [
            ClarifyingQuestion(
                id="project",
                prompt="Which project or dataset should this connect to?",
                options=["DentalDB (MySQL/Mongo)", "DriftOS Weekly ETL", "New dbt / SQL sandbox"],
            ),
            ClarifyingQuestion(
                id="deliverable",
                prompt="What concrete output should this quest leave behind?",
                options=[
                    "Validation + quarantine check",
                    "Idempotent loader + pytest",
                    "SQL staging model & diagram",
                ],
            ),
            ClarifyingQuestion(
                id="depth",
                prompt="How much energy do you want to spend on this orb?",
                options=["15m quick win (+85 XP)", "30m focused build (+120 XP)", "60m deep dive (+150 XP)"],
            ),
        ],
        "app_dev": [
            ClarifyingQuestion(
                id="project",
                prompt="Where should you build this slice?",
                options=["Standalone micro-widget", "DriftOS feature upgrade", "FastAPI CSR / portfolio app"],
            ),
            ClarifyingQuestion(
                id="deliverable",
                prompt="What proves this orb is finished?",
                options=[
                    "Clickable 1-screen UI prototype",
                    "Working API route + unit test",
                    "Clean UI polish & mobile check",
                ],
            ),
            ClarifyingQuestion(
                id="depth",
                prompt="How deep do you want to go this session?",
                options=["15m quick win (+85 XP)", "30m focused build (+115 XP)", "60m deep dive (+150 XP)"],
            ),
        ],
        "ai_auto": [
            ClarifyingQuestion(
                id="project",
                prompt="What triggers or feeds this AI workflow?",
                options=["ETL anomaly / log output", "Memory Vault notes", "Manual prompt / micro-tool"],
            ),
            ClarifyingQuestion(
                id="deliverable",
                prompt="What output format will be most useful?",
                options=[
                    "Structured JSON schema + fallback",
                    "3-bullet Markdown summary",
                    "Reusable Gemini Gem / NotebookLM pack",
                ],
            ),
            ClarifyingQuestion(
                id="depth",
                prompt="Pick your session pace:",
                options=["15m quick win (+85 XP)", "30m focused build (+115 XP)", "60m deep dive (+150 XP)"],
            ),
        ],
        "portfolio": [
            ClarifyingQuestion(
                id="project",
                prompt="Which portfolio piece are you upgrading?",
                options=["DentalDB README", "DriftOS / Weekly ETL repo", "Resume & internal mobility pitch"],
            ),
            ClarifyingQuestion(
                id="deliverable",
                prompt="What high-signal upgrade do you want to ship?",
                options=[
                    "Mermaid architecture diagram",
                    "Trade-offs & failure-handling section",
                    "3 metric-backed resume bullets",
                ],
            ),
            ClarifyingQuestion(
                id="depth",
                prompt="Pick your session pace:",
                options=["15m quick win (+80 XP)", "30m focused build (+110 XP)", "60m deep dive (+145 XP)"],
            ),
        ],
        "wildcard": [
            ClarifyingQuestion(
                id="project",
                prompt="What angle excites you most about this spark?",
                options=["Data / analytics experiment", "Mini web widget / micro-SaaS", "AI automation shortcut"],
            ),
            ClarifyingQuestion(
                id="deliverable",
                prompt="What's a satisfying finish line for today?",
                options=[
                    "Quick research note in Memory Vault",
                    "Tiny working sketch / prototype",
                    "Concrete 3-step roadmap in Idea Forge",
                ],
            ),
            ClarifyingQuestion(
                id="depth",
                prompt="Pick your session pace:",
                options=["15m quick win (+75 XP)", "30m focused build (+110 XP)", "60m deep dive (+140 XP)"],
            ),
        ],
    }

    note = (
        f"Before I spawn \"{draft_title}\", answer 1–3 quick questions (or hit Skip) "
        "so your step-by-step quest guide is tailored to your exact goal."
    )
    return OrbClarifyResponse(
        needs_guidance=True,
        draft_title=draft_title,
        suggested_track=suggested_track,
        assistant_note=note,
        engine="deterministic",
        questions=track_questions[suggested_track],
    )


def build_guided_orb_spec(
    idea: str,
    explicit_track: str | None,
    from_memories: bool,
    memories: list[Memory],
    answers: dict[str, str],
    effort_override: int | None = None,
    xp_override: int | None = None,
) -> tuple[str, str, TrackType, int, int, str, str]:
    """Build (title, description, track, effort_mins, xp_reward, source, guide_json) from guided inputs."""
    cleaned_idea = _clean_text(idea)
    source = "ai_generated" if from_memories else "manual"

    if from_memories and not cleaned_idea:
        _, _, proposals = synthesize_memories(memories)
        seed = proposals[0]
        cleaned_idea = seed.title
        base_desc = seed.description
        track: TrackType = (
            explicit_track  # type: ignore[assignment]
            if explicit_track in VALID_TRACKS
            else seed.track
        )
    else:
        base_desc = ""
        track = (
            explicit_track  # type: ignore[assignment]
            if explicit_track in VALID_TRACKS
            else classify_track_deterministic(
                f"{cleaned_idea} {' '.join(answers.values())}"
            )
        )

    # Parse effort & XP from depth answer when user didn't pass explicit overrides
    depth_ans = answers.get("depth", "")
    inferred_effort = 15
    inferred_xp = 85
    if "60m" in depth_ans or "deep" in depth_ans.lower():
        inferred_effort, inferred_xp = 60, 150
    elif "30m" in depth_ans or "focused" in depth_ans.lower():
        inferred_effort, inferred_xp = 30, 115
    elif "5m" in depth_ans:
        inferred_effort, inferred_xp = 5, 50

    effort_mins = effort_override if effort_override is not None else inferred_effort
    xp_reward = xp_override if xp_override is not None else inferred_xp

    project_ans = _clean_text(answers.get("project", ""))
    deliverable_ans = _clean_text(answers.get("deliverable", ""))

    # Craft crisp title + card summary description weaving in answers
    title = _trim_words(cleaned_idea or deliverable_ans or "Focused skill-growth quest", 64)
    desc_parts = []
    if base_desc:
        desc_parts.append(base_desc)
    elif cleaned_idea and len(cleaned_idea) > 64:
        desc_parts.append(cleaned_idea)
    if deliverable_ans:
        desc_parts.append(f"Goal: {deliverable_ans}.")
    if project_ans:
        desc_parts.append(f"Context: {project_ans}.")
    if not desc_parts:
        desc_parts.append(
            f"Focused {effort_mins}-minute quest with step-by-step instructions and visual guide."
        )
    description = " ".join(desc_parts)[:520]

    guide_json = generate_quest_guide_json(
        title=title,
        description=description,
        track=track,
        effort_mins=effort_mins,
        source=source,
        answers=answers,
    )
    return title, description, track, effort_mins, xp_reward, source, guide_json

