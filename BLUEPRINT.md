# DriftOS — Gamified Skill-Growth & Automation Hub Blueprint

## 1. Product Vision & Aesthetic
Build **DriftOS**, an interactive, multilayered web app that hobby-fies career and technical skill growth (IT Analytics, Data Engineering, Web App/Widget Dev, and AI Automations).
- **Visual Style:** "Ambient Arcade / Bioluminescent Observatory." Deep slate/obsidian dark mode (`#090B10`), subtle glassmorphism panels, soft glowing orbs with Framer Motion floating physics, clean monospace numbers for metrics/XP, and crisp sans-serif UI typography.
- **Anti-Burnout Gamification:** Use a forgiving **Momentum Meter (0–100%)** and **Track XP** rather than punishing daily streaks. Completing micro-actions feels tactile and rewarding without guilt.

## 2. Tech Stack
- **Frontend:** React (Vite) + TypeScript + Tailwind CSS + Framer Motion + Lucide React.
- **Backend:** Python 3.11+ with FastAPI + SQLModel (SQLAlchemy + Pydantic).
- **Database:** SQLite (`driftos.db`) for zero-config local development, configured via `DATABASE_URL` env var so it swaps cleanly to **Neon PostgreSQL** in production.
- **Optional AI Layer:** `google-genai` SDK (Gemini API via `GEMINI_API_KEY` env var). Must gracefully fall back to deterministic keyword tagging if no API key is set.
- **Automation Hook:** GitHub Actions scheduled cron workflow (`.github/workflows/weekly_etl.yml`) sending JSON payloads to the FastAPI backend.

## 3. Repository Structure
```text
driftos/
├── AGENTS.md                   # Coding rules & verification checklist
├── BLUEPRINT.md                # This specification
├── README.md                   # Architecture diagram, trade-offs, run setup
├── .env.example                # Environment variable template
├── .github/workflows/
│   └── weekly_etl.yml          # Scheduled GitHub Actions ETL cron workflow
├── backend/
│   ├── main.py                 # FastAPI app, CORS, router mounting, static SPA serving
│   ├── database.py             # SQLModel engine (SQLite default / Neon Postgres via env)
│   ├── models.py               # DB tables & Pydantic request/response schemas
│   ├── services/
│   │   ├── ai_assistant.py     # Optional Gemini API auto-tagger & thought-to-orb parser
│   │   └── xp_engine.py        # XP, level curve, and Momentum calculations
│   ├── routers/
│   │   ├── orbs.py             # CRUD + complete/snooze/shuffle floating reminders
│   │   ├── memories.py         # Persistent input vault + search + pin + synthesize
│   │   ├── pipelines.py        # Webhook ingest + ETL run review endpoints
│   │   └── ideas.py            # Skill tree / micro-SaaS sandbox endpoints
│   ├── tests/                  # Pytest suite covering all routers + webhook idempotency
│   ├── seed.py                 # Seeds starter orbs, memories, skill tree nodes, and sample ETL runs
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/client.ts       # Typed fetch wrapper for FastAPI
│   │   ├── components/
│   │   │   ├── NavDock.tsx     # Floating multilayer navigation bar
│   │   │   ├── DriftOrb.tsx    # Interactive floating Framer Motion orb/card
│   │   │   ├── QuickCapture.tsx# Persistent bottom input bar (saves to Memory Vault)
│   │   │   ├── Hyperwidget.tsx # Global floating Gemini + NotebookLM launcher & context packer
│   │   │   └── HudBar.tsx      # Level, Momentum Meter, and Track XP pills
│   │   ├── pages/
│   │   │   ├── DriftCanvas.tsx # Layer 1: Floating reminders playground
│   │   │   ├── MemoryVault.tsx # Layer 2: Persistent assistant memory & chat-like log
│   │   │   ├── PipelineDeck.tsx# Layer 3: Automated weekly/monthly ETL monitor
│   │   │   └── IdeaForge.tsx   # Layer 4: Skill tree & micro-SaaS/widget sandbox
│   │   └── App.tsx
│   └── package.json
└── automation/
    ├── weekly_etl.py           # Sample scheduled ETL script (extract -> validate -> POST)
    └── weekly_etl.yml          # Reference workflow YAML for GitHub Actions
```
