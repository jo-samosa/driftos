import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Moon,
  Pause,
  Play,
  Plus,
  Send,
  Shuffle,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { DriftOrb } from "../components/DriftOrb";
import { ModalDialog } from "../components/ModalDialog";
import { QuestGuideModal } from "../components/QuestGuideModal";
import { getTrackMeta, TRACK_LIST } from "../lib/tracks";
import type { Orb, TrackType } from "../types/driftos";

interface DriftCanvasProps {
  orbs: Orb[];
  snoozedCount: number;
  selectedOrb: Orb | null;
  filter: TrackType | "all" | "quick";
  newOrbModalOpen: boolean;
  onChangeFilter: (next: TrackType | "all" | "quick") => void;
  onSelectOrb: (orb: Orb | null) => void;
  onCompleteOrb: (orb: Orb) => Promise<void>;
  onSnoozeOrb: (orb: Orb) => Promise<void>;
  onDeleteOrb: (orb: Orb) => Promise<void>;
  onShuffleOrbs: (restoreSnoozed: boolean) => Promise<void>;
  onSpawnFromMemories: () => Promise<void>;
  onBrainstormOrb: (orb: Orb) => void;
  onSpawnSubNote: (orb: Orb, content: string) => Promise<void>;
  onCreateOrb: (payload: {
    title: string;
    description: string;
    track: TrackType;
    effort_mins: number;
    xp_reward: number;
  }) => Promise<void>;
  onOpenNewOrbModal: () => void;
  onCloseNewOrbModal: () => void;
}

