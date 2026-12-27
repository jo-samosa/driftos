# AGENTS.md — DriftOS Build Rules
1. Execute ONE phase at a time from BLUEPRINT.md. Verify each phase thoroughly before moving to the next phase.
2. Keep the backend runnable out of the box with zero API keys required (default to SQLite `driftos.db`, mock/fallback gracefully if `GEMINI_API_KEY` is absent).
3. Never hardcode secrets, API keys, or personal data; load all config from `.env` and maintain a `.env.example`.
4. After backend changes, run `pytest` (add at least 1 test per router, including idempotency/webhook tests for `/api/pipelines/ingest`).
5. After frontend changes, run `npm run build` to verify zero TypeScript or Vite bundling errors.
6. Keep UI responsive, high-contrast dark mode, and uncluttered. Prefer clean CSS/Framer Motion animations over heavy external libraries.
