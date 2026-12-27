import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { getTrackMeta } from "../lib/tracks";
import type { Memory, Orb, PipelineRun, Profile } from "../types/driftos";

interface HyperwidgetProps {
  profile: Profile | null;
  activeOrb: Orb | null;
  memories: Memory[];
  latestRun: PipelineRun | null;
  expanded: boolean;
  includeEtlLog: boolean;
  onToggleExpanded: (next: boolean) => void;
  onToggleIncludeEtlLog: (next: boolean) => void;
  onClearActiveOrb: () => void;
  onSaveUrls: (geminiUrl: string, notebookUrl: string) => Promise<void>;
  onNotify: (message: string) => void;
}

export function Hyperwidget({
  profile,
  activeOrb,
  memories,
  latestRun,
  expanded,
  includeEtlLog,
  onToggleExpanded,
  onToggleIncludeEtlLog,
  onClearActiveOrb,
  onSaveUrls,
  onNotify,
}: HyperwidgetProps) {
  const [includeOrb, setIncludeOrb] = useState(true);
  const [includeMemories, setIncludeMemories] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [geminiDraft, setGeminiDraft] = useState(
    profile?.gemini_url || "https://gemini.google.com/app",
  );
  const [notebookDraft, setNotebookDraft] = useState(
    profile?.notebook_url || "https://notebooklm.google.com/",
  );
  const [savingUrls, setSavingUrls] = useState(false);

  const orbCheckId = useId();
  const memCheckId = useId();
  const etlCheckId = useId();
  const geminiInputId = useId();
  const notebookInputId = useId();

  useEffect(() => {
    if (profile) {
      setGeminiDraft(profile.gemini_url);
      setNotebookDraft(profile.notebook_url);
    }
  }, [profile]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onToggleExpanded(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, onToggleExpanded]);

  const topMemories = useMemo(() => {
    return [...memories]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned))
      .slice(0, 5);
  }, [memories]);

  const buildContextPack = (mode: "gemini" | "notebooklm") => {
    const sections: string[] = [];

    if (mode === "gemini") {
      sections.push(
        "You are my DriftOS technical skill-growth & architecture brainstorming partner (IT Analytics, Data Engineering, Web App/Widget Dev, AI Automations — strictly non-PHI).",
      );
    } else {
      sections.push(`# DriftOS Brainstorm Source Note (${new Date().toISOString().slice(0, 10)})`);
    }

    if (includeOrb && activeOrb) {
      const track = getTrackMeta(activeOrb.track);
      sections.push(
        [
          "## Active Focus Orb",
          `- **Quest:** ${activeOrb.title}`,
          `- **Track:** ${track.label} (${activeOrb.effort_mins}m · +${activeOrb.xp_reward} XP)`,
          activeOrb.description ? `- **Context:** ${activeOrb.description}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }

    if (includeMemories && topMemories.length > 0) {
      sections.push(
        [
          "## Recent & Pinned Memories",
          ...topMemories.map(
            (m) =>
              `- ${m.pinned ? "[Pinned] " : ""}${m.content}${m.tags ? ` (tags: ${m.tags})` : ""}`,
          ),
        ].join("\n"),
      );
    }

    if (includeEtlLog && latestRun) {
      const anomalyLines =
        latestRun.anomalies.length > 0
          ? latestRun.anomalies.map((a) => `  - ${a}`).join("\n")
          : "  - None (100% clean load)";
      sections.push(
        [
          "## Latest Automated ETL Pipeline Log",
          `- **Pipeline:** ${latestRun.pipeline_name} (${latestRun.run_status})`,
          `- **Counts:** ${latestRun.rows_extracted} extracted | ${latestRun.rows_loaded} loaded | ${latestRun.rows_quarantined} quarantined`,
          `- **Anomalies:**\n${anomalyLines}`,
          latestRun.review_notes ? `- **Review Notes:** ${latestRun.review_notes}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }

    if (mode === "gemini") {
      sections.push(
        "## Ask\nHelp me brainstorm the cleanest concrete next step, key engineering trade-offs, and a 15-minute micro-milestone I can ship next.",
      );
    }

    return sections.join("\n\n");
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
  };

  const handleLaunch = async (target: "gemini" | "notebooklm") => {
    const packed = buildContextPack(target);
    await copyToClipboard(packed);

    const url =
      target === "gemini"
        ? profile?.gemini_url || "https://gemini.google.com/app"
        : profile?.notebook_url || "https://notebooklm.google.com/";

    onNotify(
      target === "gemini"
        ? "Context copied! Opening Gemini in a new tab..."
        : "Source note copied! Opening NotebookLM in a new tab...",
    );

    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingUrls(true);
    try {
      await onSaveUrls(geminiDraft.trim(), notebookDraft.trim());
      setShowSettings(false);
    } finally {
      setSavingUrls(false);
    }
  };

  const previewText = useMemo(
    () => buildContextPack("gemini"),
    [includeOrb, includeMemories, includeEtlLog, activeOrb, topMemories, latestRun],
  );

  const hasContextLoaded = Boolean(activeOrb) || includeEtlLog;

  return (
    <aside
      aria-label="Brainstorm Hyperwidget"
      className="fixed right-4 bottom-5 z-40 flex flex-col items-end sm:right-6"
    >
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 12 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            style={{ transformOrigin: "bottom right" }}
            className="glass-panel-strong mb-3 w-[calc(100vw-2rem)] max-w-sm rounded-3xl p-4 shadow-[0_24px_70px_rgba(0,0,0,0.75),0_0_0_1px_rgba(34,211,238,0.2)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-700/70 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/25 to-pink-400/25 text-cyan-200">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-bold text-white">
                    Brainstorm Hyperwidget
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Packs context to clipboard & launches
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowSettings((prev) => !prev)}
                  aria-expanded={showSettings}
                  aria-label="Configure Gemini and NotebookLM URLs"
                  className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border ${
                    showSettings
                      ? "border-cyan-400/50 bg-cyan-400/18 text-cyan-200"
                      : "border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white"
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleExpanded(false)}
                  aria-label="Collapse Brainstorm Hyperwidget"
                  className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Settings Panel */}
            {showSettings ? (
              <form onSubmit={handleSaveSettings} className="mt-3 space-y-3">
                <div>
                  <label htmlFor={geminiInputId} className="block text-xs font-medium text-slate-200">
                    Gemini / Custom Gem URL
                  </label>
                  <input
                    id={geminiInputId}
                    type="url"
                    required
                    value={geminiDraft}
                    onChange={(e) => setGeminiDraft(e.target.value)}
                    placeholder="https://gemini.google.com/app"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor={notebookInputId} className="block text-xs font-medium text-slate-200">
                    NotebookLM Target URL
                  </label>
                  <input
                    id={notebookInputId}
                    type="url"
                    required
                    value={notebookDraft}
                    onChange={(e) => setNotebookDraft(e.target.value)}
                    placeholder="https://notebooklm.google.com/"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="min-h-8 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingUrls}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-400/20 px-3 py-1 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/30"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingUrls ? "Saving..." : "Save Links"}</span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Context Checkboxes */}
                <fieldset className="mt-3 space-y-2">
                  <legend className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Include in Context Pack
                  </legend>

                  <div className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
                    <label htmlFor={orbCheckId} className="flex flex-1 cursor-pointer items-start gap-2.5 text-xs">
                      <input
                        id={orbCheckId}
                        type="checkbox"
                        checked={includeOrb && Boolean(activeOrb)}
                        disabled={!activeOrb}
                        onChange={(e) => setIncludeOrb(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-cyan-400"
                      />
                      <span className="flex-1">
                        <span className="block font-medium text-slate-100">Active Orb</span>
                        <span className="mt-0.5 block line-clamp-1 text-[11px] text-slate-300">
                          {activeOrb ? activeOrb.title : "Click any orb → Brainstorm"}
                        </span>
                      </span>
                    </label>
                    {activeOrb && (
                      <button
                        type="button"
                        onClick={onClearActiveOrb}
                        aria-label="Clear active orb from Hyperwidget"
                        className="text-[11px] text-slate-400 hover:text-slate-200"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <label
                    htmlFor={memCheckId}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        id={memCheckId}
                        type="checkbox"
                        checked={includeMemories}
                        onChange={(e) => setIncludeMemories(e.target.checked)}
                        className="h-4 w-4 accent-cyan-400"
                      />
                      <span className="font-medium text-slate-100">Last 5 Memories</span>
                    </span>
                    <span className="tabular-mono text-[11px] text-slate-300">
                      {topMemories.length} ready
                    </span>
                  </label>

                  <label
                    htmlFor={etlCheckId}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        id={etlCheckId}
                        type="checkbox"
                        checked={includeEtlLog && Boolean(latestRun)}
                        disabled={!latestRun}
                        onChange={(e) => onToggleIncludeEtlLog(e.target.checked)}
                        className="h-4 w-4 accent-cyan-400"
                      />
                      <span className="font-medium text-slate-100">Latest ETL Log</span>
                    </span>
                    <span className="tabular-mono text-[11px] text-slate-300">
                      {latestRun ? latestRun.run_status : "No runs"}
                    </span>
                  </label>
                </fieldset>

                {/* Collapsible Context Preview */}
                <div className="mt-3">
                  <button
                    type="button"
                    aria-expanded={showPreview}
                    onClick={() => setShowPreview((prev) => !prev)}
                    className="flex w-full items-center justify-between text-xs font-medium text-slate-300 hover:text-white"
                  >
                    <span>Preview packed prompt</span>
                    {showPreview ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  {showPreview && (
                    <pre className="tabular-mono mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950/90 p-2.5 text-[11px] leading-relaxed text-slate-300">
                      {previewText}
                    </pre>
                  )}
                </div>

                {/* 1-Click Launchers */}
                <div className="mt-4 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLaunch("gemini")}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-cyan-300/50 bg-cyan-400/20 px-3.5 py-2 text-xs font-semibold text-cyan-50 hover:bg-cyan-400/30"
                  >
                    <Sparkles className="h-4 w-4 text-cyan-200" aria-hidden="true" />
                    <span>Copy Context & Open Gemini</span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunch("notebooklm")}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-violet-300/45 bg-violet-400/18 px-3.5 py-2 text-xs font-semibold text-violet-50 hover:bg-violet-400/28"
                  >
                    <BookOpen className="h-4 w-4 text-violet-200" aria-hidden="true" />
                    <span>Copy Context & Open NotebookLM</span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dock Trigger Pill */}
      <button
        type="button"
        onClick={() => onToggleExpanded(!expanded)}
        aria-expanded={expanded}
        className="glass-panel-strong inline-flex min-h-12 items-center gap-2.5 rounded-full border border-cyan-400/45 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_12px_36px_rgba(34,211,238,0.22)] hover:border-cyan-300/75"
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400/30 to-pink-400/30 text-cyan-200">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {hasContextLoaded && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-slate-950 bg-emerald-400"
            />
          )}
        </span>
        <span>Brainstorm</span>
      </button>
    </aside>
  );
}
