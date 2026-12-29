# DriftOS — Gamified Skill-Growth & Automation Hub

**Live Observatory:** [https://driftos-orbit.cloud.run](https://driftos-orbit.cloud.run) · **Auto-Synced Progress Log:** [`PROGRESS_LOG.md`](./PROGRESS_LOG.md)

**DriftOS** turns IT Analytics, Data Engineering, Web App/Widget Dev, and AI Workflow refinement into an interactive, anti-burnout personal observatory.

Instead of punitive streak counters or static spreadsheets, DriftOS combines floating reminder orbs with step-by-step interactive quest guides, a persistent personal Memory Vault, a live Completed Timeline synced to GitHub, a 1-click Gemini + Google NotebookLM Brainstorm Hyperwidget, and a live webhook receiver connected to a scheduled weekly ETL script.

## Architecture

```mermaid
flowchart LR
    Cron["GitHub Actions Cron\n(weekly_etl.yml & sync_progress_log.yml)"] --> ETL["automation/weekly_etl.py\n(50 synthetic non-PHI claims)"]
    ETL -->|"latest_run.md + CSV"| Artifacts["GitHub Review Artifacts"]
    ETL -->|"POST /api/pipelines/ingest\nX-API-Key + Idempotency-Key"| API["FastAPI Backend\n(Cloud Run + SQLModel)"]
    Cron -->|"GET /api/timeline/markdown"| API
    Cron -->|"Daily auto-commit"| Log["PROGRESS_LOG.md"]
    API <-->|"Write-through sync\n& cold-start hydrate"| Firestore[("Cloud Firestore Enterprise\n(driftos-db)")]
    API --> LocalDB[("SQLite (local dev)\n/tmp cache (Cloud Run)")]
    API -.->|"Optional GEMINI_API_KEY\n(deterministic fallback)"| GeminiAPI["Gemini API\n(google-genai)"]
    UI["React + Vite + Tailwind\n+ Framer Motion SPA"] <-->|"REST JSON + Firebase Auth ID Token"| API
    UI -->|"Clipboard Context Pack"| Hyper["Brainstorm Hyperwidget\n-> Gemini / NotebookLM"]
```

## Five Interactive Layers + Global Hyperwidget

1. **Drift Canvas (Home):** Scrollable bioluminescent field of gently hovering quest orbs with custom transparent celestial orb avatars color-coded by skill track (`Data & ETL`, `App & Widget Dev`, `AI Automation`, `Portfolio Polish`, `Wildcard`). Click any orb to open the Inspector Drawer to Complete (`+XP`), Read its full Step-by-Step Quest Guide (narrative overview, simple SVG diagram, interactive checklist, Definition of Done), Snooze, Delete (with confirmation), Brainstorm in the Hyperwidget, or log a Sub-Note. Creating or spawning a new orb runs a guided 2–3 question clarification flow before persisting the orb and its full guide.
2. **Memory Vault:** Zero-friction persistent thought log with instant search, auto-tagging, pinning, Markdown export for NotebookLM, quest synthesis (Gemini API or built-in pattern engine), and 1-click **Turn into Floating Orb**.
3. **Pipeline Deck:** Monitors weekly/monthly scheduled ETL runs (`rows_extracted`, `rows_loaded`, `rows_quarantined`, exact anomalies). Every ingested webhook run automatically spawns a glowing `Review ETL Run (+150 XP)` orb on the Drift Canvas.
4. **Idea Forge & Skill Tree:** Tracks production engineering milestones across 4 core practice tracks alongside a 3-column Micro-SaaS & Widget Forge (`Spark -> Prototyping -> Shipped`).
5. **Completed Timeline & Progress Log:** Live Cumulative XP Trajectory visual and glowing vertical constellation timeline of every completed orb, reviewed ETL run, and shipped build—with 1-click **Copy Markdown** / **Download `.md`** buttons and daily automatic sync to [`PROGRESS_LOG.md`](./PROGRESS_LOG.md) in GitHub.
6. **Global Brainstorm Hyperwidget:** Collapsible bottom-right dock on every layer that packs your Active Orb, Last 5 Memories, and Latest ETL Log to clipboard and opens Gemini or NotebookLM with 1 click (with customizable URLs persisted to your profile).

## Engineering Trade-Offs & Reliability Decisions

- **Durable Cloud Persistence + Zero-Config Local Dev:** Runs out of the box locally on SQLite (`driftos.db`) with zero API keys or cloud creds, supports external PostgreSQL via `DATABASE_URL`, and automatically enables write-through persistence + cold-start hydration to a named **Cloud Firestore Enterprise** database (`driftos-db`) on Cloud Run so progress never resets across container sleep or redeploys.
- **Public Portfolio Read + Google Sign-In Write Guard:** Visitors can explore the live Observatory and Completed Timeline without a login wall, while mutations on Cloud Run verify a **Firebase Auth (Google Sign-In)** ID token via the Firebase Admin SDK (`DRIFTOS_REQUIRE_AUTH=1`, scoped to `DRIFTOS_OWNER_EMAIL`), prompting sign-in smoothly on first save.
- **Idempotency & Failure Handling:**
  - `POST /api/pipelines/ingest` requires `X-API-Key` and deduplicates deliveries by `run_key` / `Idempotency-Key` so retrying a weekly job never creates duplicate runs or duplicate Review Orbs.
  - `POST /api/orbs/{id}/complete` and `POST /api/pipelines/{id}/review` are idempotent and never double-award XP.
  - `automation/weekly_etl.py` quarantines malformed synthetic rows (duplicate `claim_id`, missing CDT code, negative billed amount) instead of silently failing or corrupting loaded records.
- **Zero-Key Graceful AI Fallback:** `backend/services/ai_assistant.py` uses `google-genai` when `GEMINI_API_KEY` is provided and seamlessly falls back to deterministic keyword tagging, clarifying questions, quest guide synthesis, and track classification when absent.

## Quick Start (One-Command Local Setup)

```bash
# 1. Backend setup, seed starter quests, and run pytest
uv venv .venv && uv pip install --python .venv/bin/python -r backend/requirements.txt
.venv/bin/python -m backend.seed
.venv/bin/pytest -v

# 2. Build frontend (served automatically by FastAPI on port 8080)
cd frontend && npm install && npm run build && cd ..

# 3. Start DriftOS (API + UI on http://localhost:8080)
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8080
```

### Automated GitHub Workflows

- **Weekly Synthetic Claims ETL (`.github/workflows/weekly_etl.yml`):** Runs Mondays at `09:00 UTC` (or manually via `workflow_dispatch`), validates 50 strictly non-PHI synthetic claims, updates `automation/latest_run.md` and `automation/data_quality_log.csv`, POSTs run metrics to DriftOS, and refreshes `PROGRESS_LOG.md`.
- **Daily Progress Log Sync (`.github/workflows/sync_progress_log.yml`):** Runs daily at `04:00 UTC` (or manually via `workflow_dispatch`) to sync the live DriftOS Completed Timeline into [`PROGRESS_LOG.md`](./PROGRESS_LOG.md).

### Test the Live ETL Webhook & Progress Sync Locally

```bash
DRIFTOS_API_URL=http://localhost:8080 .venv/bin/python automation/weekly_etl.py --force-unique
DRIFTOS_API_URL=http://localhost:8080 .venv/bin/python automation/sync_progress_log.py
```
