import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Sparkles, Wand2 } from "lucide-react";
import { api } from "../api/client";
import { getTrackMeta, TRACK_LIST } from "../lib/tracks";
import type { Orb, OrbClarifyResponse, TrackType } from "../types/driftos";
import { ModalDialog } from "./ModalDialog";

interface GuidedOrbModalProps {
  open: boolean;
  initialFromMemories: boolean;
  onClose: () => void;
  onOrbCreated: (orb: Orb, message: string) => void;
  onCreateManualOrb: (payload: {
    title: string;
    description: string;
    track: TrackType;
    effort_mins: number;
    xp_reward: number;
  }) => Promise<void>;
  onError: (msg: string) => void;
}

export function GuidedOrbModal({
  open,
  initialFromMemories,
  onClose,
  onOrbCreated,
  onCreateManualOrb,
  onError,
}: GuidedOrbModalProps) {
  const [mode, setMode] = useState<"guided" | "manual">("guided");
  const [step, setStep] = useState<"seed" | "questions">("seed");
  const [seedIdea, setSeedIdea] = useState("");
  const [seedTrack, setSeedTrack] = useState<TrackType | "auto">("auto");
  const [fromMemories, setFromMemories] = useState(false);

  const [clarifyData, setClarifyData] = useState<OrbClarifyResponse | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [chosenTrack, setChosenTrack] = useState<TrackType>("data_etl");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"clarify" | "generate" | "manual" | null>(null);

  // Quick Manual form fields
  const [manualTitle, setManualTitle] = useState("");
  const [manualDesc, setManualDesc] = useState("");
  const [manualTrack, setManualTrack] = useState<TrackType>("data_etl");
  const [manualEffort, setManualEffort] = useState<number>(15);
  const [manualXp, setManualXp] = useState<number>(90);

  const ideaInputId = useId();
  const seedTrackId = useId();
  const draftTitleId = useId();
  const manualTitleId = useId();
  const manualDescId = useId();
  const manualTrackId = useId();
  const manualEffortId = useId();
  const manualXpId = useId();

  const runClarify = async (opts: {
    idea: string;
    track?: TrackType;
    useMemories: boolean;
  }) => {
    setBusy("clarify");
    try {
      const data = await api.clarifyOrb({
        idea: opts.idea,
        track: opts.track,
        from_memories: opts.useMemories,
      });
      setClarifyData(data);
      setDraftTitle(data.draft_title);
      setChosenTrack(data.suggested_track);
      setAnswers({});
      setCustomDrafts({});
      setFromMemories(opts.useMemories);
      setStep("questions");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load clarifying questions.");
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    setMode("guided");
    setSeedIdea("");
    setSeedTrack("auto");
    setClarifyData(null);
    setAnswers({});
    setCustomDrafts({});

    if (initialFromMemories) {
      setFromMemories(true);
      setStep("questions");
      void runClarify({ idea: "", useMemories: true });
    } else {
      setFromMemories(false);
      setStep("seed");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFromMemories]);

  const handleSelectOption = (questionId: string, option: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
    setCustomDrafts((prev) => ({ ...prev, [questionId]: "" }));
  };

  const handleCustomChange = (questionId: string, value: string) => {
    setCustomDrafts((prev) => ({ ...prev, [questionId]: value }));
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleGenerate = async (skipAnswers = false) => {
    setBusy("generate");
    try {
      const finalIdea = draftTitle.trim() || seedIdea.trim();
      const created = await api.generateOrb({
        idea: finalIdea,
        track: chosenTrack,
        from_memories: fromMemories,
        answers: skipAnswers ? {} : answers,
      });
      onOrbCreated(created, `Spawned "${created.title}" with full step-by-step guide!`);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not generate quest orb.");
    } finally {
      setBusy(null);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    setBusy("manual");
    try {
      await onCreateManualOrb({
        title: manualTitle.trim(),
        description: manualDesc.trim(),
        track: manualTrack,
        effort_mins: manualEffort,
        xp_reward: manualXp,
      });
      setManualTitle("");
      setManualDesc("");
      setManualEffort(15);
      setManualXp(90);
      onClose();
    } finally {
      setBusy(null);
    }
  };

  const trackPreview = getTrackMeta(chosenTrack);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={
        mode === "manual"
          ? "Quick Manual Orb"
          : step === "questions"
            ? "Refine Your Quest Orb"
            : "Guided Quest Builder"
      }
      subtitle={
        mode === "manual"
          ? "Direct orb creation — DriftOS still generates a full step-by-step guide automatically."
          : step === "questions"
            ? "Answer 1–3 quick questions so DriftOS crafts a tailored diagram and step-by-step guide."
            : "Share a rough spark or pull from Memory Vault — DriftOS will ask quick questions to sharpen the quest."
      }
      size="lg"
    >
      {/* Mode Switcher */}
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-1">
        <button
          type="button"
          onClick={() => setMode("guided")}
          className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
            mode === "guided"
              ? "border border-cyan-400/40 bg-cyan-400/18 text-white"
              : "text-slate-300 hover:text-white"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
          <span>Guided Builder</span>
        </button>
        <button
          type="button"
          onClick={() => setMode("manual")}
          className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
            mode === "manual"
              ? "border border-violet-400/40 bg-violet-400/18 text-white"
              : "text-slate-300 hover:text-white"
          }`}
        >
          <span>Quick Manual</span>
        </button>
      </div>

      {/* Mode 1: Guided Builder */}
      {mode === "guided" && step === "seed" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!seedIdea.trim()) return;
            void runClarify({
              idea: seedIdea.trim(),
              track: seedTrack === "auto" ? undefined : seedTrack,
              useMemories: false,
            });
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor={ideaInputId} className="block text-sm font-medium text-slate-200">
              What do you want to explore, build, or practice?
            </label>
            <input
              id={ideaInputId}
              type="text"
              autoFocus
              value={seedIdea}
              onChange={(e) => setSeedIdea(e.target.value)}
              placeholder="e.g., Practice dbt staging tests, build a dental widget, upgrade my README..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor={seedTrackId} className="block text-sm font-medium text-slate-200">
              Skill Track
            </label>
            <select
              id={seedTrackId}
              value={seedTrack}
              onChange={(e) => setSeedTrack(e.target.value as TrackType | "auto")}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
            >
              <option value="auto">Auto-detect best track</option>
              {TRACK_LIST.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runClarify({ idea: "", useMemories: true })}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-pink-400/45 bg-pink-400/14 px-3.5 py-2 text-xs font-semibold text-pink-100 hover:bg-pink-400/24 disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5 text-pink-300" aria-hidden="true" />
              <span>Suggest from Memory Vault</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!seedIdea.trim() || busy !== null}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-300/50 bg-cyan-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/30 disabled:opacity-45"
              >
                <span>{busy === "clarify" ? "Preparing questions..." : "Next: Refine Quest"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      )}

      {mode === "guided" && step === "questions" && (
        <div className="space-y-4">
          {busy === "clarify" && !clarifyData ? (
            <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 py-10 text-sm text-slate-200">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-cyan-400" />
              <span>Drafting clarifying questions for your next quest...</span>
            </div>
          ) : clarifyData ? (
            <>
              {/* Draft Orb Preview Banner */}
              <div className="flex items-center gap-3.5 rounded-2xl border border-slate-800 bg-slate-950/80 p-3.5">
                <img
                  src={trackPreview.orbImage}
                  alt=""
                  aria-hidden="true"
                  style={{ filter: `drop-shadow(0 0 10px ${trackPreview.hex}55)` }}
                  className="h-12 w-12 shrink-0 object-contain"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <label htmlFor={draftTitleId} className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Quest Title (editable)
                  </label>
                  <input
                    id={draftTitleId}
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-sm font-semibold text-white"
                  />
                </div>
                <select
                  aria-label="Quest track"
                  value={chosenTrack}
                  onChange={(e) => setChosenTrack(e.target.value as TrackType)}
                  className="min-h-9 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-100"
                >
                  {TRACK_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-xs leading-relaxed text-cyan-200">
                {clarifyData.assistant_note}
              </p>

              {/* Clarifying Question Cards */}
              <div className="space-y-3">
                {clarifyData.questions.map((q, idx) => {
                  const selected = answers[q.id] || "";
                  const customVal = customDrafts[q.id] || "";
                  return (
                    <div
                      key={q.id}
                      className="rounded-2xl border border-slate-800/90 bg-slate-950/65 p-3.5"
                    >
                      <p className="text-sm font-semibold text-slate-100">
                        <span className="tabular-mono mr-1.5 text-xs text-cyan-300">
                          Q{idx + 1}.
                        </span>
                        {q.prompt}
                      </p>

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {q.options.map((opt) => {
                          const isPicked = selected === opt && !customVal;
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={isPicked}
                              onClick={() => handleSelectOption(q.id, opt)}
                              className={`min-h-9 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                                isPicked
                                  ? "border-cyan-300/65 bg-cyan-400/22 text-white"
                                  : "border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-500 hover:text-white"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>

                      {q.allow_custom && (
                        <input
                          type="text"
                          aria-label={`Custom answer for ${q.prompt}`}
                          value={customVal}
                          onChange={(e) => handleCustomChange(q.id, e.target.value)}
                          placeholder="Or write your own specific goal..."
                          className="mt-2.5 w-full rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-400"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 pt-3.5">
                <button
                  type="button"
                  onClick={() => setStep("seed")}
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleGenerate(true)}
                    className="min-h-10 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-50"
                  >
                    Skip &amp; Generate
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleGenerate(false)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-300/55 bg-cyan-400/22 px-4 py-2 text-xs font-semibold text-cyan-50 hover:bg-cyan-400/32 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{busy === "generate" ? "Building Orb & Guide..." : "Generate Orb & Guide"}</span>
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Mode 2: Quick Manual Orb */}
      {mode === "manual" && (
        <form onSubmit={handleManualSubmit} className="space-y-4">
          <div>
            <label htmlFor={manualTitleId} className="block text-sm font-medium text-slate-200">
              Action Title
            </label>
            <input
              id={manualTitleId}
              type="text"
              required
              autoFocus
              maxLength={140}
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="e.g., Add duplicate-ID check to ETL script"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor={manualDescId} className="block text-sm font-medium text-slate-200">
              Context or Definition of Done
            </label>
            <textarea
              id={manualDescId}
              rows={3}
              value={manualDesc}
              onChange={(e) => setManualDesc(e.target.value)}
              placeholder="What does completing this micro-quest look like?"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={manualTrackId} className="block text-sm font-medium text-slate-200">
                Skill Track
              </label>
              <select
                id={manualTrackId}
                value={manualTrack}
                onChange={(e) => setManualTrack(e.target.value as TrackType)}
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
              <label htmlFor={manualEffortId} className="block text-sm font-medium text-slate-200">
                Effort
              </label>
              <select
                id={manualEffortId}
                value={manualEffort}
                onChange={(e) => setManualEffort(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              >
                <option value={5}>5 min</option>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={60}>60 min</option>
              </select>
            </div>

            <div>
              <label htmlFor={manualXpId} className="block text-sm font-medium text-slate-200">
                XP Reward
              </label>
              <input
                id={manualXpId}
                type="number"
                min={25}
                max={250}
                step={5}
                value={manualXp}
                onChange={(e) => setManualXp(Number(e.target.value))}
                className="tabular-mono mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!manualTitle.trim() || busy === "manual"}
              className="min-h-10 rounded-xl border border-cyan-300/50 bg-cyan-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/30 disabled:opacity-50"
            >
              {busy === "manual" ? "Spawning..." : "Launch Orb"}
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
