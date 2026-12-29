"""Idempotent seed script pre-loading DriftOS with realistic starter quests,
memories, skill tree milestones, micro-SaaS widget concepts, and sample ETL runs.

Strictly non-PHI synthetic data only.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from sqlmodel import Session, select

from backend.database import engine, init_db
from backend.models import IdeaNode, Memory, Orb, PipelineRun, UserProfile
from backend.services.xp_engine import calculate_level


def seed_database(target_engine=None) -> dict[str, int]:
    """Populate initial DriftOS records if the database is currently empty."""
    active_engine = target_engine or engine
    init_db(active_engine)

    now = datetime.now(timezone.utc)
    counts = {"orbs": 0, "memories": 0, "pipelines": 0, "ideas": 0}

    with Session(active_engine) as session:
        already_populated = any(
            session.exec(select(model)).first() is not None
            for model in (UserProfile, Orb, Memory, PipelineRun, IdeaNode)
        )
        if already_populated:
            return counts

        # 1. UserProfile with welcoming starting level and healthy momentum
        profile = session.get(UserProfile, 1)
        if profile is None:
            starting_xp = 360
            profile = UserProfile(
                id=1,
                total_xp=starting_xp,
                level=calculate_level(starting_xp),
                momentum=64,
                notebook_url="https://notebooklm.google.com/",
                gemini_url="https://gemini.google.com/app",
            )
            session.add(profile)

        # 2. Floating & Completed Starter Orbs (constellation-spaced coordinates)
        starter_orbs = [
            Orb(
                title="Review ETL Run: weekly-synthetic-claims-etl",
                description=(
                    "Status: WARNING | 47/50 loaded, 3 quarantined. Caught 1 duplicate claim ID, "
                    "1 missing CDT code, and 1 negative billed amount. Log reflection in Pipeline Deck."
                ),
                track="data_etl",
                effort_mins=15,
                xp_reward=150,
                status="floating",
                source="etl_webhook",
                pos_x=22.0,
                pos_y=27.0,
                created_at=now - timedelta(hours=3),
            ),
            Orb(
                title="Draw DentalDB Mermaid architecture diagram",
                description=(
                    "Place a crisp system boundary diagram at the top of DentalDB's README showing "
                    "FastAPI ingest, MySQL relational claims, MongoDB audit logs, and Cloud Run."
                ),
                track="portfolio",
                effort_mins=15,
                xp_reward=90,
                status="floating",
                source="manual",
                pos_x=52.0,
                pos_y=22.0,
                created_at=now - timedelta(hours=6),
            ),
            Orb(
                title="Add idempotent upsert guard to claims loader",
                description=(
                    "Ensure re-running the same weekly batch updates cleanly on claim_id instead of "
                    "inserting duplicate records, and add a pytest check for double execution."
                ),
                track="data_etl",
                effort_mins=30,
                xp_reward=125,
                status="floating",
                source="manual",
                pos_x=78.0,
                pos_y=30.0,
                created_at=now - timedelta(hours=10),
            ),
            Orb(
                title="Sketch 1-screen Benefit Cost Estimator widget",
                description=(
                    "Build a tiny, standalone calculator widget (deductible + coinsurance + annual max) "
                    "using synthetic sample plans — a fast micro-SaaS / portfolio prototype."
                ),
                track="app_dev",
                effort_mins=30,
                xp_reward=110,
                status="floating",
                source="manual",
                pos_x=31.0,
                pos_y=56.0,
                created_at=now - timedelta(hours=14),
            ),
            Orb(
                title="Wire Gemini triage summary for ETL anomalies",
                description=(
                    "Feed quarantined row patterns into a structured prompt that suggests root-cause "
                    "SQL checks and saves a 3-bullet action note."
                ),
                track="ai_auto",
                effort_mins=15,
                xp_reward=95,
                status="floating",
                source="manual",
                pos_x=64.0,
                pos_y=54.0,
                created_at=now - timedelta(hours=18),
            ),
            Orb(
                title="Quantify 3 resume metrics from CSR Assistant",
                description=(
                    "Pair FastAPI, SQL, and Cloud Run bullets with measurable outcomes: validation rules "
                    "automated, lookup steps trimmed, and zero-PHI guardrails."
                ),
                track="portfolio",
                effort_mins=15,
                xp_reward=80,
                status="floating",
                source="manual",
                pos_x=47.0,
                pos_y=75.0,
                created_at=now - timedelta(hours=22),
            ),
            Orb(
                title="Explore dbt staging model on synthetic claims",
                description=(
                    "Spend 15 minutes mapping how raw synthetic batches transform into clean stg_claims "
                    "and mart_rework_rates tables with schema tests."
                ),
                track="wildcard",
                effort_mins=15,
                xp_reward=75,
                status="floating",
                source="manual",
                pos_x=79.0,
                pos_y=72.0,
                created_at=now - timedelta(days=1),
            ),
            # Completed orbs so Track XP pills show real progress from day 1
            Orb(
                title="Remove hardcoded secrets & add .env.example",
                description="Verified environment-driven config across backend and scripts.",
                track="app_dev",
                effort_mins=15,
                xp_reward=110,
                status="completed",
                source="manual",
                pos_x=40.0,
                pos_y=40.0,
                created_at=now - timedelta(days=3),
                completed_at=now - timedelta(days=2),
            ),
            Orb(
                title="Draft MySQL vs. MongoDB decision log",
                description="Documented relational integrity vs. flexible event payload trade-offs.",
                track="portfolio",
                effort_mins=15,
                xp_reward=100,
                status="completed",
                source="manual",
                pos_x=60.0,
                pos_y=40.0,
                created_at=now - timedelta(days=4),
                completed_at=now - timedelta(days=3),
            ),
        ]
        for orb in starter_orbs:
            session.add(orb)
        counts["orbs"] = len(starter_orbs)

        # 3. Persistent Memory Vault Starter Notes
        starter_memories = [
            Memory(
                content=(
                    "DentalDB trade-off note: keep claims, providers, and CDT fee schedules in MySQL "
                    "for ACID joins and foreign keys; keep unstructured call-flow checklists and "
                    "versioned ingestion telemetry in JSON/MongoDB."
                ),
                ai_summary="Use relational SQL for structured claims & joins; document store for flexible telemetry.",
                tags="dentaldb,mysql,architecture,data-quality",
                track="data_etl",
                pinned=True,
                created_at=now - timedelta(hours=5),
            ),
            Memory(
                content=(
                    "Micro-SaaS angle: small dental offices and billing students constantly double-check "
                    "coordination of benefits (COB) math and annual max remaining. A clean zero-PHI "
                    "interactive calculator widget could be a real weekend launch."
                ),
                ai_summary="Zero-PHI dental benefit & COB calculator widget as a focused micro-SaaS candidate.",
                tags="micro-saas,widget,idea,app-dev",
                track="app_dev",
                pinned=True,
                created_at=now - timedelta(hours=11),
            ),
            Memory(
                content=(
                    "Capella MS in IT Analytics strategy: steer open-ended coursework prompts toward "
                    "live FastAPI + SQL pipelines or automated quality audits instead of static essays "
                    "so classwork directly strengthens my GitHub portfolio."
                ),
                ai_summary="Align Capella analytics assignments with shippable pipelines and portfolio demos.",
                tags="portfolio,capella,career,etl",
                track="portfolio",
                pinned=False,
                created_at=now - timedelta(days=1, hours=2),
            ),
            Memory(
                content=(
                    "Internal mobility insight: combine domain fluency in claims rework and IT SOX "
                    "audit controls with demonstrable automated validation logs (rows pulled, loaded, "
                    "quarantined, idempotent reruns)."
                ),
                ai_summary="Pair healthcare domain knowledge with automated data-quality & auditability logs.",
                tags="compliance,audit,etl,resume",
                track="data_etl",
                pinned=False,
                created_at=now - timedelta(days=2),
            ),
            Memory(
                content=(
                    "AI workflow idea: schedule a Monday morning digest that reads quarantined ETL "
                    "anomalies and drafts a crisp 5-line Slack/Markdown briefing ready for review."
                ),
                ai_summary="Monday AI digest summarizing weekly quarantined anomalies into a 5-line brief.",
                tags="ai-auto,gemini,github-actions,automation",
                track="ai_auto",
                pinned=False,
                created_at=now - timedelta(days=2, hours=9),
            ),
        ]
        for mem in starter_memories:
            session.add(mem)
        counts["memories"] = len(starter_memories)

        # 4. Sample Pipeline Runs (1 reviewed baseline + 1 fresh unreviewed WARNING run)
        seed_day_w51 = (now - timedelta(days=7)).strftime("%Y-%m-%d")
        seed_day_w52 = now.strftime("%Y-%m-%d")
        starter_runs = [
            PipelineRun(
                run_key="seed-2026-w51-synthetic-claims",
                pipeline_name="weekly-synthetic-claims-etl",
                run_status="SUCCESS",
                rows_extracted=50,
                rows_loaded=50,
                rows_quarantined=0,
                anomalies_json=json.dumps([]),
                loaded_rows_json=json.dumps(
                    [
                        {
                            "row": 1,
                            "claim_id": "SYN-20261221-0001",
                            "service_date": seed_day_w51,
                            "cdt_code": "D0120",
                            "billed_amount": 95.00,
                            "provider_region": "NE-01",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                        {
                            "row": 2,
                            "claim_id": "SYN-20261221-0002",
                            "service_date": seed_day_w51,
                            "cdt_code": "D1110",
                            "billed_amount": 148.50,
                            "provider_region": "MW-02",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                        {
                            "row": 3,
                            "claim_id": "SYN-20261221-0003",
                            "service_date": seed_day_w51,
                            "cdt_code": "D2740",
                            "billed_amount": 1090.00,
                            "provider_region": "SE-03",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                    ]
                ),
                quarantined_rows_json=json.dumps([]),
                reviewed=True,
                review_notes=(
                    "Baseline synthetic schema check passed cleanly with 100% load rate and verified "
                    "idempotent rerun behavior."
                ),
                ran_at=now - timedelta(days=7),
            ),
            PipelineRun(
                run_key="seed-2026-w52-synthetic-claims",
                pipeline_name="weekly-synthetic-claims-etl",
                run_status="WARNING",
                rows_extracted=50,
                rows_loaded=47,
                rows_quarantined=3,
                anomalies_json=json.dumps(
                    [
                        "duplicate claim_id skipped (SYN-20261228-0004)",
                        "missing or unrecognized CDT code quarantined (row #25)",
                        "invalid non-positive billed_amount (-185.50) quarantined (row #38)",
                    ]
                ),
                loaded_rows_json=json.dumps(
                    [
                        {
                            "row": 1,
                            "claim_id": "SYN-20261228-0001",
                            "service_date": seed_day_w52,
                            "cdt_code": "D0120",
                            "billed_amount": 112.00,
                            "provider_region": "NE-01",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                        {
                            "row": 2,
                            "claim_id": "SYN-20261228-0002",
                            "service_date": seed_day_w52,
                            "cdt_code": "D1110",
                            "billed_amount": 165.00,
                            "provider_region": "MW-02",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                        {
                            "row": 3,
                            "claim_id": "SYN-20261228-0003",
                            "service_date": seed_day_w52,
                            "cdt_code": "D2391",
                            "billed_amount": 284.75,
                            "provider_region": "SW-04",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                        {
                            "row": 4,
                            "claim_id": "SYN-20261228-0004",
                            "service_date": seed_day_w52,
                            "cdt_code": "D0274",
                            "billed_amount": 142.00,
                            "provider_region": "SE-03",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                        {
                            "row": 5,
                            "claim_id": "SYN-20261228-0005",
                            "service_date": seed_day_w52,
                            "cdt_code": "D4341",
                            "billed_amount": 640.00,
                            "provider_region": "NW-05",
                            "reasons": [],
                            "triggered_rules": [],
                        },
                    ]
                ),
                quarantined_rows_json=json.dumps(
                    [
                        {
                            "row": 12,
                            "claim_id": "SYN-20261228-0004",
                            "service_date": seed_day_w52,
                            "cdt_code": "D2740",
                            "billed_amount": 985.00,
                            "provider_region": "SE-03",
                            "reasons": ["duplicate claim_id skipped (SYN-20261228-0004)"],
                            "triggered_rules": ["seen_ids duplicate check"],
                        },
                        {
                            "row": 25,
                            "claim_id": "SYN-20261228-0025",
                            "service_date": seed_day_w52,
                            "cdt_code": None,
                            "billed_amount": 412.20,
                            "provider_region": "MW-02",
                            "reasons": ["missing or unrecognized CDT code quarantined (row #25)"],
                            "triggered_rules": ["VALID_CDT_CODES check"],
                        },
                        {
                            "row": 38,
                            "claim_id": "SYN-20261228-0038",
                            "service_date": seed_day_w52,
                            "cdt_code": "D2391",
                            "billed_amount": -185.50,
                            "provider_region": "NE-01",
                            "reasons": [
                                "invalid non-positive billed_amount (-185.50) quarantined (row #38)"
                            ],
                            "triggered_rules": ["billed_amount <= 0 check"],
                        },
                    ]
                ),
                reviewed=False,
                review_notes=None,
                ran_at=now - timedelta(hours=3),
            ),
        ]
        for run in starter_runs:
            session.add(run)
        counts["pipelines"] = len(starter_runs)

        # 5. Skill Tree Milestones + Micro-SaaS / Widget Forge Ideas
        starter_ideas = [
            # Skill Tree Milestones (4 practice tracks)
            IdeaNode(
                title="Idempotent Weekly ETL with Quarantine Log",
                category="skill_milestone",
                track="data_etl",
                stage="prototyping",
                notes="GitHub Actions cron -> synthetic non-PHI extract -> validate/quarantine -> webhook ingest with Idempotency-Key.",
                linked_url=None,
                updated_at=now - timedelta(hours=4),
            ),
            IdeaNode(
                title="dbt Staging-to-Mart Claims Model",
                category="skill_milestone",
                track="data_etl",
                stage="spark",
                notes="Build stg_claims + mart_denial_patterns with not_null, unique, and accepted_values schema tests.",
                linked_url=None,
                updated_at=now - timedelta(days=1),
            ),
            IdeaNode(
                title="Production README: Architecture Diagram + Trade-offs",
                category="skill_milestone",
                track="portfolio",
                stage="prototyping",
                notes="Add Mermaid architecture diagram, SQL vs. NoSQL rationale, failure handling section, and one-command setup.",
                linked_url=None,
                updated_at=now - timedelta(hours=8),
            ),
            IdeaNode(
                title="Quantified Single-Column Technical Resume",
                category="skill_milestone",
                track="portfolio",
                stage="spark",
                notes="Lead with DentalDB, CSR Assistant, and DriftOS metrics (rows processed, error checks automated, cloud deploys).",
                linked_url=None,
                updated_at=now - timedelta(days=2),
            ),
            IdeaNode(
                title="Zero-Hardcoded-Secrets FastAPI + Cloud Run Deploy",
                category="skill_milestone",
                track="app_dev",
                stage="shipped",
                notes="Env-driven DATABASE_URL & API keys, automated pytest suite, and single-service Cloud Run container readiness.",
                linked_url=None,
                updated_at=now - timedelta(days=3),
            ),
            IdeaNode(
                title="Structured Gemini Output + Deterministic Fallback",
                category="skill_milestone",
                track="ai_auto",
                stage="shipped",
                notes="Use JSON schema outputs with graceful offline fallback so workflows never break when keys or quotas are absent.",
                linked_url=None,
                updated_at=now - timedelta(days=2),
            ),
            # Micro-SaaS & Widget Forge Concepts
            IdeaNode(
                title="Zero-PHI Dental Benefit & COB Calculator Widget",
                category="widget_idea",
                track="app_dev",
                stage="spark",
                notes="Single-purpose embeddable calculator estimating patient out-of-pocket split across deductible, coinsurance, and annual max.",
                linked_url=None,
                updated_at=now - timedelta(hours=12),
            ),
            IdeaNode(
                title="CSV Data-Quality Pre-Flight Checker",
                category="widget_idea",
                track="data_etl",
                stage="prototyping",
                notes="Browser widget where analysts drop a sample CSV to spot duplicate IDs, null spikes, and schema drift in 3 seconds.",
                linked_url=None,
                updated_at=now - timedelta(hours=19),
            ),
            IdeaNode(
                title="AI Weekly Changelog & Anomaly Summarizer",
                category="automation_concept",
                track="ai_auto",
                stage="spark",
                notes="Turns raw GitHub Actions ETL logs into a crisp executive Markdown card for weekly self-reviews or freelance clients.",
                linked_url=None,
                updated_at=now - timedelta(days=1),
            ),
            IdeaNode(
                title="DriftOS Personal Skill-Growth Observatory",
                category="widget_idea",
                track="app_dev",
                stage="shipped",
                notes="Interactive floating orb hub + persistent Memory Vault + Brainstorm Hyperwidget + live ETL webhook receiver.",
                linked_url=None,
                updated_at=now - timedelta(hours=1),
            ),
        ]
        for idea in starter_ideas:
            session.add(idea)
        counts["ideas"] = len(starter_ideas)

        session.commit()
    return counts


if __name__ == "__main__":
    inserted = seed_database()
    if sum(inserted.values()) == 0:
        print("DriftOS database already seeded — skipped without duplicating rows.")
    else:
        print(f"Seeded DriftOS database: {inserted}")
