#!/usr/bin/env python3
"""DriftOS Weekly Scheduled Synthetic Claims ETL (Strictly Non-PHI).

Extract -> Transform (Validate & Quarantine) -> Load (Idempotent Webhook + Local Artifacts).

Generates a batch of 50 synthetic, non-PHI healthcare/dental operational claim records
with 2-4 intentional edge cases (duplicate claim_id, missing CDT code, negative billed amount),
runs idempotent validation and quarantine logic, writes reviewable local artifacts
(`automation/latest_run.md` and `automation/data_quality_log.csv`), and POSTs run metrics
to `DRIFTOS_API_URL/api/pipelines/ingest` so DriftOS spawns a glowing +150 XP Review Orb.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import random
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path

AUTOMATION_DIR = Path(__file__).resolve().parent
REPORT_PATH = AUTOMATION_DIR / "latest_run.md"
CSV_LOG_PATH = AUTOMATION_DIR / "data_quality_log.csv"

VALID_CDT_CODES: tuple[str, ...] = (
    "D0120",  # Periodic oral evaluation
    "D0150",  # Comprehensive oral evaluation
    "D0274",  # Bitewings - four radiographic images
    "D1110",  # Prophylaxis - adult
    "D2391",  # Resin-based composite - one surface, posterior
    "D2740",  # Crown - porcelain/ceramic
    "D4341",  # Periodontal scaling and root planing
)

PIPELINE_NAME = "weekly-synthetic-claims-etl"


@dataclass
class SyntheticClaim:
    claim_id: str
    service_date: str
    cdt_code: str | None
    billed_amount: float
    provider_region: str


@dataclass
class EtlResult:
    run_key: str
    pipeline_name: str
    run_status: str
    rows_extracted: int
    rows_loaded: int
    rows_quarantined: int
    anomalies: list[str]
    ran_at: str


def extract_synthetic_batch(batch_size: int = 50, seed: int | None = None) -> list[SyntheticClaim]:
    """Generate strictly non-PHI synthetic operational records with intentional anomalies."""
    rng = random.Random(seed)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    regions = ("NE-01", "MW-02", "SE-03", "SW-04", "NW-05")
    prefix = datetime.now(timezone.utc).strftime("%Y%m%d")

    records: list[SyntheticClaim] = []
    for i in range(1, batch_size + 1):
        records.append(
            SyntheticClaim(
                claim_id=f"SYN-{prefix}-{i:04d}",
                service_date=today,
                cdt_code=rng.choice(VALID_CDT_CODES),
                billed_amount=round(rng.uniform(45.0, 1180.0), 2),
                provider_region=rng.choice(regions),
            )
        )

    # Inject 3 deterministic/realistic data-quality edge cases
    if batch_size >= 15:
        # 1. Duplicate claim_id (tests idempotent deduplication)
        records[11].claim_id = records[3].claim_id
        # 2. Missing CDT procedure code
        records[24 % batch_size].cdt_code = None
        # 3. Negative billed amount
        records[37 % batch_size].billed_amount = -185.50

    return records


def transform_and_validate(
    records: list[SyntheticClaim],
    run_key: str,
) -> tuple[list[SyntheticClaim], list[dict], EtlResult]:
    """Validate records, quarantine anomalies cleanly, and prevent duplicate loads."""
    seen_ids: set[str] = set()
    clean_rows: list[SyntheticClaim] = []
    quarantined: list[dict] = []
    anomalies: list[str] = []

    for row_num, rec in enumerate(records, start=1):
        reasons: list[str] = []
        if rec.claim_id in seen_ids:
            reasons.append(f"duplicate claim_id skipped ({rec.claim_id})")
        if not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES:
            reasons.append(f"missing or unrecognized CDT code quarantined (row #{row_num})")
        if rec.billed_amount <= 0:
            reasons.append(
                f"invalid non-positive billed_amount ({rec.billed_amount:.2f}) quarantined (row #{row_num})"
            )

        if reasons:
            quarantined.append({"row": row_num, "record": asdict(rec), "reasons": reasons})
            anomalies.extend(reasons)
        else:
            seen_ids.add(rec.claim_id)
            clean_rows.append(rec)

    status = "SUCCESS" if not quarantined else ("WARNING" if clean_rows else "FAILED")
    result = EtlResult(
        run_key=run_key,
        pipeline_name=PIPELINE_NAME,
        run_status=status,
        rows_extracted=len(records),
        rows_loaded=len(clean_rows),
        rows_quarantined=len(quarantined),
        anomalies=anomalies,
        ran_at=datetime.now(timezone.utc).isoformat(),
    )
    return clean_rows, quarantined, result


def write_review_artifacts(result: EtlResult) -> None:
    """Write human-readable latest_run.md and append to data_quality_log.csv."""
    clean_rate = (
        (result.rows_loaded / result.rows_extracted) * 100
        if result.rows_extracted > 0
        else 100.0
    )

    anomaly_lines = (
        "\n".join(f"- {item}" for item in result.anomalies)
        if result.anomalies
        else "- None (all records passed validation cleanly)"
    )

    markdown = f"""# Weekly Synthetic Claims ETL — Latest Run Report

