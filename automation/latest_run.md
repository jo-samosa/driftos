# Weekly Synthetic Claims ETL — Latest Run Report

- **Pipeline:** `weekly-synthetic-claims-etl`
- **Run Key (Idempotency):** `live-demo-2026-w52`
- **Timestamp (UTC):** `2026-12-27T12:29:58.797087+00:00`
- **Status:** **WARNING**

## Metrics

| Metric | Value |
| --- | ---: |
| Rows Extracted | 50 |
| Rows Loaded (Clean) | 47 |
| Rows Quarantined | 3 |
| Clean Load Rate | 94.0% |

## Anomalies Caught & Quarantined

- duplicate claim_id skipped (SYN-20261227-0004)
- missing or unrecognized CDT code quarantined (row #25)
- invalid non-positive billed_amount (-185.50) quarantined (row #38)
