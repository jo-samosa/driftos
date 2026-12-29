# Weekly Synthetic Claims ETL — Latest Run Report

- **Pipeline:** `weekly-synthetic-claims-etl`
- **Run Key (Idempotency):** `weekly-2026-w53-weekly-synthetic-claims-etl`
- **Timestamp (UTC):** `2026-12-29T07:23:17.399590+00:00`
- **Status:** **WARNING**
- **Row Artifacts:** [`latest_loaded_claims.csv`](./latest_loaded_claims.csv) (47 rows) · [`latest_quarantined_claims.csv`](./latest_quarantined_claims.csv) (3 rows)

## Metrics

| Metric | Value |
| --- | ---: |
| Rows Extracted | 50 |
| Rows Loaded (Clean) | 47 |
| Rows Quarantined | 3 |
| Clean Load Rate | 94.0% |

## Anomalies Caught & Quarantined

- duplicate claim_id skipped (SYN-20261229-0004)
- missing or unrecognized CDT code quarantined (row #25)
- invalid non-positive billed_amount (-185.50) quarantined (row #38)

## How This Run Worked

1. **Extract (`extract_synthetic_batch`):** Generated **50** strictly non-PHI synthetic claim records (`SYN-YYYYMMDD-NNNN`) across 5 provider regions (`NE-01`..`NW-05`), injecting realistic edge cases.
2. **Transform & Validate (`transform_and_validate`):** Evaluated each row sequentially against three data-quality gates:
   - **Idempotency Duplicate Guard** — `if rec.claim_id in seen_ids:` (`weekly_etl.py:174`): tracks every accepted `claim_id` in `seen_ids` and quarantines repeats.
   - **CDT Code Allowlist Guard** — `if not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES:` (`weekly_etl.py:177`): ensures `cdt_code` is non-null and in `VALID_CDT_CODES` (D0120, D0150, D0274, D1110, D2391, D2740, D4341).
   - **Positive Amount Guard** — `if rec.billed_amount <= 0:` (`weekly_etl.py:180`): rejects zero or negative `billed_amount` values before load.
3. **Load (`write_review_artifacts` + `post_to_driftos`):** Wrote **47** clean rows to `automation/latest_loaded_claims.csv`, **3** quarantined rows to `automation/latest_quarantined_claims.csv`, appended run telemetry to `automation/data_quality_log.csv`, and sent summary + row details to `/api/pipelines/ingest` with `Idempotency-Key: weekly-2026-w53-weekly-synthetic-claims-etl`.

### Quarantine Trace (Exact Rule & Code Line Triggered)

| Row # | Claim ID | CDT Code | Billed Amount | Region | Rule & Code Line Triggered | Reason |
| ---: | --- | --- | ---: | --- | --- | --- |
| 12 | `SYN-20261229-0004` | `D2391` | $645.45 | `SW-04` | `if rec.claim_id in seen_ids:` (`weekly_etl.py:174`) | duplicate claim_id skipped (SYN-20261229-0004) |
| 25 | `SYN-20261229-0025` | `NULL` | $224.93 | `NE-01` | `if not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES:` (`weekly_etl.py:177`) | missing or unrecognized CDT code quarantined (row #25) |
| 38 | `SYN-20261229-0038` | `D4341` | -$185.50 | `NW-05` | `if rec.billed_amount <= 0:` (`weekly_etl.py:180`) | invalid non-positive billed_amount (-185.50) quarantined (row #38) |
