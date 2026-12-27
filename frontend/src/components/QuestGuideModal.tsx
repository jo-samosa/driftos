import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Clock, Sparkles, Target } from "lucide-react";
import { getQuestGuide } from "../lib/questGuides";
import { getTrackMeta } from "../lib/tracks";
import type { Orb } from "../types/driftos";
import { ModalDialog } from "./ModalDialog";
import { QuestDiagram } from "./QuestDiagram";

interface QuestGuideModalProps {
  orb: Orb | null;
  onClose: () => void;
  onComplete: (orb: Orb) => Promise<void>;
  onBrainstorm: (orb: Orb) => void;
}

export function QuestGuideModal({
  orb,
  onClose,
  onComplete,
  onBrainstorm,
}: QuestGuideModalProps) {
  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const [completing, setCompleting] = useState(false);

  const storageKey = orb ? `driftos_guide_steps_${orb.id}` : null;

  useEffect(() => {
    if (!storageKey) {
      setCheckedSteps([]);
      return;
    }
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setCheckedSteps(Array.isArray(parsed) ? parsed : []);
    } catch {
      setCheckedSteps([]);
    }
  }, [storageKey]);

  const toggleStep = (stepIndex: number) => {
    setCheckedSteps((prev) => {
      const next = prev.includes(stepIndex)
        ? prev.filter((i) => i !== stepIndex)
        : [...prev, stepIndex];
      if (storageKey) {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore storage quota failures
        }
      }
      return next;
    });
  };

  if (!orb) {
    return (
      <ModalDialog open={false} onClose={onClose} title="Quest Guide" size="lg">
        <div />
      </ModalDialog>
    );
  }

  const track = getTrackMeta(orb.track);
  const TrackIcon = track.icon;
  const guide = getQuestGuide(orb);
  const completedCount = checkedSteps.length;
  const totalSteps = guide.steps.length;

  return (
    <ModalDialog
      open={Boolean(orb)}
      onClose={onClose}
      title={orb.title}
      subtitle={guide.tagline}
      size="lg"
    >
      <div className="space-y-5">
        {/* Quest Header Strip with Seamless Orb Avatar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src={track.orbImage}
              alt=""
              aria-hidden="true"
              style={{ filter: `drop-shadow(0 0 10px ${track.hex}55)` }}
              className="h-12 w-12 shrink-0 object-contain"
            />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${track.borderClass} ${track.badgeBgClass} ${track.textClass}`}
              >
                <TrackIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {track.label}
              </span>
              <span className="tabular-mono inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2 py-0.5 text-slate-200">
                <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                {orb.effort_mins} min
              </span>
              <span className="tabular-mono rounded-lg border border-emerald-400/35 bg-emerald-400/12 px-2 py-0.5 font-semibold text-emerald-200">
                +{orb.xp_reward} XP
              </span>
            </div>
          </div>

          <span className="tabular-mono text-xs font-medium text-slate-300">
            {completedCount}/{totalSteps} steps checked
          </span>
        </div>

        {/* Narrative Overview */}
        <section className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-300">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Overview &amp; Why It Matters</span>
          </h2>
          <p className="text-sm leading-relaxed text-slate-200">{guide.narrative}</p>
        </section>

        {/* Simple Visual Blueprint Diagram */}
        <figure className="rounded-2xl border border-slate-800/90 bg-[#070A10] p-3.5">
          <QuestDiagram kind={guide.diagramKind} accentHex={track.hex} />
          <figcaption className="mt-2.5 text-center text-xs text-slate-400">
            {guide.diagramCaption}
          </figcaption>
        </figure>

        {/* Step-by-Step Interactive Playbook */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Step-by-Step Instructions
          </h2>
          <ol className="space-y-2.5">
            {guide.steps.map((step, idx) => {
              const checked = checkedSteps.includes(idx);
              const checkId = `quest-step-${orb.id}-${idx}`;
              return (
                <li
                  key={step.title}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    checked
                      ? "border-emerald-400/35 bg-emerald-400/8"
                      : "border-slate-800/90 bg-slate-950/65"
                  }`}
                >
                  <label htmlFor={checkId} className="flex cursor-pointer items-start gap-3">
                    <input
                      id={checkId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStep(idx)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`font-display text-sm font-semibold ${
                          checked ? "text-emerald-200 line-through" : "text-slate-100"
                        }`}
                      >
                        <span className="tabular-mono mr-1.5 text-xs text-cyan-300">
                          0{idx + 1}.
                        </span>
                        {step.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {step.detail}
                      </p>
                      {step.tip && (
                        <p className="mt-1.5 rounded-lg border border-cyan-400/20 bg-cyan-400/8 px-2.5 py-1.5 text-[11px] text-cyan-100">
                          <span className="font-semibold text-cyan-300">Tip:</span> {step.tip}
                        </p>
                      )}
                    </div>
                  </label>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Definition of Done */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-400/25 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-100">
          <Target className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <div>
            <span className="font-semibold text-emerald-200">Done looks like: </span>
            {guide.definitionOfDone}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onBrainstorm(orb);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/25"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Brainstorm in Hyperwidget</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              Close
            </button>
            {orb.status !== "completed" && (
              <button
                type="button"
                disabled={completing}
                onClick={async () => {
                  setCompleting(true);
                  try {
                    await onComplete(orb);
                    onClose();
                  } finally {
                    setCompleting(false);
                  }
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-300/50 bg-emerald-400/20 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-400/30 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{completing ? "Completing..." : `Complete Orb (+${orb.xp_reward} XP)`}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
