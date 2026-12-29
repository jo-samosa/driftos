#!/usr/bin/env python3
"""Sync DriftOS's live Completed Timeline into PROGRESS_LOG.md for GitHub.

Fetches `GET {DRIFTOS_API_URL}/api/timeline/markdown` (falling back to composing
Markdown from `/api/timeline` and `/api/profile`) and writes `PROGRESS_LOG.md`
in the repository root. Uses Python stdlib only so GitHub Actions needs zero
pip installs.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT_PATH = ROOT_DIR / "PROGRESS_LOG.md"
DEFAULT_API_URL = "https://driftos-orbit.cloud.run"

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


def _http_get_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(
        url,
        method="GET",
        headers={"User-Agent": "DriftOS-GitHub-ProgressSync/1.0"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8")


def _http_get_json(url: str, timeout: int = 20) -> dict[str, Any]:
    return json.loads(_http_get_text(url, timeout=timeout))


def format_markdown_from_payloads(
    timeline: dict[str, Any],
    profile: dict[str, Any],
    api_url: str,
    generated_at: datetime | None = None,
) -> str:
    """Render PROGRESS_LOG.md cleanly from raw JSON payloads."""
    ts = (generated_at or datetime.now(timezone.utc)).strftime("%Y-%m-%d %H:%M UTC")
    track_xp: dict[str, int] = profile.get("track_xp") or {}

    lines: list[str] = [
        "# DriftOS — Completed Progress Log",
        "",
        f"> Auto-synced from DriftOS Observatory (`{api_url}`) · Last updated: `{ts}`",
        "",
        "## Overview",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| Current Level | **Level {profile.get('level', 1)}** |",
        f"| Total XP | **{profile.get('total_xp', 0)} XP** |",
        f"| Momentum Meter | **{profile.get('momentum', 0)}%** |",
        f"| Completed Milestones Logged | **{timeline.get('total_completed', 0)}** |",
        f"| Quest Orbs Cleared | {timeline.get('orbs_completed', 0)} |",
        f"| Weekly ETL Runs Reviewed | {timeline.get('pipelines_reviewed', 0)} |",
        f"| Shipped Builds & Milestones | {timeline.get('ideas_shipped', 0)} |",
        "",
        "## Skill Track XP Breakdown",
        "",
        "| Skill Track | Logged XP |",
        "| --- | ---: |",
    ]
    for track_id, label in TRACK_LABELS.items():
        lines.append(f"| {label} | {track_xp.get(track_id, 0)} XP |")

    lines.extend(["", "## Completed Timeline (Newest First)", ""])

    events: list[dict[str, Any]] = timeline.get("events") or []
    if not events:
        lines.append("_No completed milestones recorded yet._")
        lines.append("")
        return "\n".join(lines)

    current_day = None
    for ev in events:
        raw_ts = str(ev.get("completed_at") or "")
        day_label = raw_ts[:10] if len(raw_ts) >= 10 else "Recent"
        if day_label != current_day:
            current_day = day_label
            lines.append(f"### {day_label}")
            lines.append("")

        kind_label = KIND_LABELS.get(str(ev.get("kind", "")), str(ev.get("kind", "")))
        track_label = TRACK_LABELS.get(str(ev.get("track", "")), str(ev.get("track", "")))
        meta_bits = [kind_label, track_label, f"+{ev.get('xp_earned', 0)} XP"]
        if ev.get("effort_mins"):
            meta_bits.append(f"{ev['effort_mins']}m")
        lines.append(f"- **{ev.get('title', 'Milestone')}** (`{' · '.join(meta_bits)}`)")
        if ev.get("subtitle"):
            lines.append(f"  - {ev['subtitle']}")
        if ev.get("linked_url"):
            lines.append(f"  - Proof: {ev['linked_url']}")
    lines.append("")
    return "\n".join(lines)


def fetch_progress_markdown(api_url: str, timeout: int = 20) -> str:
    """Fetch Markdown progress log from DriftOS (prefers /api/timeline/markdown)."""
    base = api_url.rstrip("/")
    try:
        md = _http_get_text(f"{base}/api/timeline/markdown", timeout=timeout)
        if md.strip().startswith("# DriftOS"):
            return md.rstrip() + "\n"
    except urllib.error.URLError:
        pass

    timeline = _http_get_json(f"{base}/api/timeline", timeout=timeout)
    profile = _http_get_json(f"{base}/api/profile", timeout=timeout)
    return format_markdown_from_payloads(timeline, profile, api_url=base)


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync DriftOS Completed Timeline to PROGRESS_LOG.md")
    parser.add_argument(
        "--api-url",
        default=os.getenv("DRIFTOS_API_URL", "").strip() or DEFAULT_API_URL,
        help="Base URL of the deployed DriftOS service",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_PATH,
        help="Destination Markdown file path (default: PROGRESS_LOG.md)",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero if DriftOS API is unreachable",
    )
    args = parser.parse_args()

    try:
        markdown = fetch_progress_markdown(args.api_url)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        print(f"[WARN] Could not sync DriftOS progress log from {args.api_url}: {exc}", file=sys.stderr)
        return 1 if args.strict else 0

    args.output.write_text(markdown, encoding="utf-8")
    print(f"[SYNC] Updated {args.output} from {args.api_url} ({len(markdown.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
