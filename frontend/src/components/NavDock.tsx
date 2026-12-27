import { BrainCircuit, Compass, History, Orbit, Workflow } from "lucide-react";
import type { LayerId } from "../types/driftos";

interface NavDockProps {
  activeLayer: LayerId;
  onSelectLayer: (layer: LayerId) => void;
  floatingCount: number;
  memoriesCount: number;
  unreviewedRunsCount: number;
  ideasCount: number;
  completedCount: number;
}

const NAV_ITEMS: Array<{
  id: LayerId;
  label: string;
  shortLabel: string;
  icon: typeof Orbit;
}> = [
  { id: "canvas", label: "Drift Canvas", shortLabel: "Canvas", icon: Orbit },
  { id: "vault", label: "Memory Vault", shortLabel: "Memory", icon: BrainCircuit },
  { id: "pipelines", label: "Pipeline Deck", shortLabel: "Pipelines", icon: Workflow },
  { id: "forge", label: "Idea Forge", shortLabel: "Forge", icon: Compass },
  { id: "timeline", label: "Timeline", shortLabel: "Log", icon: History },
];

export function NavDock({
  activeLayer,
  onSelectLayer,
  floatingCount,
  memoriesCount,
  unreviewedRunsCount,
  ideasCount,
  completedCount,
}: NavDockProps) {
  const counts: Record<LayerId, number> = {
    canvas: floatingCount,
    vault: memoriesCount,
    pipelines: unreviewedRunsCount,
    forge: ideasCount,
    timeline: completedCount,
  };

  return (
    <nav
      aria-label="Primary layers"
      className="mx-auto mt-4 flex w-full max-w-7xl justify-center px-4 sm:px-6"
    >
      <ul className="glass-panel inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isCurrent = activeLayer === item.id;
          const badgeValue = counts[item.id];
          const isAlertBadge = item.id === "pipelines" && badgeValue > 0;
          const isTimelineBadge = item.id === "timeline" && badgeValue > 0;

          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelectLayer(item.id)}
                aria-current={isCurrent ? "page" : undefined}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                  isCurrent
                    ? "border border-cyan-400/40 bg-cyan-400/16 text-white shadow-[0_0_20px_rgba(34,211,238,0.18)]"
                    : "border border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${isCurrent ? "text-cyan-300" : "text-slate-400"}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
                {badgeValue > 0 && (
                  <span
                    className={`tabular-mono inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                      isAlertBadge
                        ? "border border-amber-400/50 bg-amber-400/20 text-amber-200"
                        : isTimelineBadge
                          ? "border border-emerald-400/40 bg-emerald-400/16 text-emerald-200"
                          : isCurrent
                            ? "bg-cyan-400/25 text-cyan-100"
                            : "bg-slate-800 text-slate-300"
                    }`}
                    aria-label={
                      isAlertBadge
                        ? `${badgeValue} unreviewed pipeline runs`
                        : isTimelineBadge
                          ? `${badgeValue} completed milestones`
                          : `${badgeValue} items`
                    }
                  >
                    {badgeValue}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
