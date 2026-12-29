import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, ExternalLink } from "lucide-react";
import { api, setAuthTokenProvider } from "./api/client";
import { HudBar, type HudAuthUser } from "./components/HudBar";
import { Hyperwidget } from "./components/Hyperwidget";
import { NavDock } from "./components/NavDock";
import { QuickCapture } from "./components/QuickCapture";
import {
  getCurrentIdToken,
  getStandaloneBrowserUrl,
  signInWithGooglePopup,
  signOutFromFirebase,
  subscribeToAuthState,
} from "./lib/firebase";
import { DriftCanvas } from "./pages/DriftCanvas";
import { IdeaForge } from "./pages/IdeaForge";
import { MemoryVault } from "./pages/MemoryVault";
import { PipelineDeck } from "./pages/PipelineDeck";
import { Timeline } from "./pages/Timeline";
import type {
  AuthConfigResponse,
  IdeaCategory,
  IdeaNode,
  IdeaStage,
  LayerId,
  Memory,
  Orb,
  PipelineDeckResponse,
  Profile,
  ProposedQuest,
  TimelineResponse,
  TrackType,
} from "./types/driftos";

const PAGE_TITLES: Record<LayerId, string> = {
  canvas: "Drift Canvas | DriftOS",
  vault: "Memory Vault | DriftOS",
  pipelines: "Pipeline Deck | DriftOS",
  forge: "Idea Forge & Skill Tree | DriftOS",
  timeline: "Completed Timeline | DriftOS",
};

interface ToastState {
  id: number;
  message: string;
  tone: "success" | "error";
}