export function DriftCanvas({
  orbs,
  snoozedCount,
  selectedOrb,
  filter,
  newOrbModalOpen,
  onChangeFilter,
  onSelectOrb,
  onCompleteOrb,
  onSnoozeOrb,
  onDeleteOrb,
  onShuffleOrbs,
  onSpawnFromMemories,
  onBrainstormOrb,
  onSpawnSubNote,
  onCreateOrb,
  onOpenNewOrbModal,
  onCloseNewOrbModal,
}: DriftCanvasProps) {
  const [isMotionPaused, setIsMotionPaused] = useState(false);
  const [subNoteText, setSubNoteText] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [burstOrbId, setBurstOrbId] = useState<number | null>(null);
  const [guideOrb, setGuideOrb] = useState<Orb | null>(null);
  const [confirmDeleteOrb, setConfirmDeleteOrb] = useState<Orb | null>(null);

  // New Orb Modal form state
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newTrack, setNewTrack] = useState<TrackType>("data_etl");
  const [newEffort, setNewEffort] = useState<number>(15);
  const [newXp, setNewXp] = useState<number>(90);

  const subNoteId = useId();
  const titleInputId = useId();
  const descInputId = useId();
  const trackSelectId = useId();
  const effortSelectId = useId();
  const xpInputId = useId();

  const visibleOrbs = useMemo(() => {
    return orbs.filter((orb) => {
      if (orb.status !== "floating") return false;
      if (filter === "all") return true;
      if (filter === "quick") return orb.effort_mins <= 15;
      return orb.track === filter;
    });
  }, [orbs, filter]);

  // Esc closes the inspector drawer cleanly when no modal dialog is open above it
  useEffect(() => {
    if (!selectedOrb || guideOrb || confirmDeleteOrb) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onSelectOrb(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedOrb, guideOrb, confirmDeleteOrb, onSelectOrb]);

  const handleComplete = async (orb: Orb) => {
    setBusyAction("complete");
    setBurstOrbId(orb.id);
    try {
      await onCompleteOrb(orb);
      onSelectOrb(null);
    } finally {
      window.setTimeout(() => setBurstOrbId(null), 500);
      setBusyAction(null);
    }
  };

  const handleSnooze = async (orb: Orb) => {
    setBusyAction("snooze");
    try {
      await onSnoozeOrb(orb);
      onSelectOrb(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubNoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrb || !subNoteText.trim()) return;
    setBusyAction("subnote");
    try {
      await onSpawnSubNote(selectedOrb, subNoteText.trim());
      setSubNoteText("");
    } finally {
      setBusyAction(null);
    }
  };

  const handleNewOrbSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusyAction("create");
    try {
      await onCreateOrb({
        title: newTitle.trim(),
        description: newDesc.trim(),
        track: newTrack,
        effort_mins: newEffort,
        xp_reward: newXp,
      });
      setNewTitle("");
      setNewDesc("");
      setNewEffort(15);
      setNewXp(90);
      onCloseNewOrbModal();
    } finally {
      setBusyAction(null);
    }
  };

  const selectedTrack = selectedOrb ? getTrackMeta(selectedOrb.track) : null;
  const SelectedIcon = selectedTrack?.icon;

  return (
    <section aria-labelledby="drift-canvas-heading" className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 pb-5 pt-4 sm:px-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 id="drift-canvas-heading" className="font-display text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
            Drift Canvas
          </h1>
          <p className="mt-0.5 text-sm text-slate-300">
            Browse your floating quest orbs — tap any orb to complete, brainstorm, log a note, or delete it.
          </p>
        </div>

        {/* Observatory action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMotionPaused((prev) => !prev)}
            className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
          >
            {isMotionPaused ? (
              <>
                <Play className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                <span>Resume Drift</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                <span>Pause Drift</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction("shuffle");
              try {
                await onShuffleOrbs(false);
              } finally {
                setBusyAction(null);
              }
            }}
            className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-50"
          >
            <Shuffle className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Shuffle Orbs</span>
          </button>

          {snoozedCount > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={async () => {
                setBusyAction("wake");
                try {
                  await onShuffleOrbs(true);
                } finally {
                  setBusyAction(null);
                }
              }}
              className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/40 bg-amber-400/12 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/20 disabled:opacity-50"
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Wake Snoozed ({snoozedCount})</span>
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction("spawn");
              try {
                await onSpawnFromMemories();
              } finally {
                setBusyAction(null);
              }
            }}
            className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-pink-400/40 bg-pink-400/14 px-3 py-1.5 text-xs font-semibold text-pink-100 hover:border-pink-300/70 hover:bg-pink-400/22 disabled:opacity-50"
          >
            <Wand2 className="h-3.5 w-3.5 text-pink-300" aria-hidden="true" />
            <span>{busyAction === "spawn" ? "Spawning..." : "Spawn Idea"}</span>
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div
        role="group"
        aria-label="Filter floating orbs"
        className="pill-scroller items-center gap-2"
      >
        <button
          type="button"
          aria-pressed={filter === "all"}
          onClick={() => onChangeFilter("all")}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
            filter === "all"
              ? "border-cyan-400/55 bg-cyan-400/18 text-white"
              : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
          }`}
        >
          All ({orbs.filter((o) => o.status === "floating").length})
        </button>

        <button
          type="button"
          aria-pressed={filter === "quick"}
          onClick={() => onChangeFilter("quick")}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
            filter === "quick"
              ? "border-emerald-400/55 bg-emerald-400/18 text-emerald-100"
              : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
          }`}
        >
          <Clock className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
          <span>Quick Win (≤15m)</span>
        </button>

        {TRACK_LIST.map((track) => {
          const Icon = track.icon;
          const isActive = filter === track.id;
          return (
            <button
              key={track.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChangeFilter(track.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                isActive
                  ? `${track.borderClass} ${track.badgeBgClass} text-white`
                  : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${track.textClass}`} aria-hidden="true" />
              <span>{track.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Bioluminescent Observatory Field */}
      <div className="glass-panel relative min-h-[24rem] w-full overflow-hidden rounded-[2rem] px-5 pt-6 pb-12 shadow-[0_24px_80px_rgba(0,0,0,0.5)] sm:px-7 sm:pt-8 sm:pb-14">
        {/* Subtle observatory depth rings (ambient, non-intrusive) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute top-1/2 left-1/2 h-[30rem] w-[30rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-700/20" />
          <div className="absolute top-1/2 left-1/2 h-[48rem] w-[48rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-700/15" />
          <div className="absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-cyan-500/8 blur-3xl" />
          <div className="absolute -bottom-24 right-1/4 h-72 w-72 rounded-full bg-violet-500/8 blur-3xl" />
        </div>

        {/* Floating Orbs */}
        {visibleOrbs.length === 0 ? (
          <div className="relative z-10 flex min-h-[20rem] flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/35 bg-cyan-400/10">
              <Sparkles className="h-6 w-6 text-cyan-300" aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Clear Observatory Sky
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-300">
              No floating orbs match this filter right now. Spawn a fresh quest from your Memory Vault or create a custom micro-action.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onSpawnFromMemories}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-pink-400/45 bg-pink-400/18 px-4 py-2 text-sm font-semibold text-pink-100 hover:bg-pink-400/28"
              >
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                <span>Spawn Idea from Memories</span>
              </button>
              <button
                type="button"
                onClick={onOpenNewOrbModal}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-400/18 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/28"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Orb</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="relative z-10 grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            <AnimatePresence>
              {visibleOrbs.map((orb, idx) => (
                <DriftOrb
                  key={orb.id}
                  orb={orb}
                  index={idx}
                  isSelected={selectedOrb?.id === orb.id}
                  isMotionPaused={isMotionPaused}
                  onSelect={onSelectOrb}
                />
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Completion Glow Burst Feedback */}
        <AnimatePresence>
          {burstOrbId !== null && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0.9, scale: 0.6 }}
              animate={{ opacity: 0, scale: 1.8 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="pointer-events-none absolute top-1/2 left-1/2 z-30 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400/30 blur-2xl"
            />
          )}
        </AnimatePresence>
      </div>

      {/* Sleek Fixed Orb Inspector Drawer (clears bottom Brainstorm pill cleanly) */}
      <AnimatePresence>
        {selectedOrb && selectedTrack && SelectedIcon && (
          <motion.aside
            aria-label="Orb inspector"
            initial={{ opacity: 0, x: 36 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 36 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="glass-panel-strong fixed top-24 right-4 bottom-20 z-30 flex w-[calc(100vw-2rem)] max-w-sm flex-col justify-between overflow-y-auto rounded-3xl p-5 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_0_1px_rgba(148,163,184,0.22)] sm:right-6"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={selectedTrack.orbImage}
                    alt=""
                    aria-hidden="true"
                    style={{
                      filter: `drop-shadow(0 0 10px ${selectedTrack.hex}55)`,
                    }}
                    className="pointer-events-none h-12 w-12 shrink-0 scale-110 object-contain"
                  />

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${selectedTrack.borderClass} ${selectedTrack.badgeBgClass} ${selectedTrack.textClass}`}
                  >
                    <SelectedIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{selectedTrack.label}</span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectOrb(null)}
                  aria-label="Close orb inspector"
                  className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <h2 className="font-display mt-3 text-lg font-bold leading-snug text-white">
                {selectedOrb.title}
              </h2>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="tabular-mono inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {selectedOrb.effort_mins} min
                </span>
                <span className="tabular-mono rounded-lg border border-emerald-400/35 bg-emerald-400/12 px-2.5 py-1 font-semibold text-emerald-200">
                  +{selectedOrb.xp_reward} XP
                </span>
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-slate-300 capitalize">
                  {selectedOrb.source.replace("_", " ")}
                </span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                {selectedOrb.description || "A focused micro-quest ready whenever you have a spare pocket of energy."}
              </p>

              {/* Read More — opens deep step-by-step quest guide */}
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setGuideOrb(selectedOrb)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-cyan-300 underline decoration-cyan-400/45 underline-offset-4 hover:bg-cyan-400/10 hover:text-cyan-200"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Read more · Step-by-step guide →</span>
                </button>
              </div>

              {/* Primary Actions */}
              <div className="mt-3 grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleComplete(selectedOrb)}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-emerald-300/50 bg-emerald-400/20 px-4 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-400/30 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Complete Orb (+{selectedOrb.xp_reward} XP)</span>
                </button>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => onBrainstormOrb(selectedOrb)}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-cyan-400/45 bg-cyan-400/15 px-2.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Brainstorm</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleSnooze(selectedOrb)}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Snooze</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => setConfirmDeleteOrb(selectedOrb)}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-rose-400/40 bg-rose-500/14 px-2.5 py-2 text-xs font-semibold text-rose-200 hover:border-rose-400/70 hover:bg-rose-500/24 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Action 4: Spawn Sub-Note directly into Memory Vault */}
            <form
              onSubmit={handleSubNoteSubmit}
              className="mt-4 border-t border-slate-700/80 pt-3.5"
            >
              <label
                htmlFor={subNoteId}
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Spawn Sub-Note to Memory Vault
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id={subNoteId}
                  type="text"
                  value={subNoteText}
                  onChange={(e) => setSubNoteText(e.target.value)}
                  placeholder="Log progress or blocker..."
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={!subNoteText.trim() || busyAction !== null}
                  aria-label="Save sub-note to Memory Vault"
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/45 bg-cyan-400/18 text-cyan-100 hover:bg-cyan-400/28 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Native <dialog> Modal for Creating a New Orb */}
      <ModalDialog
        open={newOrbModalOpen}
        onClose={onCloseNewOrbModal}
        title="Spawn Floating Orb"
        subtitle="Add a small, guilt-free micro-quest to your Drift Canvas."
      >
        <form onSubmit={handleNewOrbSubmit} className="space-y-4">
          <div>
            <label htmlFor={titleInputId} className="block text-sm font-medium text-slate-200">
              Action Title
            </label>
            <input
              id={titleInputId}
              type="text"
              required
              autoFocus
              maxLength={140}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., Add duplicate-ID check to ETL script"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor={descInputId} className="block text-sm font-medium text-slate-200">
              Context or Definition of Done
            </label>
            <textarea
              id={descInputId}
              rows={3}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="What does completing this micro-quest look like?"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={trackSelectId} className="block text-sm font-medium text-slate-200">
                Skill Track
              </label>
              <select
                id={trackSelectId}
                value={newTrack}
                onChange={(e) => setNewTrack(e.target.value as TrackType)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              >
                {TRACK_LIST.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={effortSelectId} className="block text-sm font-medium text-slate-200">
                Effort
              </label>
              <select
                id={effortSelectId}
                value={newEffort}
                onChange={(e) => setNewEffort(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              >
                <option value={5}>5 min</option>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={60}>60 min</option>
              </select>
            </div>

            <div>
              <label htmlFor={xpInputId} className="block text-sm font-medium text-slate-200">
                XP Reward
              </label>
              <input
                id={xpInputId}
                type="number"
                min={25}
                max={250}
                step={5}
                value={newXp}
                onChange={(e) => setNewXp(Number(e.target.value))}
                className="tabular-mono mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCloseNewOrbModal}
              className="min-h-10 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newTitle.trim() || busyAction === "create"}
              className="min-h-10 rounded-xl border border-cyan-300/50 bg-cyan-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/30 disabled:opacity-50"
            >
              {busyAction === "create" ? "Spawning..." : "Launch Orb"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Deep Step-by-Step Quest Field Guide Modal */}
      <QuestGuideModal
        orb={guideOrb}
        onClose={() => setGuideOrb(null)}
        onComplete={handleComplete}
        onBrainstorm={onBrainstormOrb}
      />

      {/* Accessible Confirmation Dialog Before Deleting an Orb (Cancel auto-focused) */}
      <ModalDialog
        open={Boolean(confirmDeleteOrb)}
        onClose={() => setConfirmDeleteOrb(null)}
        title="Delete this quest orb?"
        size="sm"
      >
        {confirmDeleteOrb && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/8 p-3.5">
              <img
                src={getTrackMeta(confirmDeleteOrb.track).orbImage}
                alt=""
                aria-hidden="true"
                className="h-11 w-11 shrink-0 object-contain"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-white">
                  {confirmDeleteOrb.title}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-rose-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>This permanently removes the floating orb.</span>
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmDeleteOrb(null)}
                className="min-h-10 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:border-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === "delete"}
                onClick={async () => {
                  const target = confirmDeleteOrb;
                  setBusyAction("delete");
                  try {
                    await onDeleteOrb(target);
                    setConfirmDeleteOrb(null);
                    if (selectedOrb?.id === target.id) {
                      onSelectOrb(null);
                    }
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-400/60 bg-rose-500/25 px-4 py-2 text-sm font-semibold text-rose-100 hover:bg-rose-500/35 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{busyAction === "delete" ? "Deleting..." : "Delete Orb"}</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </section>
  );
}
