import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  History,
  Rocket,
  TrendingUp,
  Workflow,
} from "lucide-react";
import { QuestGuideModal } from "../components/QuestGuideModal";
import { formatRelativeTime, getTrackMeta, TRACK_LIST } from "../lib/tracks";
import type {
  Orb,
  Profile,
  TimelineEvent,
  TimelinePoint,
  TimelineResponse,
  TrackType,
} from "../types/driftos";

interface TimelineProps {
  timeline: TimelineResponse | null;
  profile: Profile | null;
  cloudPersistence: boolean;
  onBrainstormOrb: (orb: Orb) => void;
  onCopySuccess: (message: string) => void;
}

const KIND_META: Record<
  TimelineEvent["kind"],
  { label: string; icon: typeof CheckCircle2; badgeClass: string }
> = {
  orb_completed: {
    label: "Orb Completed",
    icon: CheckCircle2,
    badgeClass: "border-emerald-400/40 bg-emerald-400/14 text-emerald-200",
  },
  pipeline_reviewed: {
    label: "ETL Reviewed",
    icon: Workflow,
    badgeClass: "border-cyan-400/40 bg-cyan-400/14 text-cyan-200",
  },
  idea_shipped: {
    label: "Shipped",
    icon: Rocket,
    badgeClass: "border-violet-400/40 bg-violet-400/14 text-violet-200",
  },
};

