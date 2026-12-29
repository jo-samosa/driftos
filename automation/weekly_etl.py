#!/usr/bin/env python3
"""DriftOS Weekly Scheduled Synthetic Claims ETL (Strictly Non-PHI).

Extract -> Transform (Validate & Quarantine) -> Load (Idempotent Webhook + Local Artifacts).

Generates a batch of 50 synthetic, non-PHI healthcare/dental operational claim records
with 2-4 intentional edge cases (duplicate claim_id, missing CDT code, negative billed amount),
runs idempotent validation and quarantine logic, writes reviewable local artifacts
(`automation/latest_run.md`, `automation/data_quality_log.csv`,
`automation/latest_loaded_claims.csv`, and `automation/latest_quarantined_claims.csv`),
and POSTs run metrics + row-level claim details to `DRIFTOS_API_URL/api/pipelines/ingest`
so DriftOS spawns a glowing +150 XP Review Orb and renders inspectable row tables.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import inspect
import json
import os
import random
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

AUTOMATION_DIR = Path(__file__).resolve().parent
REPORT_PATH = AUTOMATION_DIR / "latest_run.md"
CSV_LOG_PATH = AUTOMATION_DIR / "data_quality_log.csv"
LOADED_CLAIMS_CSV_PATH = AUTOMATION_DIR / "latest_loaded_claims.csv"
QUARANTINED_CLAIMS_CSV_PATH = AUTOMATION_DIR / "latest_quarantined_claims.csv"

# Cap row details included in the webhook JSON payload so Firestore documents
# stay well below the 1 MiB document limit even on large custom --batch-size runs.
MAX_WEBHOOK_ROWS = 200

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

CLAIM_CSV_HEADERS: tuple[str, ...] = (
    "row",
    "claim_id",
    "service_date",
    "cdt_code",
    "billed_amount",
    "provider_region",
    "reasons",
)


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
    loaded_rows: list[dict[str, Any]] = field(default_factory=list)
    quarantined_rows: list[dict[str, Any]] = field(default_factory=list)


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


def _flatten_claim_row(
    row_num: int,
    rec: SyntheticClaim,
    reasons: list[str] | None = None,
    triggered_rules: list[str] | None = None,
) -> dict[str, Any]:
    """Convert a SyntheticClaim into a flat row dict for CSV export and webhook JSON."""
    return {
        "row": row_num,
        "claim_id": rec.claim_id,
        "service_date": rec.service_date,
        "cdt_code": rec.cdt_code,
        "billed_amount": rec.billed_amount,
        "provider_region": rec.provider_region,
        "reasons": list(reasons or []),
        "triggered_rules": list(triggered_rules or []),
    }


def _find_validation_rule_lines() -> dict[str, int]:
    """Inspect transform_and_validate source lines so the run trace cites exact rule lines."""
    lines, start_line = inspect.getsourcelines(transform_and_validate)
    found: dict[str, int] = {}
    for offset, line in enumerate(lines):
        lineno = start_line + offset
        if "if rec.claim_id in seen_ids:" in line:
            found["duplicate_id"] = lineno
        elif "if not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES:" in line:
            found["cdt_code"] = lineno
        elif "if rec.billed_amount <= 0:" in line:
            found["billed_amount"] = lineno
    return found


def transform_and_validate(
    records: list[SyntheticClaim],
    run_key: str,
) -> tuple[list[SyntheticClaim], list[dict], EtlResult]:
    """Validate records, quarantine anomalies cleanly, and prevent duplicate loads.

    Validation rules evaluated on every row:
      1. `rec.claim_id in seen_ids` -> Idempotency duplicate-ID guard
      2. `not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES` -> CDT allowlist guard
      3. `rec.billed_amount <= 0` -> Positive billed amount range guard
    """
    seen_ids: set[str] = set()
    clean_rows: list[SyntheticClaim] = []
    quarantined: list[dict] = []
    anomalies: list[str] = []
    loaded_row_payloads: list[dict[str, Any]] = []
    quarantined_row_payloads: list[dict[str, Any]] = []

    for row_num, rec in enumerate(records, start=1):
        reasons: list[str] = []
        triggered_rules: list[str] = []

        if rec.claim_id in seen_ids:
            reasons.append(f"duplicate claim_id skipped ({rec.claim_id})")
            triggered_rules.append("seen_ids duplicate check")
        if not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES:
            reasons.append(f"missing or unrecognized CDT code quarantined (row #{row_num})")
            triggered_rules.append("VALID_CDT_CODES check")
        if rec.billed_amount <= 0:
            reasons.append(
                f"invalid non-positive billed_amount ({rec.billed_amount:.2f}) quarantined (row #{row_num})"
            )
            triggered_rules.append("billed_amount <= 0 check")

        if reasons:
            quarantined.append(
                {
                    "row": row_num,
                    "record": asdict(rec),
                    "reasons": reasons,
                    "triggered_rules": triggered_rules,
                }
            )
            quarantined_row_payloads.append(
                _flatten_claim_row(row_num, rec, reasons=reasons, triggered_rules=triggered_rules)
            )
            anomalies.extend(reasons)
        else:
            seen_ids.add(rec.claim_id)
            clean_rows.append(rec)
            loaded_row_payloads.append(_flatten_claim_row(row_num, rec))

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
        loaded_rows=loaded_row_payloads,
        quarantined_rows=quarantined_row_payloads,
    )
    return clean_rows, quarantined, result


def _write_claim_rows_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    """Write normalized loaded or quarantined claim rows to CSV."""
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(CLAIM_CSV_HEADERS)
        for item in rows:
            reasons_text = "; ".join(item.get("reasons") or [])
            writer.writerow(
                [
                    item.get("row", ""),
                    item.get("claim_id", ""),
                    item.get("service_date", ""),
                    "" if item.get("cdt_code") is None else item.get("cdt_code"),
                    f"{float(item.get('billed_amount', 0.0)):.2f}",
                    item.get("provider_region", ""),
                    reasons_text,
                ]
            )


def _format_rule_trace_section(result: EtlResult) -> str:
    """Build a 'How This Run Worked' walkthrough tracing each quarantined row to its rule/line."""
    rule_lines = _find_validation_rule_lines()
    dup_line = rule_lines.get("duplicate_id", 0)
    cdt_line = rule_lines.get("cdt_code", 0)
    amt_line = rule_lines.get("billed_amount", 0)

    rule_line_map = {
        "seen_ids duplicate check": f"`if rec.claim_id in seen_ids:` (`weekly_etl.py:{dup_line}`)",
        "VALID_CDT_CODES check": f"`if not rec.cdt_code or rec.cdt_code not in VALID_CDT_CODES:` (`weekly_etl.py:{cdt_line}`)",
        "billed_amount <= 0 check": f"`if rec.billed_amount <= 0:` (`weekly_etl.py:{amt_line}`)",
    }

    lines = [
        "## How This Run Worked",
        "",
        f"1. **Extract (`extract_synthetic_batch`):** Generated **{result.rows_extracted}** strictly non-PHI synthetic claim records (`SYN-YYYYMMDD-NNNN`) across 5 provider regions (`NE-01`..`NW-05`), injecting realistic edge cases.",
        "2. **Transform & Validate (`transform_and_validate`):** Evaluated each row sequentially against three data-quality gates:",
        f"   - **Idempotency Duplicate Guard** — {rule_line_map['seen_ids duplicate check']}: tracks every accepted `claim_id` in `seen_ids` and quarantines repeats.",
        f"   - **CDT Code Allowlist Guard** — {rule_line_map['VALID_CDT_CODES check']}: ensures `cdt_code` is non-null and in `VALID_CDT_CODES` ({', '.join(VALID_CDT_CODES)}).",
        f"   - **Positive Amount Guard** — {rule_line_map['billed_amount <= 0 check']}: rejects zero or negative `billed_amount` values before load.",
        f"3. **Load (`write_review_artifacts` + `post_to_driftos`):** Wrote **{result.rows_loaded}** clean rows to `automation/latest_loaded_claims.csv`, **{result.rows_quarantined}** quarantined rows to `automation/latest_quarantined_claims.csv`, appended run telemetry to `automation/data_quality_log.csv`, and sent summary + row details to `/api/pipelines/ingest` with `Idempotency-Key: {result.run_key}`.",
        "",
    ]

    if result.quarantined_rows:
        lines.extend(
            [
                "### Quarantine Trace (Exact Rule & Code Line Triggered)",
                "",
                "| Row # | Claim ID | CDT Code | Billed Amount | Region | Rule & Code Line Triggered | Reason |",
                "| ---: | --- | --- | ---: | --- | --- | --- |",
            ]
        )
        for q in result.quarantined_rows:
            cdt_disp = f"`{q['cdt_code']}`" if q.get("cdt_code") else "`NULL`"
            amt_val = float(q.get("billed_amount", 0.0))
            amt_disp = f"-${abs(amt_val):.2f}" if amt_val < 0 else f"${amt_val:.2f}"
            triggered = ", ".join(
                rule_line_map.get(rule, f"`{rule}`") for rule in (q.get("triggered_rules") or [])
            )
            reason_text = "; ".join(q.get("reasons") or [])
            lines.append(
                f"| {q.get('row', '')} | `{q.get('claim_id', '')}` | {cdt_disp} | {amt_disp} | "
                f"`{q.get('provider_region', '')}` | {triggered or 'validation rule'} | {reason_text} |"
            )
        lines.append("")
    else:
        lines.append("_All extracted rows passed every validation rule — zero rows quarantined._\n")

    return "\n".join(lines)


def write_review_artifacts(
    result: EtlResult,
    clean_rows: list[SyntheticClaim] | None = None,
    quarantined: list[dict] | None = None,
) -> None:
    """Write latest_run.md, data_quality_log.csv, latest_loaded_claims.csv, and latest_quarantined_claims.csv."""
    clean_rate = (
        (result.rows_loaded / result.rows_extracted) * 100
        if result.rows_extracted > 0
        else 100.0
    )

    # Support callers passing only `result` or also explicit `(clean_rows, quarantined)`
    loaded_rows = list(result.loaded_rows)
    if not loaded_rows and clean_rows:
        loaded_rows = [_flatten_claim_row(idx, rec) for idx, rec in enumerate(clean_rows, start=1)]

    quarantined_rows = list(result.quarantined_rows)
    if not quarantined_rows and quarantined:
        for item in quarantined:
            rec_dict = item.get("record") or {}
            quarantined_rows.append(
                {
                    "row": item.get("row", 0),
                    "claim_id": rec_dict.get("claim_id", ""),
                    "service_date": rec_dict.get("service_date", ""),
                    "cdt_code": rec_dict.get("cdt_code"),
                    "billed_amount": rec_dict.get("billed_amount", 0.0),
                    "provider_region": rec_dict.get("provider_region", ""),
                    "reasons": item.get("reasons") or [],
                    "triggered_rules": item.get("triggered_rules") or [],
                }
            )

    _write_claim_rows_csv(LOADED_CLAIMS_CSV_PATH, loaded_rows)
    _write_claim_rows_csv(QUARANTINED_CLAIMS_CSV_PATH, quarantined_rows)

    anomaly_lines = (
        "\n".join(f"- {item}" for item in result.anomalies)
        if result.anomalies
        else "- None (all records passed validation cleanly)"
    )

    trace_section = _format_rule_trace_section(result)

    markdown = f"""# Weekly Synthetic Claims ETL — Latest Run Report

