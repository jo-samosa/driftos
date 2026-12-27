import { Activity, Orbit, Plus, Trophy } from "lucide-react";
import { TRACK_LIST } from "../lib/tracks";
import type { Profile, TrackType } from "../types/driftos";

interface HudBarProps {
  profile: Profile | null;
  activeTrackFilter: TrackType | "all" | "quick";
  onSelectTrack: (track: TrackType) => void;
  onOpenNewOrb: () => void;
}

export function HudBar({
  profile,
  activeTrackFilter,
  onSelectTrack,
  onOpenNewOrb,
}: HudBarProps) {
  const level = profile?.level ?? 1;
  const totalXp = profile?.total_xp ?? 0;
  const currentLevelXp = profile?.current_level_xp ?? 0;
  const nextLevelXp = profile?.next_level_xp ?? 100;
  const momentum = profile?.momentum ?? 0;

  const span = Math.max(1, nextLevelXp - currentLevelXp);
  const levelProgressPct = Math.min(100, Math.max(0, ((totalXp - currentLevelXp) / span) * 100));

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090B10]/85 backdrop-blur-xl">
      <a
        href="#drift-main"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-lg bg-cyan-400 px-3 py-2 text-sm font-semibold text-slate-950"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand + Level Progress */}
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-400/12 shadow-[0_0_24px_rgba(34,211,238,0.18)]">
              <Orbit className="h-5 w-5 text-cyan-300" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold tracking-tight text-slate-50">
                  DriftOS
                </span>
                <span className="tabular-mono inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-400/12 px-2 py-0.5 text-xs font-semibold text-cyan-200">
                  <Trophy className="h-3 w-3" aria-hidden="true" />
                  LVL {level}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div
                  role="progressbar"
                  aria-label="Level XP progress"
                  aria-valuenow={totalXp}
                  aria-valuemin={currentLevelXp}
                  aria-valuemax={nextLevelXp}
                  className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-800 sm:w-36"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-[width] duration-500 ease-out"
                    style={{ width: `${levelProgressPct}%` }}
                  />
                </div>
                <span className="tabular-mono text-xs text-slate-300">
                  {totalXp} / {nextLevelXp} XP
                </span>
              </div>
            </div>
          </div>

          {/* Forgiving Momentum Meter + Quick Spawn */}
          <div className="flex items-center gap-3">
            <div
              className="flex items-center gap-3 rounded-xl border border-slate-700/75 bg-slate-900/75 px-3.5 py-2"
              title="Momentum rises on every micro-quest, memory capture, and pipeline review — zero streak punishment."
            >
              <Activity className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-300">
                    Momentum
                  </span>
                  <span className="tabular-mono text-xs font-semibold text-emerald-300">
                    {momentum}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Momentum meter"
                  aria-valuenow={momentum}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800 sm:w-28"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-300 to-cyan-400 transition-[width] duration-500 ease-out"
                    style={{ width: `${momentum}%` }}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenNewOrb}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-cyan-300/40 bg-cyan-400/18 px-3.5 py-2 text-sm font-semibold text-cyan-100 hover:border-cyan-300/70 hover:bg-cyan-400/26"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Orb</span>
            </button>
          </div>
        </div>

        {/* Track XP Pills */}
        <div
          aria-label="Skill Track XP Summary"
          className="pill-scroller items-center gap-2 pb-0.5"
        >
          {TRACK_LIST.map((track) => {
            const Icon = track.icon;
            const xp = profile?.track_xp?.[track.id] ?? 0;
            const isActive = activeTrackFilter === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onSelectTrack(track.id)}
                aria-pressed={isActive}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? `${track.badgeBgClass} ${track.borderClass} text-white`
                    : "border-slate-800 bg-slate-900/65 text-slate-300 hover:border-slate-600 hover:text-white"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${track.textClass}`} aria-hidden="true" />
                <span>{track.shortLabel}</span>
                <span className="tabular-mono rounded bg-slate-950/75 px-1.5 py-0.5 text-[11px] text-slate-200">
                  {xp} XP
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
