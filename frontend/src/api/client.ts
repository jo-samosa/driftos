import type {
  AuthConfigResponse,
  IdeaCategory,
  IdeaNode,
  IdeaStage,
  IdeaUpdateResponse,
  Memory,
  MemorySynthesizeResponse,
  Orb,
  OrbClarifyResponse,
  OrbCompleteResponse,
  OrbStatus,
  PipelineDeckResponse,
  PipelineReviewResponse,
  Profile,
  TimelineResponse,
  TrackType,
} from "../types/driftos";

const API_BASE = "";

type AuthTokenProvider = (promptIfMissing: boolean) => Promise<string | null>;
let authTokenProvider: AuthTokenProvider | null = null;

export function setAuthTokenProvider(provider: AuthTokenProvider | null): void {
  authTokenProvider = provider;
}

const READ_ONLY_POST_PATHS = new Set(["/api/orbs/clarify", "/api/memories/synthesize"]);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const isMutation =
    method !== "GET" && method !== "HEAD" && !READ_ONLY_POST_PATHS.has(path.split("?")[0]);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };

  if (isMutation && authTokenProvider) {
    const token = await authTokenProvider(true);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (typeof errBody?.detail === "string") {
        detail = errBody.detail;
      }
    } catch {
      // keep status message
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  getAuthConfig: () => request<AuthConfigResponse>("/api/auth/config"),

  getProfile: () => request<Profile>("/api/profile"),

  updateProfile: (payload: { notebook_url?: string; gemini_url?: string }) =>
    request<Profile>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listOrbs: (params?: { status?: OrbStatus; track?: TrackType; max_effort?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.track) query.set("track", params.track);
    if (params?.max_effort !== undefined) query.set("max_effort", String(params.max_effort));
    const qs = query.toString();
    return request<Orb[]>(`/api/orbs${qs ? `?${qs}` : ""}`);
  },

  createOrb: (payload: {
    title: string;
    description?: string;
    track: TrackType;
    effort_mins: number;
    xp_reward: number;
    source?: "manual" | "ai_generated" | "etl_webhook";
  }) =>
    request<Orb>("/api/orbs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateOrb: (
    id: number,
    payload: Partial<Pick<Orb, "title" | "description" | "track" | "effort_mins" | "xp_reward" | "status" | "pos_x" | "pos_y">>,
  ) =>
    request<Orb>(`/api/orbs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteOrb: (id: number) =>
    request<void>(`/api/orbs/${id}`, {
      method: "DELETE",
    }),

  completeOrb: (id: number) =>
    request<OrbCompleteResponse>(`/api/orbs/${id}/complete`, {
      method: "POST",
    }),

  shuffleOrbs: (restoreSnoozed = false) =>
    request<Orb[]>("/api/orbs/shuffle", {
      method: "POST",
      body: JSON.stringify({ restore_snoozed: restoreSnoozed }),
    }),

  spawnOrbFromMemories: () =>
    request<Orb>("/api/orbs/spawn-from-memories", {
      method: "POST",
    }),

  clarifyOrb: (payload: { idea?: string; track?: TrackType; from_memories?: boolean }) =>
    request<OrbClarifyResponse>("/api/orbs/clarify", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateOrb: (payload: {
    idea?: string;
    track?: TrackType;
    from_memories?: boolean;
    answers: Record<string, string>;
    effort_mins?: number;
    xp_reward?: number;
  }) =>
    request<Orb>("/api/orbs/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTimeline: () => request<TimelineResponse>("/api/timeline"),

  listMemories: (params?: { q?: string; track?: TrackType; pinned?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.q) query.set("q", params.q);
    if (params?.track) query.set("track", params.track);
    if (params?.pinned !== undefined) query.set("pinned", String(params.pinned));
    const qs = query.toString();
    return request<Memory[]>(`/api/memories${qs ? `?${qs}` : ""}`);
  },

  createMemory: (payload: { content: string; tags?: string; track?: TrackType; pinned?: boolean }) =>
    request<Memory>("/api/memories", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateMemory: (
    id: number,
    payload: Partial<{ content: string; tags: string; track: TrackType; pinned: boolean }>,
  ) =>
    request<Memory>(`/api/memories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteMemory: (id: number) =>
    request<void>(`/api/memories/${id}`, {
      method: "DELETE",
    }),

  convertMemoryToOrb: (id: number) =>
    request<Orb>(`/api/memories/${id}/to-orb`, {
      method: "POST",
    }),

  synthesizeMemories: () =>
    request<MemorySynthesizeResponse>("/api/memories/synthesize", {
      method: "POST",
    }),

  listPipelines: () => request<PipelineDeckResponse>("/api/pipelines"),

  reviewPipeline: (id: number, reviewNotes: string) =>
    request<PipelineReviewResponse>(`/api/pipelines/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ review_notes: reviewNotes }),
    }),

  listIdeas: (params?: { category?: IdeaCategory; track?: TrackType; stage?: IdeaStage }) => {
    const query = new URLSearchParams();
    if (params?.category) query.set("category", params.category);
    if (params?.track) query.set("track", params.track);
    if (params?.stage) query.set("stage", params.stage);
    const qs = query.toString();
    return request<IdeaNode[]>(`/api/ideas${qs ? `?${qs}` : ""}`);
  },

  createIdea: (payload: {
    title: string;
    category: IdeaCategory;
    track: TrackType;
    stage: IdeaStage;
    notes: string;
    linked_url?: string | null;
  }) =>
    request<IdeaNode>("/api/ideas", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateIdea: (
    id: number,
    payload: Partial<{
      title: string;
      category: IdeaCategory;
      track: TrackType;
      stage: IdeaStage;
      notes: string;
      linked_url: string | null;
    }>,
  ) =>
    request<IdeaUpdateResponse>(`/api/ideas/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteIdea: (id: number) =>
    request<void>(`/api/ideas/${id}`, {
      method: "DELETE",
    }),

  spawnOrbFromIdea: (id: number) =>
    request<Orb>(`/api/ideas/${id}/spawn-orb`, {
      method: "POST",
    }),
};