- **Pipeline:** `{result.pipeline_name}`
- **Run Key (Idempotency):** `{result.run_key}`
- **Timestamp (UTC):** `{result.ran_at}`
- **Status:** **{result.run_status}**
- **Row Artifacts:** [`latest_loaded_claims.csv`](./latest_loaded_claims.csv) ({result.rows_loaded} rows) · [`latest_quarantined_claims.csv`](./latest_quarantined_claims.csv) ({result.rows_quarantined} rows)

## Metrics

| Metric | Value |
| --- | ---: |
| Rows Extracted | {result.rows_extracted} |
| Rows Loaded (Clean) | {result.rows_loaded} |
| Rows Quarantined | {result.rows_quarantined} |
| Clean Load Rate | {clean_rate:.1f}% |

## Anomalies Caught & Quarantined

{anomaly_lines}

{trace_section}"""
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
    """POST validated ETL run summary + claim row details to DriftOS webhook."""
    endpoint = f"{api_url.rstrip('/')}/api/pipelines/ingest"
    body = asdict(result)
    body["loaded_rows"] = body.get("loaded_rows", [])[:MAX_WEBHOOK_ROWS]
    body["quarantined_rows"] = body.get("quarantined_rows", [])[:MAX_WEBHOOK_ROWS]
    payload = json.dumps(body).encode("utf-8")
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
    clean_rows, quarantined, result = transform_and_validate(records, run_key=run_key)
    write_review_artifacts(result, clean_rows=clean_rows, quarantined=quarantined)

    print(
        f"[ETL] {result.pipeline_name} | status={result.run_status} | "
        f"extracted={result.rows_extracted} loaded={result.rows_loaded} "
        f"quarantined={result.rows_quarantined} | run_key={result.run_key}"
    )
    print(f"[ETL] Wrote review report to {REPORT_PATH}")
    print(f"[ETL] Wrote {len(clean_rows)} loaded claims to {LOADED_CLAIMS_CSV_PATH}")
    print(f"[ETL] Wrote {len(quarantined)} quarantined claims to {QUARANTINED_CLAIMS_CSV_PATH}")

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
