import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Table2,
  Terminal,
  XCircle,
} from "lucide-react";
import { formatRelativeTime } from "../lib/tracks";
import type { ClaimRow, PipelineDeckResponse, PipelineRun, RunStatus } from "../types/driftos";

interface PipelineDeckProps {
  deck: PipelineDeckResponse | null;
  onRefresh: () => Promise<void>;
  onReviewRun: (runId: number, notes: string) => Promise<void>;
  onBrainstormRun: () => void;
}

const STATUS_META: Record<
  RunStatus,
  {
    label: string;
    icon: typeof CheckCircle2;
    badgeClass: string;
  }
> = {
  SUCCESS: {
    label: "SUCCESS",
    icon: CheckCircle2,
    badgeClass: "border-emerald-400/45 bg-emerald-400/14 text-emerald-200",
  },
  WARNING: {
    label: "WARNING",
    icon: AlertTriangle,
    badgeClass: "border-amber-400/50 bg-amber-400/16 text-amber-200",
  },
  FAILED: {
    label: "FAILED",
    icon: XCircle,
    badgeClass: "border-rose-400/50 bg-rose-400/16 text-rose-200",
  },
};

function getRuleBadges(row: ClaimRow): Array<{ label: string; className: string }> {
  const combined = `${(row.triggered_rules || []).join(" ")} ${(row.reasons || []).join(" ")}`.toLowerCase();
  const badges: Array<{ label: string; className: string }> = [];

  if (combined.includes("seen_ids") || combined.includes("duplicate")) {
    badges.push({
      label: "Duplicate ID · seen_ids",
      className: "border-amber-400/45 bg-amber-400/14 text-amber-200",
    });
  }
  if (combined.includes("cdt")) {
    badges.push({
      label: "Missing CDT · VALID_CDT_CODES",
      className: "border-fuchsia-400/45 bg-fuchsia-400/14 text-fuchsia-200",
    });
  }
  if (combined.includes("billed_amount") || combined.includes("non-positive")) {
    badges.push({
      label: "Negative Amount · billed_amount <= 0",
      className: "border-rose-400/45 bg-rose-400/14 text-rose-200",
    });
  }
  if (badges.length === 0 && (row.reasons?.length ?? 0) > 0) {
    badges.push({
      label: row.triggered_rules?.[0] || "Validation rule",
      className: "border-amber-400/45 bg-amber-400/14 text-amber-200",
    });
  }
  return badges;
}

function formatUsd(amount: number): string {
  const abs = Math.abs(amount).toFixed(2);
  return amount < 0 ? `-$${abs}` : `$${abs}`;
}