- **Pipeline:** `{result.pipeline_name}`
- **Run Key (Idempotency):** `{result.run_key}`
- **Timestamp (UTC):** `{result.ran_at}`
- **Status:** **{result.run_status}**

## Metrics

| Metric | Value |
| --- | ---: |
| Rows Extracted | {result.rows_extracted} |
| Rows Loaded (Clean) | {result.rows_loaded} |
| Rows Quarantined | {result.rows_quarantined} |
| Clean Load Rate | {clean_rate:.1f}% |

## Anomalies Caught & Quarantined

{anomaly_lines}
"""
    REPORT_PATH.write_text(markdown, encoding="utf-8")

    csv_exists = CSV_LOG_PATH.is_file()
    with CSV_LOG_PATH.open("a", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        if not csv_exists:
            writer.writerow(
                [
                    "ran_at",
                    "run_key",
                    "pipeline_name",
                    "run_status",
                    "rows_extracted",
                    "rows_loaded",
                    "rows_quarantined",
                    "anomaly_count",
                ]
            )
        writer.writerow(
            [
                result.ran_at,
                result.run_key,
                result.pipeline_name,
                result.run_status,
                result.rows_extracted,
                result.rows_loaded,
                result.rows_quarantined,
                len(result.anomalies),
            ]
        )


def post_to_driftos(result: EtlResult, api_url: str, api_key: str) -> dict | None:
    """POST validated ETL run summary to DriftOS webhook to spawn a Review Orb."""
    endpoint = f"{api_url.rstrip('/')}/api/pipelines/ingest"
    payload = json.dumps(asdict(result)).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-API-Key": api_key,
            "Idempotency-Key": result.run_key,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.URLError as exc:
        print(f"[WARN] Could not reach DriftOS webhook at {endpoint}: {exc}")
        return None


def default_run_key(force_unique: bool = False) -> str:
    now = datetime.now(timezone.utc)
    if force_unique:
        digest = hashlib.sha256(now.isoformat().encode("utf-8")).hexdigest()[:8]
        return f"etl-{now.strftime('%Y%m%d-%H%M%S')}-{digest}"
    iso_year, iso_week, _ = now.isocalendar()
    return f"weekly-{iso_year}-w{iso_week:02d}-{PIPELINE_NAME}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Run DriftOS Weekly Synthetic Claims ETL")
    parser.add_argument("--batch-size", type=int, default=50, help="Number of synthetic rows to generate")
    parser.add_argument("--run-key", type=str, default=None, help="Explicit idempotency key")
    parser.add_argument(
        "--force-unique",
        action="store_true",
        help="Generate a unique run key for manual demo runs",
    )
    parser.add_argument("--dry-run", action="store_true", help="Skip POSTing to DriftOS webhook")
    args = parser.parse_args()

    run_key = args.run_key or default_run_key(force_unique=args.force_unique)
    records = extract_synthetic_batch(batch_size=args.batch_size)
    _, _, result = transform_and_validate(records, run_key=run_key)
    write_review_artifacts(result)

    print(
        f"[ETL] {result.pipeline_name} | status={result.run_status} | "
        f"extracted={result.rows_extracted} loaded={result.rows_loaded} "
        f"quarantined={result.rows_quarantined} | run_key={result.run_key}"
    )
    print(f"[ETL] Wrote review report to {REPORT_PATH}")

    api_url = os.getenv("DRIFTOS_API_URL", "").strip()
    api_key = os.getenv("DRIFTOS_WEBHOOK_API_KEY", "driftos-dev-key").strip()
    if args.dry_run:
        print("[ETL] Dry run enabled — skipped webhook POST.")
        return 0

    if not api_url:
        print("[ETL] DRIFTOS_API_URL not set — local artifacts saved without webhook POST.")
        return 0

    response = post_to_driftos(result, api_url=api_url, api_key=api_key)
    if response:
        if response.get("duplicate"):
            print(f"[ETL] Idempotency guard confirmed: run_key '{result.run_key}' already ingested.")
        else:
            orb = response.get("spawned_orb") or {}
            print(
                f"[ETL] Ingested Run #{response['run']['id']} and spawned Orb #{orb.get('id')}: "
                f"'{orb.get('title')}'"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
