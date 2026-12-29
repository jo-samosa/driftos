export type TrackType = "data_etl" | "app_dev" | "ai_auto" | "portfolio" | "wildcard";
export type OrbStatus = "floating" | "completed" | "snoozed";
export type OrbSource = "manual" | "ai_generated" | "etl_webhook";
export type RunStatus = "SUCCESS" | "WARNING" | "FAILED";
export type IdeaCategory = "skill_milestone" | "widget_idea" | "automation_concept";
export type IdeaStage = "spark" | "prototyping" | "shipped";
export type LayerId = "canvas" | "vault" | "pipelines" | "forge" | "timeline";

export interface FirebaseWebConfig {
  apiKey: string;
  appId: string;
  authDomain: string;
  messagingSenderId?: string;
  projectId: string;
  storageBucket?: string;
  firestoreDatabaseId?: string;
}

export interface AuthConfigResponse {
  auth_required: boolean;
  firebase_config: FirebaseWebConfig | null;
  persistence: string;
  firestore_database_id: string | null;
}

export interface Profile {
  id: number;
  total_xp: number;
  level: number;
  momentum: number;
  notebook_url: string;
  gemini_url: string;
  current_level_xp: number;
  next_level_xp: number;
  track_xp: Record<TrackType, number>;
  floating_orbs_count: number;
  completed_orbs_count: number;
  unreviewed_runs_count: number;
  ai_enabled: boolean;
}

export interface Orb {
  id: number;
  title: string;
  description: string;
  track: TrackType;
  effort_mins: number;
  xp_reward: number;
  status: OrbStatus;
  source: OrbSource;
  pos_x: number;
  pos_y: number;
  guide_json?: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface ClarifyingQuestion {
  id: string;
  prompt: string;
  options: string[];
  allow_custom: boolean;
}

export interface OrbClarifyResponse {
  needs_guidance: boolean;
  draft_title: string;
  suggested_track: TrackType;
  assistant_note: string;
  engine: "gemini" | "deterministic";
  questions: ClarifyingQuestion[];
}

export interface TimelinePoint {
  label: string;
  xp_delta: number;
  cumulative_xp: number;
  track: TrackType;
}

export interface TimelineEvent {
  event_id: string;
  kind: "orb_completed" | "pipeline_reviewed" | "idea_shipped";
  entity_id: number;
  title: string;
  subtitle: string;
  track: TrackType;
  xp_earned: number;
  effort_mins: number | null;
  linked_url: string | null;
  completed_at: string;
  orb: Orb | null;
}

export interface TimelineResponse {
  total_completed: number;
  total_xp_logged: number;
  orbs_completed: number;
  pipelines_reviewed: number;
  ideas_shipped: number;
  xp_series: TimelinePoint[];
  events: TimelineEvent[];
}

export interface OrbCompleteResponse {
  orb: Orb;
  profile: Profile;
  xp_awarded: number;
  leveled_up: boolean;
}

export interface Memory {
  id: number;
  content: string;
  ai_summary: string | null;
  tags: string;
  track: TrackType | null;
  pinned: boolean;
  created_at: string;
}

export interface ProposedQuest {
  title: string;
  description: string;
  track: TrackType;
  effort_mins: number;
  xp_reward: number;
}

export interface MemorySynthesizeResponse {
  summary: string;
  engine: "gemini" | "deterministic";
  proposals: ProposedQuest[];
}

export interface ClaimRow {
  row: number;
  claim_id: string;
  service_date: string;
  cdt_code: string | null;
  billed_amount: number;
  provider_region: string;
  reasons: string[];
  triggered_rules: string[];
}

export interface PipelineRun {
  id: number;
  run_key: string | null;
  pipeline_name: string;
  run_status: RunStatus;
  rows_extracted: number;
  rows_loaded: number;
  rows_quarantined: number;
  anomalies: string[];
  loaded_rows?: ClaimRow[];
  quarantined_rows?: ClaimRow[];
  reviewed: boolean;
  review_notes: string | null;
  ran_at: string;
}

export interface PipelineDeckResponse {
  total_runs: number;
  clean_load_rate: number;
  total_anomalies: number;
  unreviewed_runs: number;
  runs: PipelineRun[];
}

export interface PipelineReviewResponse {
  run: PipelineRun;
  profile: Profile;
  xp_awarded: number;
}

export interface IdeaNode {
  id: number;
  title: string;
  category: IdeaCategory;
  track: TrackType;
  stage: IdeaStage;
  notes: string;
  linked_url: string | null;
  updated_at: string;
}

export interface IdeaUpdateResponse {
  idea: IdeaNode;
  profile: Profile;
  xp_awarded: number;
}
