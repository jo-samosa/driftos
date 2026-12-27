# DriftOS — Gamified Skill-Growth & Automation Hub

**DriftOS** turns IT Analytics, Data Engineering, Web App/Widget Dev, and AI Workflow refinement into an interactive, anti-burnout personal observatory.

Instead of punitive streak counters or static spreadsheets, DriftOS combines floating draggable reminder orbs, a persistent personal Memory Vault, a 1-click Gemini + Google NotebookLM Brainstorm Hyperwidget, and a live webhook receiver connected to a scheduled weekly ETL script.

## Architecture

```mermaid
flowchart LR
    Cron["GitHub Actions Cron\n(weekly_etl.yml)"] --> ETL["automation/weekly_etl.py\n(50 synthetic non-PHI claims)"]
    ETL -->|"latest_run.md + CSV"| Artifacts["Review Artifacts"]
    ETL -->|"POST /api/pipelines/ingest\nX-API-Key + Idempotency-Key"| API["FastAPI Backend\n(SQLModel)"]
    API --> DB[("SQLite (local)\nNeon PostgreSQL (prod)")]
    API -.->|"Optional GEMINI_API_KEY\n(deterministic fallback)"| GeminiAPI["Gemini API\n(google-genai)"]
    UI["React + Vite + Tailwind\n+ Framer Motion SPA"] <-->|"REST JSON"| API
    UI -->|"Clipboard Context Pack"| Hyper["Brainstorm Hyperwidget\n-> Gemini / NotebookLM"]
```

## Four Interactive Layers + Global Hyperwidget

1. **Drift Canvas (Home):** Scrollable bioluminescent field of gently floating quest orbs with custom celestial orb avatars color-coded by skill track (`Data & ETL`, `App & Widget Dev`, `AI Automation`, `Portfolio Polish`, `Wildcard`). Click any orb to open the Inspector Drawer to Complete (`+XP`), Snooze, Delete, Brainstorm in the Hyperwidget, or log a Sub-Note straight into the Memory Vault.
2. **Memory Vault:** Zero-friction persistent thought log with instant search, auto-tagging, pinning, Markdown export for NotebookLM, quest synthesis (Gemini API or built-in pattern engine), and 1-click **Turn into Floating Orb**.
3. **Pipeline Deck:** Monitors weekly/monthly scheduled ETL runs (`rows_extracted`, `rows_loaded`, `rows_quarantined`, exact anomalies). Every ingested webhook run automatically spawns a glowing `Review ETL Run (+150 XP)` orb on the Drift Canvas.
4. **Idea Forge & Skill Tree:** Tracks production engineering milestones across 4 core practice tracks alongside a 3-column Micro-SaaS & Widget Forge (`Spark -> Prototyping -> Shipped`).
5. **Global Brainstorm Hyperwidget:** Collapsible bottom-right dock on every layer that packs your Active Orb, Last 5 Memories, and Latest ETL Log to clipboard and opens Gemini or NotebookLM with 1 click (with customizable URLs persisted to your profile).

## Engineering Trade-Offs & Reliability Decisions

- **SQLite Default -> Neon PostgreSQL via `DATABASE_URL`:** Zero-config local startup (`driftos.db`) with SQLModel URL normalization (`postgres://` -> `postgresql+psycopg://`) so deploying to Cloud Run + Neon requires only setting an environment variable.
- **Idempotency & Failure Handling:**
  - `POST /api/pipelines/ingest` requires `X-API-Key` and deduplicates deliveries by `run_key` / `Idempotency-Key` so retrying a weekly job never creates duplicate runs or duplicate Review Orbs.
  - `POST /api/orbs/{id}/complete` and `POST /api/pipelines/{id}/review` are idempotent and never double-award XP.
  - `automation/weekly_etl.py` quarantines malformed synthetic rows (duplicate `claim_id`, missing CDT code, negative billed amount) instead of silently failing or corrupting loaded records.
- **Zero-Key Graceful AI Fallback:** `backend/services/ai_assistant.py` uses `google-genai` when `GEMINI_API_KEY` is provided and seamlessly falls back to deterministic keyword tagging, track classification, and quest synthesis when absent.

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

### Test the Live ETL Webhook End-to-End

With the server running on port 8080, run the weekly synthetic ETL script:

```bash
DRIFTOS_API_URL=http://localhost:8080 .venv/bin/python automation/weekly_etl.py --force-unique
```

This generates 50 non-PHI synthetic claim records, quarantines 3 bad rows, updates `automation/latest_run.md` and `automation/data_quality_log.csv`, ingests the run into Pipeline Deck, and spawns a glowing `+150 XP` Review Orb on the Drift Canvas.
