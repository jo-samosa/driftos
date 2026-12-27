import { useId, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Flame,
  Hammer,
  Orbit,
  Pencil,
  Plus,
  Rocket,
  Sparkles,
} from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { CORE_PRACTICE_TRACKS, getTrackMeta, TRACK_LIST } from "../lib/tracks";
import type { IdeaCategory, IdeaNode, IdeaStage, TrackType } from "../types/driftos";

interface IdeaForgeProps {
  ideas: IdeaNode[];
  onCreateIdea: (payload: {
    title: string;
    category: IdeaCategory;
    track: TrackType;
    stage: IdeaStage;
    notes: string;
    linked_url?: string | null;
  }) => Promise<void>;
  onUpdateIdea: (
    id: number,
    payload: Partial<{
      title: string;
      stage: IdeaStage;
      notes: string;
      linked_url: string | null;
      track: TrackType;
    }>,
  ) => Promise<void>;
  onSpawnOrb: (idea: IdeaNode) => Promise<void>;
}

const STAGE_META: Record<
  IdeaStage,
  {
    label: string;
    icon: typeof Flame;
    badgeClass: string;
    nextStage?: IdeaStage;
    nextLabel?: string;
  }
> = {
  spark: {
    label: "Spark",
    icon: Sparkles,
    badgeClass: "border-amber-400/45 bg-amber-400/14 text-amber-200",
    nextStage: "prototyping",
    nextLabel: "Move to Prototyping",
  },
  prototyping: {
    label: "Prototyping",
    icon: Hammer,
    badgeClass: "border-cyan-400/45 bg-cyan-400/14 text-cyan-200",
    nextStage: "shipped",
    nextLabel: "Mark Shipped (+100 XP)",
  },
  shipped: {
    label: "Shipped",
    icon: Rocket,
    badgeClass: "border-emerald-400/45 bg-emerald-400/14 text-emerald-200",
  },
};

const FORGE_STAGES: IdeaStage[] = ["spark", "prototyping", "shipped"];

