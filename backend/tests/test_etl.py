"""Unit tests for automation/weekly_etl.py validation and quarantine logic."""

from __future__ import annotations

from automation.weekly_etl import extract_synthetic_batch, transform_and_validate


def test_weekly_etl_quarantines_bad_rows_and_prevents_duplicates():
    records = extract_synthetic_batch(batch_size=50, seed=42)
    clean_rows, quarantined, result = transform_and_validate(
        records, run_key="test-2026-w52"
    )

    assert result.rows_extracted == 50
    assert result.rows_quarantined == 3
    assert result.rows_loaded == 47
    assert result.run_status == "WARNING"
    assert len(clean_rows) == 47
    assert len(quarantined) == 3
    assert len({r.claim_id for r in clean_rows}) == 47
    assert any("duplicate claim_id" in a for a in result.anomalies)
    assert any("CDT code" in a for a in result.anomalies)
    assert any("billed_amount" in a for a in result.anomalies)
    assert len(result.loaded_rows) == 47
    assert len(result.quarantined_rows) == 3
    all_rules = [r for q in result.quarantined_rows for r in q["triggered_rules"]]
    assert "seen_ids duplicate check" in all_rules
    assert "VALID_CDT_CODES check" in all_rules
    assert "billed_amount <= 0 check" in all_rules


def test_weekly_etl_writes_loaded_and_quarantined_csvs_and_trace(tmp_path, monkeypatch):
    import csv
    from automation import weekly_etl

    monkeypatch.setattr(weekly_etl, "REPORT_PATH", tmp_path / "latest_run.md")
    monkeypatch.setattr(weekly_etl, "CSV_LOG_PATH", tmp_path / "data_quality_log.csv")
    monkeypatch.setattr(weekly_etl, "LOADED_CLAIMS_CSV_PATH", tmp_path / "latest_loaded_claims.csv")
    monkeypatch.setattr(
        weekly_etl, "QUARANTINED_CLAIMS_CSV_PATH", tmp_path / "latest_quarantined_claims.csv"
    )

    records = weekly_etl.extract_synthetic_batch(batch_size=50, seed=7)
    clean_rows, quarantined, result = weekly_etl.transform_and_validate(records, run_key="dry-run-001")
    weekly_etl.write_review_artifacts(result, clean_rows=clean_rows, quarantined=quarantined)

    loaded_csv = list(csv.DictReader((tmp_path / "latest_loaded_claims.csv").open(encoding="utf-8")))
    quar_csv = list(
        csv.DictReader((tmp_path / "latest_quarantined_claims.csv").open(encoding="utf-8"))
    )
    assert len(loaded_csv) == 47
    assert len(quar_csv) == 3
    expected_cols = [
        "row",
        "claim_id",
        "service_date",
        "cdt_code",
        "billed_amount",
        "provider_region",
        "reasons",
    ]
    assert list(loaded_csv[0].keys()) == expected_cols
    assert list(quar_csv[0].keys()) == expected_cols
    assert all(row["reasons"] for row in quar_csv)

    report_md = (tmp_path / "latest_run.md").read_text(encoding="utf-8")
    assert "## How This Run Worked" in report_md
    assert "if rec.claim_id in seen_ids:" in report_md
    assert "VALID_CDT_CODES" in report_md
    assert "if rec.billed_amount <= 0:" in report_md


def test_progress_log_markdown_formatting():
    from automation.sync_progress_log import format_markdown_from_payloads

    md = format_markdown_from_payloads(
        timeline={
            "total_completed": 2,
            "orbs_completed": 1,
            "pipelines_reviewed": 1,
            "ideas_shipped": 0,
            "events": [
                {
                    "kind": "orb_completed",
                    "title": "Add idempotent upsert guard",
                    "subtitle": "Verified double-run safety with pytest.",
                    "track": "data_etl",
                    "xp_earned": 125,
                    "effort_mins": 30,
                    "completed_at": "2026-12-28T14:00:00+00:00",
                },
                {
                    "kind": "pipeline_reviewed",
                    "title": "Reviewed ETL: weekly-synthetic-claims-etl",
                    "subtitle": "WARNING · 47/50 loaded (94.0% clean)",
                    "track": "data_etl",
                    "xp_earned": 150,
                    "effort_mins": None,
                    "completed_at": "2026-12-27T09:00:00+00:00",
                },
            ],
        },
        profile={
            "level": 3,
            "total_xp": 520,
            "momentum": 84,
            "track_xp": {"data_etl": 275, "app_dev": 110, "ai_auto": 0, "portfolio": 135, "wildcard": 0},
        },
        api_url="https://driftos-orbit.cloud.run",
    )
    assert "# DriftOS — Completed Progress Log" in md
    assert "Level 3" in md
    assert "Add idempotent upsert guard" in md
    assert "### 2026-12-28" in md
    assert "### 2026-12-27" in md

