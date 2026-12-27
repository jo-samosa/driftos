import type { Orb, TrackType } from "../types/driftos";

export type DiagramKind =
  | "etl_review"
  | "architecture_diagram"
  | "idempotent_upsert"
  | "benefit_widget"
  | "gemini_triage"
  | "resume_metrics"
  | "dbt_lineage"
  | "generic_build";

export interface QuestStep {
  title: string;
  detail: string;
  tip?: string;
}

export interface QuestGuide {
  tagline: string;
  narrative: string;
  diagramKind: DiagramKind;
  diagramCaption: string;
  steps: QuestStep[];
  definitionOfDone: string;
}

interface MatchedGuideRule {
  match: (orb: Orb) => boolean;
  guide: QuestGuide;
}

const SPECIFIC_GUIDES: MatchedGuideRule[] = [
  {
    match: (o) =>
      o.source === "etl_webhook" ||
      /review etl run|weekly-synthetic-claims/i.test(o.title),
    guide: {
      tagline: "Human-in-the-loop observability for scheduled data pipelines",
      narrative:
        "Most portfolio data projects only run once on a clean sample CSV. Real data engineering lives in what happens week after week when duplicate IDs, null procedure codes, or negative amounts sneak in. Reviewing each weekly run proves your pipeline catches bad records cleanly without corrupting downstream tables.",
      diagramKind: "etl_review",
      diagramCaption:
        "Every scheduled batch separates valid records from quarantined anomalies before load so nothing fails silently.",
      steps: [
        {
          title: "Open the Pipeline Deck tab",
          detail:
            "Navigate to Pipeline Deck in the top dock and locate the latest unreviewed run card marked WARNING or SUCCESS.",
        },
        {
          title: "Verify row balance (Extracted = Loaded + Quarantined)",
          detail:
            "Check that zero rows disappeared silently—e.g. 50 extracted = 47 cleanly loaded + 3 quarantined.",
          tip: "In IT audit and SOX reviews, row-count reconciliation is one of the first controls reviewers ask about.",
        },
        {
          title: "Inspect each quarantined anomaly",
          detail:
            "Expand the run details and confirm why each row was caught: duplicate claim_id skipped, missing CDT code, or negative billed amount.",
        },
        {
          title: "Log a 1–2 sentence reflection & claim +150 XP",
          detail:
            "Type what drifted or what rule held steady into the reflection box and click Mark Reviewed (+150 XP).",
        },
      ],
      definitionOfDone:
        "Run is marked Reviewed in Pipeline Deck with a short engineering note explaining the anomalies caught.",
    },
  },
  {
    match: (o) => /mermaid|architecture diagram|dentaldb/i.test(o.title),
    guide: {
      tagline: "Make hiring managers grasp your entire system in 15 seconds",
      narrative:
        "Hiring managers scan GitHub repositories for 30 to 60 seconds looking for engineering judgment. Putting a clean architecture diagram right at the top of your README instantly shows system boundaries, why structured claims belong in MySQL while flexible logs belong in MongoDB, and how Cloud Run serves the API.",
      diagramKind: "architecture_diagram",
      diagramCaption:
        "Show data flow from left to right with explicit system boundaries and dual-storage rationale.",
      steps: [
        {
          title: "List the 4 core boxes in your system",
          detail:
            "Write down your entry point (Client / ETL script), API layer (FastAPI on Cloud Run), relational store (MySQL), and document store (MongoDB).",
        },
        {
          title: "Write a fenced ```mermaid flowchart block",
          detail:
            "Use `flowchart LR` with clear edge labels like `REST JSON`, `ACID Claims CRUD`, and `Audit Event Logs`.",
          tip: "GitHub renders Mermaid code blocks natively inside README.md—zero image hosting required.",
        },
        {
          title: "Add 3 crisp trade-off bullets directly beneath it",
          detail:
            "Briefly explain why MySQL handles relational joins/constraints, why MongoDB handles flexible notes/logs, and how you enforce zero-PHI synthetic data.",
        },
        {
          title: "Preview on GitHub and confirm legibility",
          detail:
            "Push the README update and make sure labels don't wrap awkwardly on laptop or mobile width.",
        },
      ],
      definitionOfDone:
        "Your README opens with a rendered Mermaid architecture diagram followed by 3 concise trade-off bullets.",
    },
  },
  {
    match: (o) => /idempotent|upsert|duplicate/i.test(o.title),
    guide: {
      tagline: "Make running the same batch twice completely safe",
      narrative:
        "In production pipelines, cron jobs get retried, webhooks fire twice, and networks time out mid-request. An idempotent loader guarantees that processing the same batch twice produces the exact same database state—zero duplicate claim rows, zero double-counted metrics.",
      diagramKind: "idempotent_upsert",
      diagramCaption:
        "Running Batch A twice matches existing claim_id keys instead of inserting duplicate rows.",
      steps: [
        {
          title: "Pick a deterministic natural key",
          detail:
            "Enforce a UNIQUE constraint or index on `claim_id` (or `run_key` for job logs) at the database schema level—never rely on application memory alone.",
        },
        {
          title: "Switch blind INSERT to UPSERT or check-before-insert",
          detail:
            "Use `INSERT ... ON CONFLICT (claim_id) DO UPDATE` (PostgreSQL/SQLite) or `ON DUPLICATE KEY UPDATE` (MySQL) so reruns update cleanly.",
        },
        {
          title: "Quarantine intra-batch duplicates first",
          detail:
            "Track `seen_ids` inside the Python transform step so duplicate IDs within the same weekly file are flagged in the anomaly report instead of crashing the load.",
        },
        {
          title: "Write a 10-line double-run pytest check",
          detail:
            "Call your ingest function twice with identical input and assert `row_count_after_second_run == row_count_after_first_run`.",
        },
      ],
      definitionOfDone:
        "Double-executing your loader produces zero duplicate records and is locked in by an automated pytest test.",
    },
  },
  {
    match: (o) => /benefit|estimator|calculator|widget|cob/i.test(o.title),
    guide: {
      tagline: "Ship a single-purpose, zero-PHI interactive micro-widget",
      narrative:
        "Your dental claims domain knowledge is an unfair advantage. Instead of building a huge app from scratch, a focused 1-screen Benefit Cost Estimator lets users plug in synthetic plan inputs (deductible, coinsurance %, annual max, procedure fee) and immediately see the patient vs. plan breakdown—a clean weekend portfolio demo or niche micro-SaaS prototype.",
      diagramKind: "benefit_widget",
      diagramCaption:
        "Keep every calculation transparent, client-side, and strictly non-PHI using synthetic sample plan presets.",
      steps: [
        {
          title: "Sketch the 4 input controls on one screen",
          detail:
            "Include Procedure Cost ($), Remaining Deductible ($), Coinsurance Coverage (%), and Remaining Annual Max ($), plus 2 one-click synthetic presets (e.g. Preventive vs. Major Crown).",
        },
        {
          title: "Write the pure calculation function first",
          detail:
            "Apply deductible first, split remaining balance by coinsurance %, cap plan payout at annual max remaining, and return `{ planPays, patientPays, remainingMax }`.",
          tip: "Writing the math as a pure function makes unit testing edge cases ($0 deductible, capped annual max) effortless.",
        },
        {
          title: "Show a live step-by-step math breakdown",
          detail:
            "Below the big total, show 3 transparent lines ('1. Deductible applied → 2. Plan coinsurance → 3. Annual max cap') so users trust the result.",
        },
        {
          title: "Add a clear Non-PHI synthetic disclaimer & live link",
          detail:
            "Include a brief footer noting it is an educational estimator using sample numbers only, then log the demo link in Idea Forge.",
        },
      ],
      definitionOfDone:
        "A working 1-screen interactive estimator with at least 2 synthetic presets and a clear breakdown of patient vs. plan share.",
    },
  },
  {
    match: (o) => /gemini|triage|anomal/i.test(o.title),
    guide: {
      tagline: "Turn raw quarantined ETL errors into instant structured action items",
      narrative:
        "AI workflow engineering shines when LLMs sit inside deterministic pipelines rather than replacing them. Here, Python still handles 100% of strict validation and quarantine—then a structured Gemini prompt inspects the quarantined patterns and drafts a crisp 3-bullet SQL investigation brief.",
      diagramKind: "gemini_triage",
      diagramCaption:
        "Keep strict rule-based validation in Python, then use structured JSON AI output for human-readable triage notes.",
      steps: [
        {
          title: "Collect the compact anomaly summary payload",
          detail:
            "Pass only aggregated error strings and synthetic row counts (never raw PII/PHI) into the triage function.",
        },
        {
          title: "Define a strict JSON output schema",
          detail:
            "Ask Gemini (`gemini-2.5-flash`) for `{ likely_root_cause, suggested_sql_check, action_bullets: [3 items] }` with `response_mime_type='application/json'`.",
        },
        {
          title: "Keep a deterministic offline fallback",
          detail:
            "If `GEMINI_API_KEY` is absent or rate-limited, map common anomaly keywords (`duplicate`, `missing CDT`, `negative`) to built-in SQL check templates so the workflow never breaks.",
          tip: "Click Brainstorm below to pack this orb into your Hyperwidget and test your prompt live in Gemini first.",
        },
        {
          title: "Save the 3-bullet triage note into Memory Vault",
          detail:
            "Persist the output so you build a searchable playbook of recurring data-quality patterns over time.",
        },
      ],
      definitionOfDone:
        "Structured triage prompt works with a clean JSON shape and falls back safely without an API key.",
    },
  },
  {
    match: (o) => /resume|metric|csr assistant/i.test(o.title),
    guide: {
      tagline: "Translate hands-on builds into concrete, scannable impact bullets",
      narrative:
        "Technical recruiters skim right past generic tool lists like 'Used Python, SQL, FastAPI'. Pairing every tool with a verifiable engineering metric—batch sizes validated, anomaly categories caught, lookup steps automated, or tests passing—immediately frames your projects as production systems.",
      diagramKind: "resume_metrics",
      diagramCaption:
        "Every strong technical bullet pairs Action + Specific Stack + Concrete Measurable Proof.",
      steps: [
        {
          title: "Audit your 3 strongest technical builds",
          detail:
            "Pull concrete facts from DentalDB, your FastAPI/Cloud Run CSR Assistant, and DriftOS (e.g. '50-row weekly synthetic ETL', '6 automated pytest suites', '3 anomaly quarantine rules').",
        },
        {
          title: "Rewrite 3 bullets using the Action + Stack + Proof formula",
          detail:
            "Example: 'Built an automated weekly ETL pipeline in Python and GitHub Actions that validates, quarantines anomalies, and loads synthetic claims with idempotent key deduplication.'",
        },
        {
          title: "Lead with Projects above Work Experience for tech roles",
          detail:
            "Keep your resume to one clean single-column page and highlight healthcare/compliance domain controls alongside your engineering builds.",
        },
        {
          title: "Save your refined bullets into Memory Vault",
          detail:
            "Pin the final 3 bullets in Memory Vault so you can copy them into internal CVS/Aetna postings or LinkedIn in seconds.",
        },
      ],
      definitionOfDone:
        "Three metric-backed technical bullets saved and ready to drop onto a one-page single-column resume.",
    },
  },
  {
    match: (o) => /dbt|staging|mart_rework|stg_claims/i.test(o.title),
    guide: {
      tagline: "Bridge raw ingested tables into tested analytics-ready marts",
      narrative:
        "Analytics engineering turns messy raw operational tables into clean, tested layers everyone trusts. Even a tiny two-model dbt prototype (`stg_claims` → `mart_rework_rates`) shows hiring managers you understand modular SQL, schema contracts (`not_null`, `unique`, `accepted_values`), and lineage.",
      diagramKind: "dbt_lineage",
      diagramCaption:
        "Separate raw ingestion from standardized staging models and business-facing mart summaries with automated schema tests.",
      steps: [
        {
          title: "Sketch your raw → staging → mart table columns",
          detail:
            "In `stg_claims.sql`, standardize column names, trim strings, cast `billed_amount` to decimal, and filter out quarantined rows.",
        },
        {
          title: "Add 3 declarative schema tests in schema.yml",
          detail:
            "Attach `unique` + `not_null` to `claim_id` and `accepted_values` to `cdt_code` or `run_status`.",
          tip: "In interviews, mentioning automated dbt schema tests pairs naturally with IT SOX and data-audit controls.",
        },
        {
          title: "Aggregate one meaningful mart table",
          detail:
            "Create `mart_rework_rates.sql` grouping by `provider_region` or `cdt_code` to surface clean-load rate and quarantine rate by week.",
        },
        {
          title: "Capture your SQL blueprint in Idea Forge or Memory Vault",
          detail:
            "Log your model outline as a sub-note or promote the dbt milestone in Idea Forge to Prototyping.",
        },
      ],
      definitionOfDone:
        "Staging + mart SQL structure and 3 schema test rules mapped out clearly (and saved to your repo or Memory Vault).",
    },
  },
];

