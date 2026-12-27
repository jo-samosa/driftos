import {
  Blocks,
  Compass,
  Database,
  Flame,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { TrackType } from "../types/driftos";

export interface TrackMeta {
  id: TrackType;
  label: string;
  shortLabel: string;
  practiceTitle: string;
  practiceSubtitle: string;
  hex: string;
  textClass: string;
  badgeBgClass: string;
  borderClass: string;
  glowShadow: string;
  orbGradient: string;
  orbImage: string;
  icon: LucideIcon;
}

export const TRACK_META: Record<TrackType, TrackMeta> = {
  data_etl: {
    id: "data_etl",
    label: "Data & ETL",
    shortLabel: "Data/ETL",
    practiceTitle: "Scheduled ETL & Reliability",
    practiceSubtitle: "Idempotency, quarantine logs, schema validation, and dbt staging models",
    hex: "#22D3EE",
    textClass: "text-cyan-300",
    badgeBgClass: "bg-cyan-400/14",
    borderClass: "border-cyan-400/45",
    glowShadow: "0 0 28px rgba(34, 211, 238, 0.24), inset 0 1px 0 rgba(34, 211, 238, 0.28)",
    orbGradient:
      "radial-gradient(circle at 50% 18%, rgba(34, 211, 238, 0.22), rgba(13, 19, 32, 0.94) 72%)",
    orbImage: "/orbs/data-etl.webp",
    icon: Database,
  },
  app_dev: {
    id: "app_dev",
    label: "App & Widget Dev",
    shortLabel: "App Dev",
    practiceTitle: "Web Widgets & Apps",
    practiceSubtitle: "Micro-SaaS tools, FastAPI backends, clean UI widgets, and Cloud Run deploys",
    hex: "#A78BFA",
    textClass: "text-violet-300",
    badgeBgClass: "bg-violet-400/14",
    borderClass: "border-violet-400/45",
    glowShadow: "0 0 28px rgba(167, 139, 250, 0.24), inset 0 1px 0 rgba(167, 139, 250, 0.28)",
    orbGradient:
      "radial-gradient(circle at 50% 18%, rgba(167, 139, 250, 0.22), rgba(15, 18, 34, 0.94) 72%)",
    orbImage: "/orbs/app-dev.webp",
    icon: Blocks,
  },
  ai_auto: {
    id: "ai_auto",
    label: "AI Automation",
    shortLabel: "AI Auto",
    practiceTitle: "AI Workflow Engineering",
    practiceSubtitle: "Structured LLM triage, prompt packs, webhooks, and scheduled digests",
    hex: "#F472B6",
    textClass: "text-pink-300",
    badgeBgClass: "bg-pink-400/14",
    borderClass: "border-pink-400/45",
    glowShadow: "0 0 28px rgba(244, 114, 182, 0.24), inset 0 1px 0 rgba(244, 114, 182, 0.28)",
    orbGradient:
      "radial-gradient(circle at 50% 18%, rgba(244, 114, 182, 0.2), rgba(19, 16, 32, 0.94) 72%)",
    orbImage: "/orbs/ai-auto.webp",
    icon: Sparkles,
  },
  portfolio: {
    id: "portfolio",
    label: "Portfolio Polish",
    shortLabel: "Portfolio",
    practiceTitle: "Production Portfolio Polish",
    practiceSubtitle: "Architecture diagrams, trade-off logs, quantified metrics, and internal mobility",
    hex: "#34D399",
    textClass: "text-emerald-300",
    badgeBgClass: "bg-emerald-400/14",
    borderClass: "border-emerald-400/45",
    glowShadow: "0 0 28px rgba(52, 211, 153, 0.24), inset 0 1px 0 rgba(52, 211, 153, 0.28)",
    orbGradient:
      "radial-gradient(circle at 50% 18%, rgba(52, 211, 153, 0.2), rgba(12, 22, 28, 0.94) 72%)",
    orbImage: "/orbs/portfolio.webp",
    icon: Compass,
  },
  wildcard: {
    id: "wildcard",
    label: "Wildcard Spark",
    shortLabel: "Wildcard",
    practiceTitle: "Exploratory Sparks",
    practiceSubtitle: "Curiosity-driven experiments, cross-track bridges, and fresh hunches",
    hex: "#FBBF24",
    textClass: "text-amber-300",
    badgeBgClass: "bg-amber-400/14",
    borderClass: "border-amber-400/45",
    glowShadow: "0 0 28px rgba(251, 191, 36, 0.24), inset 0 1px 0 rgba(251, 191, 36, 0.28)",
    orbGradient:
      "radial-gradient(circle at 50% 18%, rgba(251, 191, 36, 0.2), rgba(22, 19, 16, 0.94) 72%)",
    orbImage: "/orbs/wildcard.webp",
    icon: Flame,
  },
};

export const TRACK_LIST: TrackMeta[] = [
  TRACK_META.data_etl,
  TRACK_META.app_dev,
  TRACK_META.ai_auto,
  TRACK_META.portfolio,
  TRACK_META.wildcard,
];

export const CORE_PRACTICE_TRACKS: TrackType[] = [
  "data_etl",
  "portfolio",
  "app_dev",
  "ai_auto",
];

export function getTrackMeta(track: string | null | undefined): TrackMeta {
  if (track && track in TRACK_META) {
    return TRACK_META[track as TrackType];
  }
  return TRACK_META.wildcard;
}

export function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 14) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
