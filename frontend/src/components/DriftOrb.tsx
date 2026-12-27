import { motion, useReducedMotion } from "framer-motion";
import { Clock, Radio, Sparkles } from "lucide-react";
import { getTrackMeta } from "../lib/tracks";
import type { Orb } from "../types/driftos";

interface DriftOrbProps {
  orb: Orb;
  index: number;
  isSelected: boolean;
  isMotionPaused: boolean;
  onSelect: (orb: Orb) => void;
}

// Gentle vertical stagger offsets so the scrollable grid still feels like an organic constellation
const STAGGER_CLASSES = [
  "",
  "sm:translate-y-3",
  "lg:translate-y-6",
  "sm:translate-y-2 lg:translate-y-1",
  "lg:translate-y-5",
  "sm:translate-y-4 lg:translate-y-2",
];

export function DriftOrb({
  orb,
  index,
  isSelected,
  isMotionPaused,
  onSelect,
}: DriftOrbProps) {
  const prefersReducedMotion = useReducedMotion();
  const track = getTrackMeta(orb.track);
  const TrackIcon = track.icon;

  const shouldFloat = !prefersReducedMotion && !isMotionPaused;
  const driftDuration = 7.5 + (index % 4) * 1.1;
  const yAmplitude = 2.5 + (index % 2) * 0.8;
  const xAmplitude = index % 2 === 0 ? 1.2 : -1.2;
  const isWebhook = orb.source === "etl_webhook";
  const staggerClass = STAGGER_CLASSES[index % STAGGER_CLASSES.length];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{
        opacity: 1,
        scale: isSelected ? 1.02 : 1,
        y: shouldFloat ? [-yAmplitude, yAmplitude] : 0,
        x: shouldFloat ? [-xAmplitude, xAmplitude] : 0,
      }}
      exit={{ opacity: 0, scale: 0.88, filter: "blur(4px)" }}
      transition={{
        layout: { duration: 0.35, ease: "easeOut" },
        opacity: { duration: 0.22 },
        scale: { duration: 0.18 },
        y: shouldFloat
          ? {
              duration: driftDuration,
              repeat: Infinity,
              repeatType: "mirror",
              ease: "easeInOut",
              delay: (index % 5) * 0.4,
            }
          : { duration: 0.25 },
        x: shouldFloat
          ? {
              duration: driftDuration * 1.25,
              repeat: Infinity,
              repeatType: "mirror",
              ease: "easeInOut",
              delay: (index % 4) * 0.5,
            }
          : { duration: 0.25 },
      }}
      whileHover={{ scale: 1.02 }}
      className={`h-full ${staggerClass}`}
    >
      <div className="group relative h-full">
        {isWebhook && (
          <span
            aria-hidden="true"
            className="etl-beacon-ring pointer-events-none absolute -inset-1 rounded-[1.5rem] border border-cyan-300/55 bg-cyan-400/10 blur-[2px]"
          />
        )}

        <button
          type="button"
          onClick={() => onSelect(orb)}
          style={{
            background: track.orbGradient,
            boxShadow: isSelected
              ? `0 0 0 2px ${track.hex}, 0 0 34px ${track.hex}50`
              : track.glowShadow,
          }}
          className={`relative flex h-full w-full cursor-pointer flex-col justify-between gap-3 rounded-3xl border px-4 pt-3.5 pb-4 text-left backdrop-blur-xl ${
            isSelected ? "border-white/70" : track.borderClass
          }`}
        >
          <div>
            {/* Top bar: Track pill | Glowing Celestial Orb Avatar | +XP badge */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="flex justify-start">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold ${track.badgeBgClass} ${track.textClass}`}
                >
                  <TrackIcon className="h-3 w-3" aria-hidden="true" />
                  <span>{track.shortLabel}</span>
                </span>
              </div>

              <div className="relative flex h-14 w-14 items-center justify-center">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: `${track.hex}33` }}
                  className="pointer-events-none absolute inset-1.5 rounded-full blur-md transition-opacity duration-300 group-hover:opacity-100"
                />
                <img
                  src={track.orbImage}
                  alt=""
                  aria-hidden="true"
                  loading="eager"
                  decoding="async"
                  style={{
                    maskImage: "radial-gradient(circle, black 64%, transparent 96%)",
                    WebkitMaskImage: "radial-gradient(circle, black 64%, transparent 96%)",
                  }}
                  className="pointer-events-none relative h-14 w-14 scale-115 object-contain mix-blend-screen transition-transform duration-300 group-hover:scale-125"
                />
              </div>

              <div className="flex justify-end">
                <span className="tabular-mono inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2 py-0.5 text-[11px] font-semibold text-slate-100">
                  +{orb.xp_reward} XP
                </span>
              </div>
            </div>

            {/* Orb Title */}
            <p className="font-display mt-2 text-sm leading-snug font-semibold text-slate-50">
              {orb.title}
            </p>
          </div>

          {/* Bottom metadata row */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
            <span className="tabular-mono inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
              {orb.effort_mins}m
            </span>

            {isWebhook ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-cyan-400/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-200">
                <Radio className="h-2.5 w-2.5" aria-hidden="true" />
                Live ETL
              </span>
            ) : orb.source === "ai_generated" ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-pink-200">
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Memory Spark
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 group-hover:text-slate-200">
                Inspect →
              </span>
            )}
          </div>
        </button>
      </div>
    </motion.div>
  );
}