const TRACK_FALLBACK_GUIDES: Record<TrackType, (orb: Orb) => QuestGuide> = {
  data_etl: (orb) => ({
    tagline: "Reliable, testable data movement with zero silent failures",
    narrative:
      orb.description ||
      "Data engineering credibility comes from repeatability: clear schemas, automated validation, and clean recovery if a job runs twice. Treat this quest as a small, verifiable increment you can document and test in one focused session.",
    diagramKind: "etl_review",
    diagramCaption: "Extract cleanly → Validate & quarantine bad rows → Load idempotently → Log results.",
    steps: [
      {
        title: "Define your input & expected clean output",
        detail: "Write down 2–3 sample synthetic rows—including at least 1 intentionally malformed edge case.",
      },
      {
        title: "Implement the validation or transformation rule",
        detail: "Keep logic modular so bad rows are flagged cleanly rather than crashing the whole run.",
      },
      {
        title: "Verify idempotency with a repeat check",
        detail: "Run the step twice and confirm no duplicate records or drifted counts appear.",
      },
      {
        title: "Log your takeaway & complete the orb",
        detail: "Save a quick note to Memory Vault describing what worked, then mark the orb complete.",
      },
    ],
    definitionOfDone: "Rule is implemented on synthetic data, verified against edge cases, and logged.",
  }),
  app_dev: (orb) => ({
    tagline: "Ship one crisp, interactive vertical slice you can demo live",
    narrative:
      orb.description ||
      "The fastest way to grow as an app and widget builder is shipping tiny, complete slices—clear state, accessible controls, zero hardcoded secrets, and a working preview someone can click right away.",
    diagramKind: "generic_build",
    diagramCaption: "Scope a tiny vertical slice → Build working UI/API → Verify clean state → Log proof.",
    steps: [
      {
        title: "Scope down to a single-screen win",
        detail: "Pick the smallest interactive behavior that proves the idea works—skip premature settings or auth bloat.",
      },
      {
        title: "Build the core interaction & empty/error states",
        detail: "Wire inputs, feedback toasts, and responsive layout so it feels great on both phone and desktop.",
      },
      {
        title: "Run a quick build & smoke check",
        detail: "Confirm zero console errors, zero broken types, and clean environment-variable config.",
      },
      {
        title: "Share or save your demo link",
        detail: "Attach the repo or live link in Idea Forge and claim your App Dev XP.",
      },
    ],
    definitionOfDone: "Working interactive slice runs cleanly with zero errors and clear next steps noted.",
  }),
  ai_auto: (orb) => ({
    tagline: "Pair deterministic code guardrails with focused AI synthesis",
    narrative:
      orb.description ||
      "Reliable AI automations let code handle structure, schemas, and retries while the model handles summarization, classification, or drafting. Design this step with clear inputs, structured outputs, and a clean fallback.",
    diagramKind: "gemini_triage",
    diagramCaption: "Clean structured input → Focused AI prompt/schema → Fallback-safe actionable output.",
    steps: [
      {
        title: "Draft the exact input & desired JSON/Markdown output",
        detail: "Keep prompts tight and strictly non-PHI so every response stays predictable and scannable.",
      },
      {
        title: "Test with 2 realistic samples in Gemini",
        detail: "Use the Brainstorm button to open Gemini with this orb's context and refine the output format.",
      },
      {
        title: "Add a graceful fallback path",
        detail: "Ensure the workflow still completes cleanly if an API key is absent or a call times out.",
      },
      {
        title: "Record the refined prompt or script",
        detail: "Pin the final prompt pattern in your Memory Vault so you can reuse it across projects.",
      },
    ],
    definitionOfDone: "Workflow produces crisp, repeatable output and degrades gracefully without manual babysitting.",
  }),
  portfolio: (orb) => ({
    tagline: "Show engineering judgment clearly in under 60 seconds",
    narrative:
      orb.description ||
      "Strong portfolios prove how you think—not just which frameworks you installed. Focus on clarity: visual architecture, explicit trade-offs, concrete metrics, and frictionless one-command setup.",
    diagramKind: "resume_metrics",
    diagramCaption: "Raw project work → Clear visual & trade-off story → Scannable hiring-manager proof.",
    steps: [
      {
        title: "Identify the single strongest takeaway",
        detail: "Ask: what engineering decision in this project would stand out to an IT Analytics or App Dev hiring manager?",
      },
      {
        title: "Draft concise, metric-backed copy or visuals",
        detail: "Replace vague adjectives ('robust', 'scalable') with specifics (row counts, tests, architecture choices).",
      },
      {
        title: "Do a 15-second skim test",
        detail: "Check your README, resume bullet, or demo on mobile—can someone grasp the value immediately?",
      },
      {
        title: "Save proof & mark complete",
        detail: "Store the link or final wording in Idea Forge or Memory Vault and claim your Portfolio XP.",
      },
    ],
    definitionOfDone: "Artifact is concise, scannable, non-PHI, and linked or saved for future applications.",
  }),
  wildcard: (orb) => ({
    tagline: "Time-boxed curiosity sprint — learn fast with zero pressure",
    narrative:
      orb.description ||
      "Exploratory sparks keep career growth energizing instead of feeling like homework. Give this quest a focused, guilt-free sprint to test a hunch, sketch a concept, and decide if it deserves a deeper prototype.",
    diagramKind: "generic_build",
    diagramCaption: "Time-boxed exploration → Hands-on mini-experiment → Capture 1 insight → Decide next step.",
    steps: [
      {
        title: "Set a relaxed 15-minute focus timer",
        detail: "Keep the bar low—the goal is discovery and momentum, not perfection.",
      },
      {
        title: "Explore hands-on (sketch, query, or brainstorm)",
        detail: "Use the Brainstorm Hyperwidget to explore angles in Gemini or NotebookLM, or jot a quick prototype.",
      },
      {
        title: "Capture your key takeaway in Memory Vault",
        detail: "Write 2 lines on what surprised you or whether this idea belongs in Idea Forge.",
      },
      {
        title: "Complete the orb & bank your XP",
        detail: "Mark the orb complete to boost Momentum without breaking your flow.",
      },
    ],
    definitionOfDone: "Spent a focused exploration sprint and saved at least one concrete takeaway to Memory Vault.",
  }),
};