export default function App() {
  const [activeLayer, setActiveLayer] = useState<LayerId>("canvas");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orbs, setOrbs] = useState<Orb[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [pipelineDeck, setPipelineDeck] = useState<PipelineDeckResponse | null>(null);
  const [ideas, setIdeas] = useState<IdeaNode[]>([]);
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);
  const [authUser, setAuthUser] = useState<HudAuthUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [signInBanner, setSignInBanner] = useState<{
    message: string;
    standaloneUrl: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const authConfigRef = useRef<AuthConfigResponse | null>(null);
  authConfigRef.current = authConfig;

  const [canvasFilter, setCanvasFilter] = useState<TrackType | "all" | "quick">("all");
  const [selectedOrb, setSelectedOrb] = useState<Orb | null>(null);
  const [newOrbModalOpen, setNewOrbModalOpen] = useState(false);

  // Global Brainstorm Hyperwidget state
  const [hyperwidgetExpanded, setHyperwidgetExpanded] = useState(false);
  const [hyperwidgetOrb, setHyperwidgetOrb] = useState<Orb | null>(null);
  const [hyperwidgetIncludeEtl, setHyperwidgetIncludeEtl] = useState(false);

  // Centralized polite toast announcer
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: "success" | "error" = "success") => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3600);
  }, []);

  const handleGoogleSignIn = useCallback(async (): Promise<string | null> => {
    const cfg = authConfigRef.current?.firebase_config ?? null;
    if (!cfg) return null;
    setAuthBusy(true);
    try {
      const result = await signInWithGooglePopup(cfg);
      if (result.user) {
        setSignInBanner(null);
        setAuthUser({
          uid: result.user.uid,
          displayName: result.user.displayName,
          email: result.user.email,
          photoURL: result.user.photoURL,
        });
        notify(`Signed in as ${result.user.displayName || result.user.email}`);
        return await result.user.getIdToken();
      }
      if (result.needsExternalBrowser) {
        setSignInBanner({
          message:
            result.errorMessage ||
            "Open DriftOS in a full browser tab to sign in with Google.",
          standaloneUrl: result.standaloneUrl || getStandaloneBrowserUrl(),
        });
      } else if (result.errorMessage) {
        notify(result.errorMessage, "error");
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [notify]);

  const handleGoogleSignOut = useCallback(async () => {
    const cfg = authConfigRef.current?.firebase_config ?? null;
    setAuthBusy(true);
    try {
      await signOutFromFirebase(cfg);
      setAuthUser(null);
      notify("Signed out of DriftOS.");
    } finally {
      setAuthBusy(false);
    }
  }, [notify]);

  useEffect(() => {
    setAuthTokenProvider(async (promptIfMissing: boolean) => {
      const cfg = authConfigRef.current;
      if (!cfg?.firebase_config) return null;
      const existing = await getCurrentIdToken();
      if (existing) return existing;
      if (!cfg.auth_required || !promptIfMissing) return null;
      const token = await handleGoogleSignIn();
      if (!token) {
        throw new Error("Sign in with Google to save changes in DriftOS.");
      }
      return token;
    });
    return () => setAuthTokenProvider(null);
  }, [handleGoogleSignIn]);

  useEffect(() => {
    if (!authConfig?.firebase_config) {
      setAuthUser(null);
      return;
    }
    const unsub = subscribeToAuthState(authConfig.firebase_config, (user) => {
      if (user) {
        setSignInBanner(null);
        setAuthUser({
          uid: user.uid,
          displayName: user.displayName,
          email: user.email,
          photoURL: user.photoURL,
        });
      } else {
        setAuthUser(null);
      }
    });
    return () => unsub();
  }, [authConfig?.firebase_config]);

  const refreshTimeline = useCallback(async () => {
    try {
      const freshTimeline = await api.getTimeline();
      setTimeline(freshTimeline);
    } catch {
      // non-fatal background timeline sync
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [cfg, p, o, m, d, i, t] = await Promise.all([
        api.getAuthConfig().catch(() => null),
        api.getProfile(),
        api.listOrbs(),
        api.listMemories(),
        api.listPipelines(),
        api.listIdeas(),
        api.getTimeline(),
      ]);
      if (cfg) setAuthConfig(cfg);
      setProfile(p);
      setOrbs(o);
      setMemories(m);
      setPipelineDeck(d);
      setIdeas(i);
      setTimeline(t);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not reach DriftOS API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    document.title = PAGE_TITLES[activeLayer];
  }, [activeLayer]);

  const floatingOrbs = useMemo(
    () => orbs.filter((o) => o.status === "floating"),
    [orbs],
  );
  const snoozedCount = useMemo(
    () => orbs.filter((o) => o.status === "snoozed").length,
    [orbs],
  );
  const latestRun = pipelineDeck?.runs?.[0] ?? null;

  const runWithToastError = useCallback(
    async <T,>(fn: () => Promise<T>, fallbackMsg: string): Promise<T> => {
      try {
        return await fn();
      } catch (err) {
        notify(err instanceof Error ? err.message : fallbackMsg, "error");
        throw err;
      }
    },
    [notify],
  );

  // --- Orb Handlers ---
  const handleCompleteOrb = async (orb: Orb) => {
    await runWithToastError(async () => {
      const res = await api.completeOrb(orb.id);
      setOrbs((prev) => prev.map((o) => (o.id === orb.id ? res.orb : o)));
      setProfile(res.profile);
      if (hyperwidgetOrb?.id === orb.id) {
        setHyperwidgetOrb(null);
      }
      void refreshTimeline();
      notify(
        res.leveled_up
          ? `Level Up! Reached Level ${res.profile.level} (+${res.xp_awarded} XP)`
          : `Completed "${orb.title}" (+${res.xp_awarded} XP) — logged on Timeline!`,
      );
    }, "Could not complete orb.");
  };

  const handleSnoozeOrb = async (orb: Orb) => {
    await runWithToastError(async () => {
      const updated = await api.updateOrb(orb.id, { status: "snoozed" });
      setOrbs((prev) => prev.map((o) => (o.id === orb.id ? updated : o)));
      notify(`Snoozed "${orb.title}" — wake it anytime from the canvas bar.`);
    }, "Could not snooze orb.");
  };

  const handleDeleteOrb = async (orb: Orb) => {
    await runWithToastError(async () => {
      await api.deleteOrb(orb.id);
      setOrbs((prev) => prev.filter((o) => o.id !== orb.id));
      if (selectedOrb?.id === orb.id) {
        setSelectedOrb(null);
      }
      if (hyperwidgetOrb?.id === orb.id) {
        setHyperwidgetOrb(null);
      }
      const refreshedProfile = await api.getProfile();
      setProfile(refreshedProfile);
      notify(`Deleted orb "${orb.title}".`);
    }, "Could not delete orb.");
  };

  const handleShuffleOrbs = async (restoreSnoozed: boolean) => {
    await runWithToastError(async () => {
      await api.shuffleOrbs(restoreSnoozed);
      const refreshed = await api.listOrbs();
      const shuffled = [...refreshed].sort(() => Math.random() - 0.5);
      setOrbs(shuffled);
      notify(restoreSnoozed ? "Snoozed orbs restored & orbit shuffled!" : "Orbit shuffled!");
    }, "Could not shuffle orbs.");
  };

  const handleGuidedOrbCreated = (created: Orb, message: string) => {
    setOrbs((prev) => [created, ...prev]);
    setActiveLayer("canvas");
    setSelectedOrb(created);
    notify(message);
  };

  const handleCreateOrb = async (payload: {
    title: string;
    description: string;
    track: TrackType;
    effort_mins: number;
    xp_reward: number;
  }) => {
    await runWithToastError(async () => {
      const created = await api.createOrb(payload);
      setOrbs((prev) => [created, ...prev]);
      setActiveLayer("canvas");
      setSelectedOrb(created);
      notify(`Launched orb "${created.title}" with step-by-step guide!`);
    }, "Could not create orb.");
  };

  const handleBrainstormOrb = (orb: Orb) => {
    setHyperwidgetOrb(orb);
    setHyperwidgetExpanded(true);
    notify(`Loaded "${orb.title}" into Brainstorm Hyperwidget.`);
  };

  const handleSpawnSubNote = async (orb: Orb, content: string) => {
    await runWithToastError(async () => {
      const saved = await api.createMemory({
        content: `[Orb: ${orb.title}] ${content}`,
        track: orb.track,
      });
      setMemories((prev) => [saved, ...prev]);
      const refreshedProfile = await api.getProfile();
      setProfile(refreshedProfile);
      notify("Sub-note saved to Memory Vault (+4% Momentum)!");
    }, "Could not save sub-note.");
  };

  // --- Memory Handlers ---
  const handleCaptureMemory = async (content: string, pinned: boolean, track?: TrackType) => {
    await runWithToastError(async () => {
      const saved = await api.createMemory({ content, pinned, track });
      setMemories((prev) => [saved, ...prev]);
      const refreshedProfile = await api.getProfile();
      setProfile(refreshedProfile);
      notify("Saved to Memory Vault (+4% Momentum)!");
    }, "Could not save memory.");
  };

  const handleTogglePin = async (memory: Memory) => {
    await runWithToastError(async () => {
      const updated = await api.updateMemory(memory.id, { pinned: !memory.pinned });
      setMemories((prev) => prev.map((m) => (m.id === memory.id ? updated : m)));
    }, "Could not update pin state.");
  };

  const handleDeleteMemory = async (memory: Memory) => {
    await runWithToastError(async () => {
      await api.deleteMemory(memory.id);
      setMemories((prev) => prev.filter((m) => m.id !== memory.id));
      notify("Removed note from Memory Vault.");
    }, "Could not delete memory.");
  };

  const handleConvertMemoryToOrb = async (memory: Memory) => {
    await runWithToastError(async () => {
      const created = await api.convertMemoryToOrb(memory.id);
      setOrbs((prev) => [created, ...prev]);
      notify(`Turned note into floating orb "${created.title}" with guide!`);
    }, "Could not convert memory into orb.");
  };

  const handleSynthesizeMemories = () =>
    runWithToastError(() => api.synthesizeMemories(), "Could not synthesize memories.");

  const handleSpawnProposedQuest = async (quest: ProposedQuest) => {
    await runWithToastError(async () => {
      const created = await api.createOrb({
        title: quest.title,
        description: quest.description,
        track: quest.track,
        effort_mins: quest.effort_mins,
        xp_reward: quest.xp_reward,
        source: "ai_generated",
      });
      setOrbs((prev) => [created, ...prev]);
      notify(`Spawned "${created.title}" onto Drift Canvas with guide!`);
    }, "Could not spawn quest orb.");
  };

  // --- Pipeline Handlers ---
  const handleRefreshPipelines = async () => {
    await runWithToastError(async () => {
      const [deck, freshOrbs, freshProfile, freshTimeline] = await Promise.all([
        api.listPipelines(),
        api.listOrbs(),
        api.getProfile(),
        api.getTimeline(),
      ]);
      setPipelineDeck(deck);
      setOrbs(freshOrbs);
      setProfile(freshProfile);
      setTimeline(freshTimeline);
      notify("Pipeline Deck synced.");
    }, "Could not refresh pipelines.");
  };

  const handleReviewPipeline = async (runId: number, notes: string) => {
    await runWithToastError(async () => {
      const res = await api.reviewPipeline(runId, notes);
      const [deck, freshOrbs, freshTimeline] = await Promise.all([
        api.listPipelines(),
        api.listOrbs(),
        api.getTimeline(),
      ]);
      setPipelineDeck(deck);
      setOrbs(freshOrbs);
      setProfile(res.profile);
      setTimeline(freshTimeline);
      notify(
        res.xp_awarded > 0
          ? `Pipeline reviewed! Earned +${res.xp_awarded} XP — logged on Timeline!`
          : "Updated pipeline review reflection notes.",
      );
    }, "Could not submit pipeline review.");
  };

  // --- Idea Forge Handlers ---
  const handleCreateIdea = async (payload: {
    title: string;
    category: IdeaCategory;
    track: TrackType;
    stage: IdeaStage;
    notes: string;
    linked_url?: string | null;
  }) => {
    await runWithToastError(async () => {
      const created = await api.createIdea(payload);
      setIdeas((prev) => [created, ...prev]);
      if (created.stage === "shipped") {
        void refreshTimeline();
      }
      notify(`Added "${created.title}" to Idea Forge.`);
    }, "Could not add idea.");
  };

  const handleUpdateIdea = async (
    id: number,
    payload: Partial<{
      title: string;
      stage: IdeaStage;
      notes: string;
      linked_url: string | null;
      track: TrackType;
    }>,
  ) => {
    await runWithToastError(async () => {
      const res = await api.updateIdea(id, payload);
      setIdeas((prev) => prev.map((item) => (item.id === id ? res.idea : item)));
      setProfile(res.profile);
      void refreshTimeline();
      notify(
        res.xp_awarded > 0
          ? `Shipped "${res.idea.title}"! (+${res.xp_awarded} XP) — logged on Timeline!`
          : `Updated "${res.idea.title}".`,
      );
    }, "Could not update idea.");
  };

  const handleSpawnIdeaOrb = async (idea: IdeaNode) => {
    await runWithToastError(async () => {
      const created = await api.spawnOrbFromIdea(idea.id);
      setOrbs((prev) => [created, ...prev]);
      notify(`Spawned "${created.title}" onto Drift Canvas with guide!`);
    }, "Could not spawn orb from idea.");
  };

  // --- Hyperwidget URL Settings ---
  const handleSaveHyperwidgetUrls = async (geminiUrl: string, notebookUrl: string) => {
    await runWithToastError(async () => {
      const updated = await api.updateProfile({
        gemini_url: geminiUrl,
        notebook_url: notebookUrl,
      });
      setProfile(updated);
      notify("Saved custom Gemini & NotebookLM links.");
    }, "Could not save Hyperwidget URLs.");
  };

  const handleSelectHudTrack = (track: TrackType) => {
    setActiveLayer("canvas");
    setCanvasFilter((prev) => (prev === track ? "all" : track));
  };

  const cloudPersistence = authConfig?.persistence === "firestore";
  const authEnabled = Boolean(authConfig?.firebase_config);

  return (
    <div className="observatory-bg min-h-screen text-slate-100">
      <HudBar
        profile={profile}
        activeTrackFilter={canvasFilter}
        authEnabled={authEnabled}
        authUser={authUser}
        authBusy={authBusy}
        cloudPersistence={cloudPersistence}
        onSelectTrack={handleSelectHudTrack}
        onOpenNewOrb={() => {
          setActiveLayer("canvas");
          setNewOrbModalOpen(true);
        }}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
      />

      <NavDock
        activeLayer={activeLayer}
        onSelectLayer={setActiveLayer}
        floatingCount={floatingOrbs.length}
        memoriesCount={memories.length}
        unreviewedRunsCount={pipelineDeck?.unreviewed_runs ?? 0}
        ideasCount={ideas.length}
        completedCount={timeline?.total_completed ?? 0}
      />

      <main id="drift-main" tabIndex={-1} className="focus:outline-none">
        {signInBanner && (
          <div
            role="alert"
            className="mx-auto mt-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/45 bg-cyan-500/12 px-4 py-3 text-sm text-cyan-100"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
              {signInBanner.message}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={signInBanner.standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/50 bg-cyan-400/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-400/30"
              >
                <span>Open in Browser to Sign In</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => setSignInBanner(null)}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="mx-auto mt-4 flex max-w-4xl items-center justify-between gap-3 rounded-2xl border border-rose-400/45 bg-rose-500/15 px-4 py-3 text-sm text-rose-100"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {loadError}
            </span>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="rounded-lg border border-rose-300/40 px-3 py-1 text-xs font-semibold hover:bg-rose-400/20"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="mx-auto flex min-h-[28rem] max-w-6xl items-center justify-center px-6">
            <div className="glass-panel flex items-center gap-3 rounded-2xl px-5 py-3.5 text-sm text-slate-200">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-cyan-400" />
              <span>Initializing observatory state...</span>
            </div>
          </div>
        ) : (
          <>
            {activeLayer === "canvas" && (
              <DriftCanvas
                orbs={orbs}
                snoozedCount={snoozedCount}
                selectedOrb={selectedOrb}
                filter={canvasFilter}
                newOrbModalOpen={newOrbModalOpen}
                onChangeFilter={setCanvasFilter}
                onSelectOrb={setSelectedOrb}
                onCompleteOrb={handleCompleteOrb}
                onSnoozeOrb={handleSnoozeOrb}
                onDeleteOrb={handleDeleteOrb}
                onShuffleOrbs={handleShuffleOrbs}
                onGuidedOrbCreated={handleGuidedOrbCreated}
                onBrainstormOrb={handleBrainstormOrb}
                onSpawnSubNote={handleSpawnSubNote}
                onCreateOrb={handleCreateOrb}
                onOpenNewOrbModal={() => setNewOrbModalOpen(true)}
                onCloseNewOrbModal={() => setNewOrbModalOpen(false)}
                onNotifyError={(msg) => notify(msg, "error")}
              />
            )}

            {activeLayer === "vault" && (
              <MemoryVault
                memories={memories}
                aiEnabled={Boolean(profile?.ai_enabled)}
                onCreateMemory={handleCaptureMemory}
                onTogglePin={handleTogglePin}
                onDeleteMemory={handleDeleteMemory}
                onConvertToOrb={handleConvertMemoryToOrb}
                onSynthesize={handleSynthesizeMemories}
                onSpawnProposedQuest={handleSpawnProposedQuest}
                onCopySuccess={(msg) => notify(msg)}
              />
            )}

            {activeLayer === "pipelines" && (
              <PipelineDeck
                deck={pipelineDeck}
                onRefresh={handleRefreshPipelines}
                onReviewRun={handleReviewPipeline}
                onBrainstormRun={() => {
                  setHyperwidgetIncludeEtl(true);
                  setHyperwidgetExpanded(true);
                  notify("Loaded latest ETL log into Brainstorm Hyperwidget.");
                }}
              />
            )}

            {activeLayer === "forge" && (
              <IdeaForge
                ideas={ideas}
                onCreateIdea={handleCreateIdea}
                onUpdateIdea={handleUpdateIdea}
                onSpawnOrb={handleSpawnIdeaOrb}
              />
            )}

            {activeLayer === "timeline" && (
              <Timeline
                timeline={timeline}
                profile={profile}
                cloudPersistence={cloudPersistence}
                onBrainstormOrb={handleBrainstormOrb}
                onCopySuccess={(msg) => notify(msg)}
              />
            )}
          </>
        )}
      </main>

      {/* Persistent Quick Capture docked cleanly on Drift Canvas */}
      {activeLayer === "canvas" && !loading && (
        <QuickCapture onCapture={(content, pinned) => handleCaptureMemory(content, pinned)} />
      )}

      {/* Global Brainstorm Hyperwidget docked bottom-right on every layer */}
      <Hyperwidget
        profile={profile}
        activeOrb={hyperwidgetOrb}
        memories={memories}
        latestRun={latestRun}
        expanded={hyperwidgetExpanded}
        includeEtlLog={hyperwidgetIncludeEtl}
        onToggleExpanded={setHyperwidgetExpanded}
        onToggleIncludeEtlLog={setHyperwidgetIncludeEtl}
        onClearActiveOrb={() => setHyperwidgetOrb(null)}
        onSaveUrls={handleSaveHyperwidgetUrls}
        onNotify={(msg) => notify(msg)}
      />

      {/* Single Centralized Polite Toast Announcer */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed top-24 right-4 z-50 flex flex-col items-end gap-2 sm:right-6"
      >
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className={`glass-panel-strong pointer-events-auto flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium shadow-2xl ${
                toast.tone === "error"
                  ? "border-rose-400/50 text-rose-100"
                  : "border-emerald-400/45 text-emerald-100"
              }`}
            >
              {toast.tone === "error" ? (
                <AlertCircle className="h-4 w-4 text-rose-300" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              )}
              <span>{toast.message}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