function formatDateBucket(isoString: string): string {
  const dt = new Date(isoString);
  const now = new Date();
  const diffDays = Math.floor(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime()) /
      86400000,
  );
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return dt.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function XpTrajectoryVisual({ series }: { series: TimelinePoint[] }) {
  if (series.length === 0) return null;

  const width = 620;
  const height = 148;
  const padX = 36;
  const padTop = 24;
  const padBottom = 30;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const maxXp = Math.max(100, ...series.map((p) => p.cumulative_xp));
  const points = series.map((pt, i) => {
    const x =
      series.length === 1
        ? padX + innerW / 2
        : padX + (i / (series.length - 1)) * innerW;
    const y = padTop + innerH - (pt.cumulative_xp / maxXp) * innerH;
    return { ...pt, x, y };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
      : "";

  return (
    <figure className="glass-panel rounded-3xl p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-white">
            Live XP Trajectory
          </h2>
        </div>
        <span className="tabular-mono text-xs text-emerald-300">
          {series[series.length - 1].cumulative_xp} XP logged across {series.length} milestones
        </span>
      </div>

      <svg
        role="img"
        aria-label={`Cumulative XP progression across ${series.length} completed milestones reaching ${series[series.length - 1].cumulative_xp} XP`}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
      >
        <defs>
          <linearGradient id="xpAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#34D399" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="xpStrokeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="55%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#A78BFA" />
          </linearGradient>
        </defs>

        {/* Subtle horizontal reference lines */}
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + innerH * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#334155"
                strokeOpacity="0.4"
                strokeDasharray="3 4"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fill="#94A3B8"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {Math.round(maxXp * ratio)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#xpAreaGrad)" />}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="url(#xpStrokeGrad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((pt, idx) => {
          const meta = getTrackMeta(pt.track);
          const isLast = idx === points.length - 1;
          return (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isLast ? 7 : 4.5}
                fill={meta.hex}
                fillOpacity="0.22"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isLast ? 4 : 3}
                fill={meta.hex}
                stroke="#090B10"
                strokeWidth="1.5"
              />
              {isLast && (
                <text
                  x={pt.x}
                  y={pt.y - 10}
                  textAnchor="middle"
                  fill="#F1F5F9"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  +{pt.xp_delta} XP
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-center text-[11px] text-slate-400">
        Updates live every time you complete a quest orb, review an ETL run, or ship an idea.
      </figcaption>
    </figure>
  );
}

export function Timeline({
  timeline,
  profile,
  cloudPersistence,
  onBrainstormOrb,
  onCopySuccess,
}: TimelineProps) {
  const [kindFilter, setKindFilter] = useState<TimelineEvent["kind"] | "all">("all");
  const [trackFilter, setTrackFilter] = useState<TrackType | "all">("all");
  const [guideOrb, setGuideOrb] = useState<Orb | null>(null);

  const events = timeline?.events ?? [];

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (kindFilter !== "all" && ev.kind !== kindFilter) return false;
      if (trackFilter !== "all" && ev.track !== trackFilter) return false;
      return true;
    });
  }, [events, kindFilter, trackFilter]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ dateLabel: string; items: TimelineEvent[] }> = [];
    for (const ev of filteredEvents) {
      const label = formatDateBucket(ev.completed_at);
      const existing = groups.find((g) => g.dateLabel === label);
      if (existing) {
        existing.items.push(ev);
      } else {
        groups.push({ dateLabel: label, items: [ev] });
      }
    }
    return groups;
  }, [filteredEvents]);

  const buildProgressMarkdown = () => {
    const nowIso = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
    const lines = [
      "# DriftOS — Completed Progress Log",
      "",
      `> Exported from DriftOS Observatory · ${nowIso}`,
      "",
      "## Overview",
      "",
      "| Metric | Value |",
      "| --- | ---: |",
      `| Current Level | **Level ${profile?.level ?? 1}** |`,
      `| Total XP | **${profile?.total_xp ?? timeline?.total_xp_logged ?? 0} XP** |`,
      `| Momentum Meter | **${profile?.momentum ?? 0}%** |`,
      `| Completed Milestones | **${timeline?.total_completed ?? 0}** |`,
      `| Quest Orbs Cleared | ${timeline?.orbs_completed ?? 0} |`,
      `| ETL Runs Reviewed | ${timeline?.pipelines_reviewed ?? 0} |`,
      `| Shipped Builds | ${timeline?.ideas_shipped ?? 0} |`,
      "",
      "## Completed Timeline (Newest First)",
      "",
    ];

    if (events.length === 0) {
      lines.push("_No completed milestones recorded yet._");
      return lines.join("\n") + "\n";
    }

    let currentDay = "";
    for (const ev of events) {
      const day = ev.completed_at.slice(0, 10);
      if (day !== currentDay) {
        currentDay = day;
        lines.push(`### ${day}`, "");
      }
      const trackMeta = getTrackMeta(ev.track);
      const kindMeta = KIND_META[ev.kind];
      const bits = [kindMeta.label, trackMeta.shortLabel, `+${ev.xp_earned} XP`];
      if (ev.effort_mins) bits.push(`${ev.effort_mins}m`);
      lines.push(`- **${ev.title}** (\`${bits.join(" · ")}\`)`);
      if (ev.subtitle) lines.push(`  - ${ev.subtitle}`);
      if (ev.linked_url) lines.push(`  - Proof: ${ev.linked_url}`);
    }
    lines.push("");
    return lines.join("\n");
  };

  const handleCopyMarkdown = async () => {
    const md = buildProgressMarkdown();
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const el = document.createElement("textarea");
      el.value = md;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    onCopySuccess("Progress Log Markdown copied for GitHub or NotebookLM!");
  };

  const handleDownloadMarkdown = () => {
    const md = buildProgressMarkdown();
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `PROGRESS_LOG-${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    URL.revokeObjectURL(url);
    onCopySuccess("Downloaded PROGRESS_LOG Markdown snapshot.");
  };

  return (
    <section
      aria-labelledby="timeline-heading"
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-28 pt-4 sm:px-6"
    >
      {/* Header + 1-Click Markdown Export */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1
              id="timeline-heading"
              className="font-display text-xl font-bold tracking-tight text-slate-50 sm:text-2xl"
            >
              Completed Log &amp; Timeline
            </h1>
            {cloudPersistence && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                <Cloud className="h-3 w-3" aria-hidden="true" />
                Firestore + GitHub Sync
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-slate-300">
            Every completed orb, reviewed ETL run, and shipped build is persisted in the cloud and synced daily to <code className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-cyan-200">PROGRESS_LOG.md</code> on GitHub.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-100 hover:border-cyan-400/50 hover:text-white"
          >
            <Copy className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Copy Markdown</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-400/14 px-3.5 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-400/22"
          >
            <Download className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            <span>Download .md</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Total Completed
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-white">
            {timeline?.total_completed ?? 0}
          </p>
          <p className="mt-1 text-xs text-emerald-300">
            {timeline?.total_xp_logged ?? 0} XP logged
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Orbs Cleared
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-emerald-300">
            {timeline?.orbs_completed ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">Quest bubbles finished</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            ETL Runs Reviewed
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-cyan-300">
            {timeline?.pipelines_reviewed ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">Data quality audits</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
            Shipped Builds
          </p>
          <p className="tabular-mono mt-2 text-2xl font-bold text-violet-300">
            {timeline?.ideas_shipped ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">Milestones &amp; widgets</p>
        </div>
      </div>

      {/* Live Cumulative XP Trajectory Chart */}
      {timeline && timeline.xp_series.length > 0 && (
        <XpTrajectoryVisual series={timeline.xp_series} />
      )}

      {/* Filter Pills */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="pill-scroller items-center gap-2">
          {(
            [
              { id: "all", label: "All Milestones" },
              { id: "orb_completed", label: "Orbs" },
              { id: "pipeline_reviewed", label: "Pipelines" },
              { id: "idea_shipped", label: "Shipped Ideas" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={kindFilter === item.id}
              onClick={() => setKindFilter(item.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                kindFilter === item.id
                  ? "border-cyan-400/55 bg-cyan-400/18 text-white"
                  : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="pill-scroller items-center gap-1.5">
          <button
            type="button"
            aria-pressed={trackFilter === "all"}
            onClick={() => setTrackFilter("all")}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${
              trackFilter === "all"
                ? "border-emerald-400/55 bg-emerald-400/16 text-emerald-100"
                : "border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white"
            }`}
          >
            All Tracks
          </button>
          {TRACK_LIST.map((t) => {
            const Icon = t.icon;
            const active = trackFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTrackFilter(t.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  active
                    ? `${t.borderClass} ${t.badgeBgClass} text-white`
                    : "border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white"
                }`}
              >
                <Icon className={`h-3 w-3 ${t.textClass}`} aria-hidden="true" />
                <span>{t.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Glowing Vertical Constellation Timeline */}
      {groupedByDate.length === 0 ? (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <History className="mx-auto h-8 w-8 text-cyan-300" aria-hidden="true" />
          <p className="font-display mt-3 text-base font-semibold text-white">
            No completed milestones match this filter yet
          </p>
          <p className="mt-1 text-sm text-slate-300">
            Complete an orb on Drift Canvas, review a pipeline run, or ship an idea to watch your live timeline grow.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDate.map((group) => (
            <div key={group.dateLabel} className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="tabular-mono rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-1 text-xs font-semibold text-slate-200">
                  {group.dateLabel}
                </span>
                <div className="h-px flex-1 bg-gradient-to-r from-slate-700/70 to-transparent" />
              </div>

              <ol className="relative space-y-4 pl-6 sm:pl-8">
                {/* Glowing vertical spine */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3 bottom-3 left-[1.1rem] w-0.5 bg-gradient-to-b from-cyan-400/55 via-emerald-400/45 to-violet-400/20 sm:left-[1.35rem]"
                />

                {group.items.map((ev, idx) => {
                  const track = getTrackMeta(ev.track);
                  const TrackIcon = track.icon;
                  const kind = KIND_META[ev.kind];
                  const KindIcon = kind.icon;

                  return (
                    <motion.li
                      key={ev.event_id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(idx * 0.04, 0.25) }}
                      className="relative pl-6 sm:pl-7"
                    >
                      {/* Seamless Glowing Orb Node Sitting Right on the Timeline Spine */}
                      <span
                        aria-hidden="true"
                        className="absolute top-3.5 -left-[1.45rem] flex h-10 w-10 items-center justify-center sm:-left-[1.55rem]"
                      >
                        <img
                          src={track.orbImage}
                          alt=""
                          style={{ filter: `drop-shadow(0 0 8px ${track.hex}66)` }}
                          className="h-9 w-9 object-contain"
                        />
                      </span>

                      <div className="glass-panel rounded-2xl p-4 transition-colors hover:border-slate-600">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${kind.badgeClass}`}
                            >
                              <KindIcon className="h-3 w-3" aria-hidden="true" />
                              {kind.label}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[11px] font-medium ${track.badgeBgClass} ${track.textClass}`}
                            >
                              <TrackIcon className="h-3 w-3" aria-hidden="true" />
                              {track.shortLabel}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-xs">
                            <span className="tabular-mono rounded-full border border-emerald-400/35 bg-emerald-400/12 px-2 py-0.5 font-semibold text-emerald-200">
                              +{ev.xp_earned} XP
                            </span>
                            <span className="tabular-mono text-[11px] text-slate-400">
                              {formatRelativeTime(ev.completed_at)}
                            </span>
                          </div>
                        </div>

                        <h3 className="font-display mt-2 text-sm font-bold text-white sm:text-base">
                          {ev.title}
                        </h3>

                        <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">
                          {ev.subtitle}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                          {ev.effort_mins && (
                            <span className="tabular-mono inline-flex items-center gap-1 text-slate-400">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {ev.effort_mins} min
                            </span>
                          )}

                          {ev.orb && (
                            <button
                              type="button"
                              onClick={() => setGuideOrb(ev.orb)}
                              className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:text-cyan-200 hover:underline"
                            >
                              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Read quest guide →</span>
                            </button>
                          )}

                          {ev.linked_url && (
                            <a
                              href={ev.linked_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-emerald-300 hover:underline"
                            >
                              <span>View proof link</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </div>
                    </motion.li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      )}

      {/* Re-read any completed orb's step-by-step guide */}
      <QuestGuideModal
        orb={guideOrb}
        onClose={() => setGuideOrb(null)}
        onComplete={async () => {
          setGuideOrb(null);
        }}
        onBrainstorm={onBrainstormOrb}
      />
    </section>
  );
}
