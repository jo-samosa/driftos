import { useId, useMemo, useState, type FormEvent } from "react";
import {
  Copy,
  Download,
  Orbit,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatRelativeTime, getTrackMeta, TRACK_LIST } from "../lib/tracks";
import type {
  Memory,
  MemorySynthesizeResponse,
  ProposedQuest,
  TrackType,
} from "../types/driftos";

interface MemoryVaultProps {
  memories: Memory[];
  aiEnabled: boolean;
  onCreateMemory: (content: string, pinned: boolean, track?: TrackType) => Promise<void>;
  onTogglePin: (memory: Memory) => Promise<void>;
  onDeleteMemory: (memory: Memory) => Promise<void>;
  onConvertToOrb: (memory: Memory) => Promise<void>;
  onSynthesize: () => Promise<MemorySynthesizeResponse>;
  onSpawnProposedQuest: (quest: ProposedQuest) => Promise<void>;
  onCopySuccess: (message: string) => void;
}

export function MemoryVault({
  memories,
  aiEnabled,
  onCreateMemory,
  onTogglePin,
  onDeleteMemory,
  onConvertToOrb,
  onSynthesize,
  onSpawnProposedQuest,
  onCopySuccess,
}: MemoryVaultProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [trackFilter, setTrackFilter] = useState<TrackType | "all">("all");
  const [composerText, setComposerText] = useState("");
  const [composerTrack, setComposerTrack] = useState<TrackType | "auto">("auto");
  const [composerPinned, setComposerPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [synthesizing, setSynthesizing] = useState(false);
  const [synthesisResult, setSynthesisResult] = useState<MemorySynthesizeResponse | null>(null);
  const [busyMemoryId, setBusyMemoryId] = useState<number | null>(null);
  const [spawnedTitles, setSpawnedTitles] = useState<Set<string>>(new Set());

  const composerId = useId();
  const trackId = useId();
  const searchId = useId();

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((mem) => {
      if (pinnedOnly && !mem.pinned) return false;
      if (trackFilter !== "all" && mem.track !== trackFilter) return false;
      if (!q) return true;
      return (
        mem.content.toLowerCase().includes(q) ||
        mem.tags.toLowerCase().includes(q) ||
        (mem.ai_summary || "").toLowerCase().includes(q)
      );
    });
  }, [memories, pinnedOnly, trackFilter, searchQuery]);

  const handleComposeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!composerText.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreateMemory(
        composerText.trim(),
        composerPinned,
        composerTrack === "auto" ? undefined : composerTrack,
      );
      setComposerText("");
      setComposerPinned(false);
      setComposerTrack("auto");
    } finally {
      setSubmitting(false);
    }
  };

  const buildMarkdownSnapshot = () => {
    const lines = [
      "# DriftOS Memory Vault Snapshot",
      `Generated: ${new Date().toISOString()}`,
      "",
      ...memories.map((mem) => {
        const trackMeta = getTrackMeta(mem.track);
        const tagLine = mem.tags
          ? mem.tags
              .split(",")
              .map((t) => `#${t.trim()}`)
              .join(" ")
          : "";
        return [
          `## ${mem.pinned ? "[Pinned] " : ""}${trackMeta.label} (${formatRelativeTime(mem.created_at)})`,
          mem.ai_summary ? `> ${mem.ai_summary}` : "",
          mem.content,
          tagLine ? `Tags: ${tagLine}` : "",
          "",
        ]
          .filter(Boolean)
          .join("\n");
      }),
    ];
    return lines.join("\n");
  };

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownSnapshot();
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
    onCopySuccess("Memory Vault Markdown copied for NotebookLM!");
  };

  const handleDownloadMarkdown = () => {
    const md = buildMarkdownSnapshot();
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `driftos-memory-vault-${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    URL.revokeObjectURL(url);
    onCopySuccess("Downloaded NotebookLM Markdown snapshot.");
  };

  const handleSynthesize = async () => {
    setSynthesizing(true);
    try {
      const result = await onSynthesize();
      setSynthesisResult(result);
    } catch {
      // handled upstream via toast
    } finally {
      setSynthesizing(false);
    }
  };

  return (
    <section
      aria-labelledby="memory-vault-heading"
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-28 pt-4 sm:px-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 id="memory-vault-heading" className="font-display text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
            Memory Vault
          </h1>
          <p className="mt-0.5 text-sm text-slate-300">
            Every half-baked idea, SQL trade-off, link, and reflection is retained, auto-tagged, and ready to become a floating quest.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
          <button
            type="button"
            disabled={synthesizing}
            onClick={handleSynthesize}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-pink-400/45 bg-pink-400/16 px-3.5 py-2 text-xs font-semibold text-pink-100 hover:bg-pink-400/26 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-pink-300" aria-hidden="true" />
            <span>
              {synthesizing
                ? "Synthesizing..."
                : aiEnabled
                  ? "Synthesize with Gemini"
                  : "Synthesize Quests"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
          >
            <Copy className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Copy Markdown</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
          >
            <Download className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            <span>Export .md</span>
          </button>
        </div>
      </div>

      {/* Rich Capture Composer */}
      <form
        onSubmit={handleComposeSubmit}
        className="glass-panel rounded-3xl p-4 sm:p-5"
      >
        <label htmlFor={composerId} className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
          Drop a thought, architecture decision, or weekend widget idea
        </label>
        <textarea
          id={composerId}
          rows={3}
          value={composerText}
          onChange={(e) => setComposerText(e.target.value)}
          placeholder="Type anything — include #hashtags if you want custom tags. DriftOS auto-tags and summarizes it for future brainstorming..."
          className="mt-2 w-full rounded-2xl border border-slate-700/80 bg-slate-950/85 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-400"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor={trackId} className="text-xs text-slate-300">
              Track:
            </label>
            <select
              id={trackId}
              value={composerTrack}
              onChange={(e) => setComposerTrack(e.target.value as TrackType | "auto")}
              className="min-h-9 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
            >
              <option value="auto">Auto-detect track</option>
              {TRACK_LIST.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-pressed={composerPinned}
              onClick={() => setComposerPinned((prev) => !prev)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                composerPinned
                  ? "border-amber-400/50 bg-amber-400/18 text-amber-200"
                  : "border-slate-700 bg-slate-900/75 text-slate-300 hover:border-slate-500 hover:text-white"
              }`}
            >
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{composerPinned ? "Pinned" : "Pin note"}</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={!composerText.trim() || submitting}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-300/45 bg-cyan-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/30 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? "Storing..." : "Store in Vault"}</span>
          </button>
        </div>
      </form>

      {/* Synthesis Panel */}
      {synthesisResult && (
        <div className="glass-panel-strong rounded-3xl border border-pink-400/35 p-5 shadow-[0_12px_40px_rgba(244,114,182,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-pink-300" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">
                Synthesized Micro-Quests
              </h2>
              <span className="rounded-full border border-pink-400/35 bg-pink-400/14 px-2.5 py-0.5 text-[11px] font-medium text-pink-200">
                {synthesisResult.engine === "gemini" ? "Gemini Synthesis" : "Instant Pattern Engine"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSynthesisResult(null)}
              className="text-xs font-medium text-slate-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>

          <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
            {synthesisResult.summary}
          </p>

          <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            {synthesisResult.proposals.map((quest) => {
              const track = getTrackMeta(quest.track);
              const Icon = track.icon;
              const alreadySpawned = spawnedTitles.has(quest.title);
              return (
                <li
                  key={quest.title}
                  className="flex flex-col justify-between rounded-2xl border border-slate-700/80 bg-slate-950/75 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${track.badgeBgClass} ${track.textClass}`}
                      >
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {track.shortLabel}
                      </span>
                      <span className="tabular-mono text-xs font-semibold text-emerald-300">
                        +{quest.xp_reward} XP · {quest.effort_mins}m
                      </span>
                    </div>
                    <h3 className="font-display mt-2.5 text-sm font-semibold text-slate-100">
                      {quest.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {quest.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={alreadySpawned}
                    onClick={async () => {
                      await onSpawnProposedQuest(quest);
                      setSpawnedTitles((prev) => new Set(prev).add(quest.title));
                    }}
                    className="mt-3.5 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/25 disabled:border-emerald-400/35 disabled:bg-emerald-400/15 disabled:text-emerald-200"
                  >
                    <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{alreadySpawned ? "Spawned on Canvas" : "Spawn Floating Orb"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Search & Filter Strip */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <label htmlFor={searchId} className="visually-hidden">
            Search memories by keyword or tag
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id={searchId}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, #tags, summaries..."
            className="min-h-10 w-full rounded-xl border border-slate-700/80 bg-slate-900/80 pl-10 pr-3.5 text-sm text-slate-100 placeholder:text-slate-400"
          />
        </div>

        <div className="pill-scroller items-center gap-2">
          <button
            type="button"
            aria-pressed={pinnedOnly}
            onClick={() => setPinnedOnly((prev) => !prev)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              pinnedOnly
                ? "border-amber-400/55 bg-amber-400/18 text-amber-100"
                : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
            }`}
          >
            <Pin className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>Pinned Only</span>
          </button>

          <button
            type="button"
            aria-pressed={trackFilter === "all"}
            onClick={() => setTrackFilter("all")}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              trackFilter === "all"
                ? "border-cyan-400/55 bg-cyan-400/18 text-white"
                : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  active
                    ? `${t.borderClass} ${t.badgeBgClass} text-white`
                    : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${t.textClass}`} aria-hidden="true" />
                <span>{t.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Memory Feed */}
      {filteredMemories.length === 0 ? (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <p className="font-display text-base font-semibold text-slate-100">
            No matching memories yet
          </p>
          <p className="mt-1 text-sm text-slate-300">
            Capture a note above or clear your search filter to see your full assistant log.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredMemories.map((mem) => {
            const track = getTrackMeta(mem.track);
            const Icon = track.icon;
            const tagList = mem.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            const isBusy = busyMemoryId === mem.id;

            return (
              <li
                key={mem.id}
                className={`group glass-panel flex flex-col justify-between rounded-3xl p-5 transition-colors hover:border-slate-600 ${
                  mem.pinned ? "border-amber-400/35" : ""
                }`}
              >
                <div>
                  {/* Card meta header */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-0.5 text-xs font-semibold ${track.badgeBgClass} ${track.textClass}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{track.label}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-mono text-xs text-slate-400">
                        {formatRelativeTime(mem.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onTogglePin(mem)}
                        aria-pressed={mem.pinned}
                        aria-label={mem.pinned ? "Unpin memory" : "Pin memory"}
                        className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border ${
                          mem.pinned
                            ? "border-amber-400/50 bg-amber-400/18 text-amber-200"
                            : "border-slate-700/80 bg-slate-900/70 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* AI 1-line synthesis */}
                  {mem.ai_summary && (
                    <p className="font-display mt-3 text-sm font-semibold leading-snug text-slate-100">
                      {mem.ai_summary}
                    </p>
                  )}

                  {/* Raw note */}
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                    {mem.content}
                  </p>

                  {/* Tags */}
                  {tagList.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {tagList.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSearchQuery(tag)}
                          className="tabular-mono rounded-md border border-slate-700/80 bg-slate-950/75 px-2 py-0.5 text-[11px] text-slate-300 hover:border-cyan-400/45 hover:text-cyan-200"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="reveal-actions mt-4 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyMemoryId(mem.id);
                      try {
                        await onConvertToOrb(mem);
                      } finally {
                        setBusyMemoryId(null);
                      }
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-400/14 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/24 disabled:opacity-50"
                  >
                    <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Turn into Floating Orb</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteMemory(mem)}
                    aria-label="Delete memory"
                    className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-400 hover:border-rose-400/50 hover:bg-rose-500/12 hover:text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