export function IdeaForge({
  ideas,
  onCreateIdea,
  onUpdateIdea,
  onSpawnOrb,
}: IdeaForgeProps) {
  const [activeTab, setActiveTab] = useState<"skill_tree" | "sandbox">("skill_tree");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editStage, setEditStage] = useState<IdeaStage>("spark");
  const [busyId, setBusyId] = useState<number | null>(null);

  // Create Idea Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<IdeaCategory>("widget_idea");
  const [newTrack, setNewTrack] = useState<TrackType>("app_dev");
  const [newStage, setNewStage] = useState<IdeaStage>("spark");
  const [newNotes, setNewNotes] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [creating, setCreating] = useState(false);

  const titleId = useId();
  const categoryId = useId();
  const trackId = useId();
  const stageId = useId();
  const notesId = useId();
  const urlId = useId();

  const skillNodes = useMemo(
    () => ideas.filter((i) => i.category === "skill_milestone"),
    [ideas],
  );
  const sandboxNodes = useMemo(
    () => ideas.filter((i) => i.category !== "skill_milestone"),
    [ideas],
  );

  const startEditing = (node: IdeaNode) => {
    setEditingId(node.id);
    setEditNotes(node.notes);
    setEditUrl(node.linked_url || "");
    setEditStage(node.stage);
  };

  const saveEdit = async (node: IdeaNode) => {
    setBusyId(node.id);
    try {
      await onUpdateIdea(node.id, {
        notes: editNotes.trim(),
        linked_url: editUrl.trim() || null,
        stage: editStage,
      });
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    try {
      await onCreateIdea({
        title: newTitle.trim(),
        category: newCategory,
        track: newTrack,
        stage: newStage,
        notes: newNotes.trim(),
        linked_url: newUrl.trim() || null,
      });
      setNewTitle("");
      setNewNotes("");
      setNewUrl("");
      setCreateOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <section
      aria-labelledby="idea-forge-heading"
      className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 pb-28 pt-4 sm:px-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            id="idea-forge-heading"
            className="font-display text-xl font-bold tracking-tight text-slate-50 sm:text-2xl"
          >
            Idea Forge & Skill Tree
          </h1>
          <p className="mt-0.5 text-sm text-slate-300">
            Track production engineering milestones and turn weekend widget or automation concepts into live floating quests.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setNewCategory(activeTab === "skill_tree" ? "skill_milestone" : "widget_idea");
            setCreateOpen(true);
          }}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-300/45 bg-cyan-400/18 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/28"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{activeTab === "skill_tree" ? "Add Milestone" : "Add Concept"}</span>
        </button>
      </div>

      {/* Accessible Tablist */}
      <div
        role="tablist"
        aria-label="Idea Forge views"
        className="glass-panel inline-flex w-fit rounded-2xl p-1.5"
      >
        <button
          role="tab"
          id="tab-skill-tree"
          type="button"
          aria-selected={activeTab === "skill_tree"}
          aria-controls="panel-skill-tree"
          onClick={() => setActiveTab("skill_tree")}
          className={`min-h-10 rounded-xl px-4 py-2 text-sm font-semibold ${
            activeTab === "skill_tree"
              ? "border border-cyan-400/40 bg-cyan-400/18 text-white"
              : "border border-transparent text-slate-300 hover:text-white"
          }`}
        >
          Skill Tree ({skillNodes.length})
        </button>
        <button
          role="tab"
          id="tab-sandbox"
          type="button"
          aria-selected={activeTab === "sandbox"}
          aria-controls="panel-sandbox"
          onClick={() => setActiveTab("sandbox")}
          className={`min-h-10 rounded-xl px-4 py-2 text-sm font-semibold ${
            activeTab === "sandbox"
              ? "border border-violet-400/45 bg-violet-400/18 text-white"
              : "border border-transparent text-slate-300 hover:text-white"
          }`}
        >
          Micro-SaaS & Widget Forge ({sandboxNodes.length})
        </button>
      </div>

      {/* Tab 1: Skill Tree grouped by 4 Core Practices */}
      {activeTab === "skill_tree" && (
        <div
          role="tabpanel"
          id="panel-skill-tree"
          aria-labelledby="tab-skill-tree"
          className="grid grid-cols-1 gap-5 lg:grid-cols-2"
        >
          {CORE_PRACTICE_TRACKS.map((trackKey) => {
            const track = getTrackMeta(trackKey);
            const TrackIcon = track.icon;
            const nodes = skillNodes.filter((n) => n.track === trackKey);
            const shippedCount = nodes.filter((n) => n.stage === "shipped").length;

            return (
              <div key={trackKey} className="glass-panel flex flex-col gap-4 rounded-3xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${track.borderClass} ${track.badgeBgClass} ${track.textClass}`}
                    >
                      <TrackIcon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2 className="font-display text-base font-bold text-white">
                        {track.practiceTitle}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-300">{track.practiceSubtitle}</p>
                    </div>
                  </div>
                  <span className="tabular-mono shrink-0 rounded-full border border-slate-700 bg-slate-950/75 px-2.5 py-1 text-xs font-semibold text-slate-200">
                    {shippedCount}/{nodes.length} shipped
                  </span>
                </div>

                {nodes.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-800 px-4 py-5 text-center text-xs text-slate-400">
                    No milestones in this practice track yet.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {nodes.map((node) => {
                      const stage = STAGE_META[node.stage];
                      const StageIcon = stage.icon;
                      const isEditing = editingId === node.id;

                      return (
                        <li
                          key={node.id}
                          className="rounded-2xl border border-slate-800/90 bg-slate-950/65 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h3 className="font-display text-sm font-semibold text-slate-100">
                              {node.title}
                            </h3>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stage.badgeClass}`}
                            >
                              <StageIcon className="h-3 w-3" aria-hidden="true" />
                              {stage.label}
                            </span>
                          </div>

                          {isEditing ? (
                            <div className="mt-3 space-y-2.5">
                              <select
                                aria-label="Milestone stage"
                                value={editStage}
                                onChange={(e) => setEditStage(e.target.value as IdeaStage)}
                                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                              >
                                <option value="spark">Spark</option>
                                <option value="prototyping">Prototyping</option>
                                <option value="shipped">Shipped (+100 XP)</option>
                              </select>
                              <textarea
                                aria-label="Milestone notes"
                                rows={2}
                                value={editNotes}
                                onChange={(e) => setEditNotes(e.target.value)}
                                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                              />
                              <input
                                aria-label="Proof repository or demo URL"
                                type="url"
                                value={editUrl}
                                onChange={(e) => setEditUrl(e.target.value)}
                                placeholder="https://github.com/..."
                                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-400"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="min-h-8 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === node.id}
                                  onClick={() => saveEdit(node)}
                                  className="min-h-8 rounded-lg border border-emerald-400/50 bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-100"
                                >
                                  Save Proof
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {node.notes && (
                                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                                  {node.notes}
                                </p>
                              )}

                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onSpawnOrb(node)}
                                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/14 px-2.5 py-1 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/24"
                                  >
                                    <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Spawn Orb</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => startEditing(node)}
                                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
                                  >
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                    <span>Log Proof</span>
                                  </button>
                                </div>

                                {node.linked_url && (
                                  <a
                                    href={node.linked_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:underline"
                                  >
                                    <span>Proof link</span>
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Micro-SaaS & Widget Forge (3-Column Stage Tracker) */}
      {activeTab === "sandbox" && (
        <div
          role="tabpanel"
          id="panel-sandbox"
          aria-labelledby="tab-sandbox"
          className="grid grid-cols-1 gap-4 lg:grid-cols-3"
        >
          {FORGE_STAGES.map((stageKey) => {
            const stage = STAGE_META[stageKey];
            const StageIcon = stage.icon;
            const colIdeas = sandboxNodes.filter((n) => n.stage === stageKey);

            return (
              <div key={stageKey} className="glass-panel flex flex-col gap-3 rounded-3xl p-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border ${stage.badgeClass}`}
                    >
                      <StageIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <h2 className="font-display text-base font-bold text-white">
                      {stage.label}
                    </h2>
                  </div>
                  <span className="tabular-mono rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                    {colIdeas.length}
                  </span>
                </div>

                {colIdeas.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-800 px-4 py-8 text-center text-xs text-slate-400">
                    No concepts in {stage.label} yet.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {colIdeas.map((idea) => {
                      const track = getTrackMeta(idea.track);
                      const TrackIcon = track.icon;

                      return (
                        <li
                          key={idea.id}
                          className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${track.badgeBgClass} ${track.textClass}`}
                            >
                              <TrackIcon className="h-3 w-3" aria-hidden="true" />
                              {track.shortLabel}
                            </span>
                            <span className="text-[11px] capitalize text-slate-400">
                              {idea.category.replace("_", " ")}
                            </span>
                          </div>

                          <h3 className="font-display mt-2.5 text-sm font-bold text-white">
                            {idea.title}
                          </h3>
                          {idea.notes && (
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                              {idea.notes}
                            </p>
                          )}

                          {idea.linked_url && (
                            <a
                              href={idea.linked_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:underline"
                            >
                              <span>View repo / demo</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}

                          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                            <button
                              type="button"
                              onClick={() => onSpawnOrb(idea)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/14 px-2.5 py-1 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/24"
                            >
                              <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Spawn Orb</span>
                            </button>

                            {stage.nextStage && stage.nextLabel && (
                              <button
                                type="button"
                                disabled={busyId === idea.id}
                                onClick={async () => {
                                  setBusyId(idea.id);
                                  try {
                                    await onUpdateIdea(idea.id, { stage: stage.nextStage });
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-400/14 px-2.5 py-1 text-xs font-semibold text-emerald-100 hover:bg-emerald-400/24"
                              >
                                {stage.nextStage === "shipped" ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>{stage.nextLabel}</span>
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Idea / Milestone Native Dialog */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={newCategory === "skill_milestone" ? "Add Skill Tree Milestone" : "Add Micro-SaaS or Widget Concept"}
        subtitle="Capture a concrete engineering goal or weekend side-income widget."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div>
            <label htmlFor={titleId} className="block text-sm font-medium text-slate-200">
              Title
            </label>
            <input
              id={titleId}
              type="text"
              required
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., Embeddable Deductible Estimator Widget"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={categoryId} className="block text-sm font-medium text-slate-200">
                Type
              </label>
              <select
                id={categoryId}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as IdeaCategory)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              >
                <option value="skill_milestone">Skill Milestone</option>
                <option value="widget_idea">Widget Idea</option>
                <option value="automation_concept">AI Automation</option>
              </select>
            </div>

            <div>
              <label htmlFor={trackId} className="block text-sm font-medium text-slate-200">
                Track
              </label>
              <select
                id={trackId}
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
              <label htmlFor={stageId} className="block text-sm font-medium text-slate-200">
                Stage
              </label>
              <select
                id={stageId}
                value={newStage}
                onChange={(e) => setNewStage(e.target.value as IdeaStage)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              >
                <option value="spark">Spark</option>
                <option value="prototyping">Prototyping</option>
                <option value="shipped">Shipped</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={notesId} className="block text-sm font-medium text-slate-200">
              Notes & Trade-offs
            </label>
            <textarea
              id={notesId}
              rows={3}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="What problem does it solve, and what proves it works?"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor={urlId} className="block text-sm font-medium text-slate-200">
              GitHub Repo or Demo URL (optional)
            </label>
            <input
              id={urlId}
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://github.com/..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-10 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newTitle.trim() || creating}
              className="min-h-10 rounded-xl border border-cyan-300/50 bg-cyan-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/30 disabled:opacity-50"
            >
              {creating ? "Saving..." : "Save to Forge"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </section>
  );
}
