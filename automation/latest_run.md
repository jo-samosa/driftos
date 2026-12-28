# Weekly Synthetic Claims ETL — Latest Run Report

- **Pipeline:** `weekly-synthetic-claims-etl`
- **Run Key (Idempotency):** `weekly-2026-w53-weekly-synthetic-claims-etl`
- **Timestamp (UTC):** `2026-12-28T19:36:43.890256+00:00`
- **Status:** **WARNING**

## Metrics

| Metric | Value |
| --- | ---: |
| Rows Extracted | 50 |
| Rows Loaded (Clean) | 47 |
| Rows Quarantined | 3 |
| Clean Load Rate | 94.0% |

## Anomalies Caught & Quarantined

- duplicate claim_id skipped (SYN-20261228-0004)
- missing or unrecognized CDT code quarantined (row #25)
- invalid non-positive billed_amount (-185.50) quarantined (row #38)