function ClaimRowsInspector({ run }: { run: PipelineRun }) {
  const quarantinedRows = run.quarantined_rows ?? [];
  const loadedRows = run.loaded_rows ?? [];
  const hasAnyRowDetails = quarantinedRows.length > 0 || loadedRows.length > 0;

  const [activeTab, setActiveTab] = useState<"quarantined" | "loaded">(
    quarantinedRows.length > 0 ? "quarantined" : "loaded",
  );

  const visibleRows = activeTab === "quarantined" ? quarantinedRows : loadedRows;
  const captionId = `pipeline-rows-caption-${run.id}-${activeTab}`;

  if (!hasAnyRowDetails) {
    return (
      <div className="mt-5 rounded-2xl border border-slate-800/80 bg-slate-950/60 px-4 py-3 text-xs text-slate-400">
        Row-level claim details were not recorded for this earlier run. Runs ingested after the row-inspector update automatically store inspectable <span className="text-slate-200">Quarantined Rows</span> and <span className="text-slate-200">Loaded Rows</span> tables.
      </div>
    );
  }

  return (
    <div className="mt-5 border-t border-slate-800/80 pt-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <Table2 className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Synthetic Claim Row Inspector (Non-PHI)</span>
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Rules checked on every row:{" "}
            <code className="tabular-mono text-amber-200">seen_ids</code> (idempotency duplicate),{" "}
            <code className="tabular-mono text-fuchsia-200">VALID_CDT_CODES</code> (procedure code allowlist),{" "}
            <code className="tabular-mono text-rose-200">billed_amount &lt;= 0</code> (positive charge guard).
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2" role="tablist" aria-label="Claim row tables">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "quarantined"}
            onClick={() => setActiveTab("quarantined")}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              activeTab === "quarantined"
                ? "border-amber-400/55 bg-amber-400/18 text-amber-100"
                : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-600 hover:text-white"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>Quarantined Rows</span>
            <span className="tabular-mono rounded-full bg-slate-950/70 px-1.5 py-0.5 text-[11px]">
              {quarantinedRows.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "loaded"}
            onClick={() => setActiveTab("loaded")}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              activeTab === "loaded"
                ? "border-emerald-400/55 bg-emerald-400/18 text-emerald-100"
                : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-600 hover:text-white"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            <span>Loaded Rows</span>
            <span className="tabular-mono rounded-full bg-slate-950/70 px-1.5 py-0.5 text-[11px]">
              {loadedRows.length}
            </span>
          </button>
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-emerald-400/25 bg-emerald-400/8 px-3.5 py-3 text-xs text-emerald-200">
          {activeTab === "quarantined"
            ? "Zero quarantined rows in this run — every synthetic claim passed all three ETL validation rules."
            : "No loaded rows stored for this run."}
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={captionId}
          className="claim-table-wrapper mt-3 rounded-2xl border border-slate-800/90 bg-slate-950/90"
        >
          <table className="claim-table text-left text-xs">
            <caption id={captionId} className="visually-hidden">
              {activeTab === "quarantined"
                ? `Quarantined synthetic claim rows for ${run.pipeline_name}`
                : `Loaded synthetic claim rows for ${run.pipeline_name}`}
            </caption>
            <thead className="bg-slate-900/95 text-[11px] uppercase tracking-wider text-slate-300">
              <tr>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5">
                  Claim ID
                </th>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5 text-right">
                  Row #
                </th>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5">
                  Service Date
                </th>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5">
                  CDT Code
                </th>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5 text-right">
                  Billed Amt
                </th>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5">
                  Region
                </th>
                <th scope="col" className="border-b border-slate-800 px-3 py-2.5">
                  {activeTab === "quarantined" ? "Rule Triggered & Reason" : "Validation Status"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {visibleRows.map((item, idx) => {
                const isBadCdt = !item.cdt_code;
                const isBadAmount = item.billed_amount <= 0;
                const badges = activeTab === "quarantined" ? getRuleBadges(item) : [];

                return (
                  <tr
                    key={`${run.id}-${activeTab}-${item.row}-${item.claim_id}-${idx}`}
                    className="hover:bg-slate-900/55"
                  >
                    <th
                      scope="row"
                      className="tabular-mono whitespace-nowrap px-3 py-2.5 font-semibold text-slate-100"
                    >
                      {item.claim_id}
                    </th>
                    <td
                      data-label="Row #"
                      className="tabular-mono whitespace-nowrap px-3 py-2.5 text-right text-slate-300"
                    >
                      #{item.row}
                    </td>
                    <td
                      data-label="Service Date"
                      className="tabular-mono whitespace-nowrap px-3 py-2.5 text-slate-300"
                    >
                      {item.service_date}
                    </td>
                    <td data-label="CDT Code" className="tabular-mono whitespace-nowrap px-3 py-2.5">
                      {isBadCdt ? (
                        <span className="rounded-md border border-fuchsia-400/50 bg-fuchsia-400/15 px-1.5 py-0.5 text-[11px] font-semibold text-fuchsia-200">
                          NULL
                        </span>
                      ) : (
                        <span className="text-cyan-200">{item.cdt_code}</span>
                      )}
                    </td>
                    <td
                      data-label="Billed Amt"
                      className={`tabular-mono whitespace-nowrap px-3 py-2.5 text-right font-semibold ${
                        isBadAmount ? "text-rose-300" : "text-slate-100"
                      }`}
                    >
                      {formatUsd(item.billed_amount)}
                    </td>
                    <td
                      data-label="Region"
                      className="tabular-mono whitespace-nowrap px-3 py-2.5 text-slate-300"
                    >
                      {item.provider_region}
                    </td>
                    <td data-label={activeTab === "quarantined" ? "Rule" : "Status"} className="px-3 py-2.5">
                      {activeTab === "quarantined" ? (
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap gap-1.5">
                            {badges.map((b) => (
                              <span
                                key={b.label}
                                className={`tabular-mono inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${b.className}`}
                              >
                                {b.label}
                              </span>
                            ))}
                          </div>
                          {item.reasons?.length > 0 && (
                            <span className="text-[11px] text-slate-300">
                              {item.reasons.join("; ")}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-400/12 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Passed all 3 checks
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "loaded" && run.rows_loaded > loadedRows.length && (
        <p className="mt-2 text-[11px] text-slate-400">
          Showing {loadedRows.length} representative loaded rows out of {run.rows_loaded} total loaded claims.
        </p>
      )}
    </div>
  );
}

export function PipelineDeck({
  deck,
  onRefresh,
  onReviewRun,
  onBrainstormRun,
}: PipelineDeckProps) {
  const runs = deck?.runs ?? [];
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    if (runs[0]) initial.add(runs[0].id);
    return initial;
  });
  const [notesDrafts, setNotesDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleReviewSubmit = async (run: PipelineRun) => {
    setBusyId(run.id);
    try {
      const note =
        notesDrafts[run.id] !== undefined
          ? notesDrafts[run.id]
          : run.review_notes || "";
      await onReviewRun(run.id, note);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-labelledby="pipeline-deck-heading"
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-28 pt-4 sm:px-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            id="pipeline-deck-heading"
            className="font-display text-xl font-bold tracking-tight text-slate-50 sm:text-2xl"
          >
            Pipeline Deck
          </h1>
          <p className="mt-0.5 text-sm text-slate-300">
            Monitor scheduled weekly/monthly ETL runs, inspect individual loaded and quarantined synthetic claim rows, and earn +150 XP per review.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <button
            type="button"
            onClick={onBrainstormRun}
            disabled={runs.length === 0}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-cyan-400/45 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/25 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Brainstorm Latest Log</span>
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try {
                await onRefresh();
              } finally {
                setRefreshing(false);
              }
            }}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-cyan-300 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Total Runs
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-white">
            {deck?.total_runs ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">Logged via webhook</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Clean Load Rate
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-emerald-300">
            {deck ? `${deck.clean_load_rate.toFixed(1)}%` : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-400">Validated rows / extracted</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Anomalies Caught
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-amber-300">
            {deck?.total_anomalies ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">Quarantined before load</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Unreviewed Runs
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-cyan-300">
            {deck?.unreviewed_runs ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">+150 XP per review</p>
        </div>
      </div>

      {/* Webhook Trigger Quick Command Card */}
      <div className="glass-panel flex flex-col gap-2 rounded-2xl border border-cyan-400/25 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          <div className="text-xs text-slate-200">
            <span className="font-semibold text-white">Live Webhook Hook:</span> Running{" "}
            <code className="tabular-mono rounded bg-slate-950 px-1.5 py-0.5 text-cyan-200">
              python automation/weekly_etl.py
            </code>{" "}
            validates 50 synthetic non-PHI records, saves loaded/quarantined CSVs, and sends row-level audit tables + a{" "}
            <span className="text-cyan-200">+150 XP</span> Review Orb to DriftOS.
          </div>
        </div>
      </div>

      {/* Run Feed */}
      {runs.length === 0 ? (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <Database className="mx-auto h-8 w-8 text-cyan-300" aria-hidden="true" />
          <p className="font-display mt-3 text-base font-semibold text-white">
            No ETL runs ingested yet
          </p>
          <p className="mt-1 text-sm text-slate-300">
            Run <code className="tabular-mono text-cyan-200">automation/weekly_etl.py</code> to post your first scheduled run.
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {runs.map((run) => {
            const meta = STATUS_META[run.run_status] || STATUS_META.WARNING;
            const StatusIcon = meta.icon;
            const isExpanded = expandedIds.has(run.id) || !run.reviewed;
            const loadPct =
              run.rows_extracted > 0
                ? Math.round((run.rows_loaded / run.rows_extracted) * 100)
                : 100;
            const draftValue =
              notesDrafts[run.id] !== undefined
                ? notesDrafts[run.id]
                : run.review_notes || "";
            const noteInputId = `pipeline-review-${run.id}`;

            return (
              <li
                key={run.id}
                className={`glass-panel overflow-hidden rounded-3xl transition-colors ${
                  !run.reviewed ? "border-cyan-400/45 shadow-[0_0_28px_rgba(34,211,238,0.1)]" : ""
                }`}
              >
                {/* Run Summary Row */}
                <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                      >
                        <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{meta.label}</span>
                      </span>

                      <h2 className="font-display text-base font-bold text-white">
                        {run.pipeline_name}
                      </h2>

                      {run.reviewed ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/12 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Reviewed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/45 bg-cyan-400/18 px-2 py-0.5 text-[11px] font-semibold text-cyan-100">
                          Needs Review (+150 XP)
                        </span>
                      )}
                    </div>

                    <div className="tabular-mono flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                      <span>Extracted: {run.rows_extracted}</span>
                      <span className="text-emerald-300">Loaded: {run.rows_loaded}</span>
                      <span className={run.rows_quarantined > 0 ? "text-amber-300" : "text-slate-400"}>
                        Quarantined: {run.rows_quarantined}
                      </span>
                      <span className="text-slate-400">
                        Ran {formatRelativeTime(run.ran_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Load ratio bar */}
                    <div className="hidden w-28 sm:block">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Clean</span>
                        <span className="tabular-mono font-semibold text-slate-100">
                          {loadPct}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            run.rows_quarantined > 0 ? "bg-amber-400" : "bg-emerald-400"
                          }`}
                          style={{ width: `${loadPct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(run.id)}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? "Collapse run details" : "Expand run details"}
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
                    >
                      <span>{isExpanded ? "Hide" : "Details"}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expandable Details, Row-Level Inspector & Review Form */}
                {isExpanded && (
                  <div className="border-t border-slate-800/90 bg-slate-950/50 px-5 py-4">
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      {/* Anomalies List */}
                      <div>
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                          <span>Data Quality &amp; Quarantined Anomalies</span>
                        </h3>
                        {run.anomalies.length === 0 ? (
                          <p className="mt-2.5 rounded-xl border border-emerald-400/25 bg-emerald-400/8 px-3.5 py-2.5 text-xs text-emerald-200">
                            All extracted rows passed schema, duplicate-ID, and range validation with zero quarantined records.
                          </p>
                        ) : (
                          <ul className="mt-2.5 space-y-2">
                            {run.anomalies.map((anomaly, idx) => (
                              <li
                                key={`${run.id}-a-${idx}`}
                                className="tabular-mono flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3 py-2 text-xs text-amber-100"
                              >
                                <AlertTriangle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
                                  aria-hidden="true"
                                />
                                <span>{anomaly}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Human-in-the-Loop Reflection */}
                      <div>
                        <label
                          htmlFor={noteInputId}
                          className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
                        >
                          Human-in-the-Loop Review — What broke or drifted?
                        </label>
                        <textarea
                          id={noteInputId}
                          rows={3}
                          value={draftValue}
                          onChange={(e) =>
                            setNotesDrafts((prev) => ({
                              ...prev,
                              [run.id]: e.target.value,
                            }))
                          }
                          placeholder="Log what the validation guard caught, whether idempotency held, or a rule to tighten next week..."
                          className="mt-2 w-full rounded-2xl border border-slate-700/85 bg-slate-950/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-400"
                        />
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="tabular-mono text-[11px] text-slate-400">
                            {run.run_key ? `Idempotency key: ${run.run_key}` : `Run #${run.id}`}
                          </span>
                          <button
                            type="button"
                            disabled={busyId === run.id}
                            onClick={() => handleReviewSubmit(run)}
                            className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                              run.reviewed
                                ? "border-slate-600 bg-slate-800/80 text-slate-100 hover:bg-slate-700"
                                : "border-emerald-300/50 bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/30"
                            }`}
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {busyId === run.id
                                ? "Saving..."
                                : run.reviewed
                                  ? "Update Review Notes"
                                  : "Mark Reviewed (+150 XP)"}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Row-Level Claim Inspector */}
                    <ClaimRowsInspector run={run} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
