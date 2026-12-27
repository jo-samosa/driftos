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