const VALID_DIAGRAM_KINDS = new Set<DiagramKind>([
  "etl_review",
  "architecture_diagram",
  "idempotent_upsert",
  "benefit_widget",
  "gemini_triage",
  "resume_metrics",
  "dbt_lineage",
  "generic_build",
]);

export function getQuestGuide(orb: Orb): QuestGuide {
  if (orb.guide_json) {
    try {
      const parsed = JSON.parse(orb.guide_json);
      if (parsed && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
        const rawKind = String(parsed.diagram_kind || "generic_build") as DiagramKind;
        const diagramKind: DiagramKind = VALID_DIAGRAM_KINDS.has(rawKind)
          ? rawKind
          : "generic_build";
        return {
          tagline: String(parsed.tagline || `${orb.effort_mins}m focused quest`),
          narrative: String(parsed.narrative || orb.description || orb.title),
          diagramKind,
          diagramCaption: String(parsed.diagram_caption || "Visual overview for this quest."),
          steps: parsed.steps.map((s: { title?: string; detail?: string; tip?: string }) => ({
            title: String(s.title || "Next step"),
            detail: String(s.detail || ""),
            tip: s.tip ? String(s.tip) : undefined,
          })),
          definitionOfDone: String(
            parsed.definition_of_done || "Verify your result cleanly and claim your XP.",
          ),
        };
      }
    } catch {
      // fall through to curated matcher below
    }
  }

  const matched = SPECIFIC_GUIDES.find((rule) => rule.match(orb));
  if (matched) {
    return matched.guide;
  }
  const builder = TRACK_FALLBACK_GUIDES[orb.track] || TRACK_FALLBACK_GUIDES.wildcard;
  return builder(orb);
}
