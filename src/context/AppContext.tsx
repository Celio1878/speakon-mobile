import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { NeuralTtsEngine } from "@/engine/neuralTtsEngine";
import { OnDeviceTtsService } from "@/engine/ttsService";
import { OnDeviceTurnOrchestrator } from "@/engine/turnOrchestrator";
import { i18n } from "@/i18n";
import type { SpeakOnLangCode } from "@/lib/languages";
import { MODEL_ARTIFACTS, recommendTierForMemory } from "@/models/catalog";
import { pickSingleFileSafely } from "@/models/filePicker";
import { INITIAL_DOWNLOAD_STATE, ModelManager } from "@/models/modelManager";
import {
  INITIAL_VOICE_DOWNLOAD_STATE,
  VoicePackManager,
} from "@/models/voicePackManager";
import {
  downloadAndInstallPublicMandarinPack,
  fetchPublicPackManifest,
  importLocalMandarinPack,
  openOfflinePackDriver,
} from "@/storage/mandarinPack";
import { MandarinOfflineStore, type MandarinPackManifestInfo } from "@/storage/mandarinStore";
import { loadAppLanguage, saveAppLanguage } from "@/storage/secureStore";
import { LocalSpeakOnDb, createExpoSqliteDriver } from "@/storage/sqliteCache";
import type {
  DownloadProgressState,
  InstalledModelState,
  InstalledVoicePackState,
  LocalAnalyticsSnapshot,
  LocalProfile,
  ModelTierId,
  RuntimeMemoryMode,
  SessionSummary,
  UserSettings,
  VoiceDownloadProgressState,
  VoicePreference,
} from "@/types/domain";

interface AppContextValue {
  isReady: boolean;
  db: LocalSpeakOnDb;
  mandarinStore: MandarinOfflineStore;
  modelManager: ModelManager;
  tts: OnDeviceTtsService;
  orchestrator: OnDeviceTurnOrchestrator;
  deviceRamBytes: number | null;
  recommendedTier: ModelTierId;
  profile: LocalProfile;
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => UserSettings;
  sessions: SessionSummary[];
  refreshSessions: () => void;
  activeSessionId: string;
  setActiveSessionId: (sessionId: string) => void;
  analytics: LocalAnalyticsSnapshot;
  refreshAnalytics: () => void;
  installedModels: InstalledModelState[];
  refreshModels: () => void;
  hasActiveLlm: boolean;
  hasActiveStt: boolean;
  downloadProgress: DownloadProgressState;
  downloadTier: (tier: ModelTierId) => Promise<void>;
  reinstallTier: (tier: ModelTierId) => Promise<void>;
  pauseDownload: () => Promise<void>;
  resumeDownload: () => Promise<void>;
  cancelDownload: () => void;
  importLocalModel: () => Promise<InstalledModelState | null>;
  scanPreloadedModels: () => Promise<number>;
  deleteModelTier: (tier: ModelTierId) => Promise<void>;
  activateTier: (tier: ModelTierId) => Promise<void>;
  setMemoryMode: (mode: RuntimeMemoryMode) => void;
  neuralTtsSupported: boolean;
  installedVoicePacks: InstalledVoicePackState[];
  voiceDownloadProgress: VoiceDownloadProgressState;
  downloadVoicePack: (packId: string) => Promise<void>;
  deleteVoicePack: (packId: string) => Promise<void>;
  cancelVoiceDownload: () => void;
  setVoicePreference: (lang: SpeakOnLangCode, pref: VoicePreference | null) => void;
  packInfo: MandarinPackManifestInfo | null;
  refreshMandarinState: () => void;
  downloadMandarinPack: (tier: "starter" | "full") => Promise<MandarinPackManifestInfo>;
  importMandarinPackFile: () => Promise<MandarinPackManifestInfo | null>;
  exportBackup: () => Promise<void>;
  importBackup: () => Promise<{ sessions: number; turns: number } | null>;
  resetAllProgress: () => Promise<void>;
  useEarpiece: boolean;
  setUseEarpiece: (value: boolean) => void;
  appLanguage: "en" | "pt";
  setAppLanguage: (lang: "en" | "pt") => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [userDb] = useState(() => createExpoSqliteDriver());
  const [db] = useState(() => new LocalSpeakOnDb(userDb));
  const [mandarinStore] = useState(() => new MandarinOfflineStore(userDb, openOfflinePackDriver()));
  const [modelManager] = useState(() => new ModelManager(db));
  const [neuralEngine] = useState(() => new NeuralTtsEngine());
  const [voicePackManager] = useState(() => {
    const mgr = new VoicePackManager(db);
    mgr.registerDeleteHook((packId) => neuralEngine.unloadIfMatching(packId));
    return mgr;
  });
  const [tts] = useState(
    () =>
      new OnDeviceTtsService({
        neuralEngine,
        voicePackManager,
        getVoicePreference: (lang) => db.getSettings().voice_preferences[lang],
      }),
  );

  const deviceRamBytes = Device.totalMemory ?? null;
  const hwRecommendation = useMemo(() => recommendTierForMemory(deviceRamBytes), [deviceRamBytes]);

  const [orchestrator] = useState(
    () =>
      new OnDeviceTurnOrchestrator({
        db,
        modelManager,
        tts,
        recommendedThreads: hwRecommendation.recommendedThreads,
      }),
  );

  const [isReady, setIsReady] = useState(false);
  const [profile, setProfile] = useState<LocalProfile>(() => db.getProfile());
  const [settings, setSettings] = useState<UserSettings>(() => db.getSettings());
  const [sessions, setSessions] = useState<SessionSummary[]>(() => db.listSessions());
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [analytics, setAnalytics] = useState<LocalAnalyticsSnapshot>(() => db.computeAnalyticsSnapshot());
  const [installedModels, setInstalledModels] = useState<InstalledModelState[]>(() => modelManager.listInstalled());
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressState>(INITIAL_DOWNLOAD_STATE);
  const [installedVoicePacks, setInstalledVoicePacks] = useState<InstalledVoicePackState[]>(() =>
    voicePackManager.listInstalled(),
  );
  const [voiceDownloadProgress, setVoiceDownloadProgress] = useState<VoiceDownloadProgressState>(
    INITIAL_VOICE_DOWNLOAD_STATE,
  );
  const [packInfo, setPackInfo] = useState<MandarinPackManifestInfo | null>(() => mandarinStore.getPackInfo());
  const [useEarpiece, setUseEarpiece] = useState(false);
  const [appLanguage, setAppLanguageState] = useState<"en" | "pt">("en");

  const refreshSessions = useCallback(() => {
    setSessions(db.listSessions());
  }, [db]);

  const refreshAnalytics = useCallback(() => {
    setAnalytics(db.computeAnalyticsSnapshot());
  }, [db]);

  const refreshModels = useCallback(() => {
    setInstalledModels(modelManager.listInstalled());
    setSettings(db.getSettings());
  }, [db, modelManager]);

  const refreshMandarinState = useCallback(() => {
    setPackInfo(mandarinStore.getPackInfo());
    setAnalytics(db.computeAnalyticsSnapshot());
  }, [db, mandarinStore]);

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      const next = db.updateSettings(patch);
      setSettings(next);
      return next;
    },
    [db],
  );

  const setAppLanguage = useCallback(async (lang: "en" | "pt") => {
    setAppLanguageState(lang);
    await i18n.changeLanguage(lang);
    await saveAppLanguage(lang);
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const storedLang = await loadAppLanguage();
      if (mounted && storedLang) {
        setAppLanguageState(storedLang);
        await i18n.changeLanguage(storedLang);
      }

      // First boot defaults recommended memoryMode & tier automatically without overwriting explicit choices.
      const prof = db.getProfile();
      if (!prof.onboarding_completed) {
        const nextSettings = db.updateSettings({
          active_tier: hwRecommendation.tier,
          memory_mode: hwRecommendation.memoryMode,
        });
        const nextProf = db.updateProfile({ onboarding_completed: true });
        if (mounted) {
          setSettings(nextSettings);
          setProfile(nextProf);
        }
      }

      await modelManager.scanPreloadedModels().catch(() => []);
      if (mounted) {
        setInstalledModels(modelManager.listInstalled());
        setInstalledVoicePacks(voicePackManager.listInstalled());
        setSessions(db.listSessions());
        setAnalytics(db.computeAnalyticsSnapshot());
        setPackInfo(mandarinStore.getPackInfo());
        setIsReady(true);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [db, hwRecommendation.memoryMode, hwRecommendation.tier, mandarinStore, modelManager]);

  const downloadTier = useCallback(
    async (tier: ModelTierId) => {
      try {
        await modelManager.downloadTier(tier, (state) => {
          setDownloadProgress(state);
        });
      } catch (err) {
        setDownloadProgress({
          ...INITIAL_DOWNLOAD_STATE,
          phase: "error",
          errorMessage: err instanceof Error ? err.message : "Download failed",
        });
        throw err;
      } finally {
        refreshModels();
      }
    },
    [modelManager, refreshModels],
  );

  const reinstallTier = useCallback(
    async (tier: ModelTierId) => {
      try {
        await modelManager.reinstallTier(tier, (state) => {
          setDownloadProgress(state);
        });
      } catch (err) {
        setDownloadProgress({
          ...INITIAL_DOWNLOAD_STATE,
          phase: "error",
          errorMessage: err instanceof Error ? err.message : "Reinstall failed",
        });
        throw err;
      } finally {
        refreshModels();
      }
    },
    [modelManager, refreshModels],
  );

  const pauseDownload = useCallback(async () => {
    await modelManager.pauseDownload((state) => {
      setDownloadProgress((prev) => ({
        ...prev,
        phase: state.phase,
      }));
    });
  }, [modelManager]);

  const resumeDownload = useCallback(async () => {
    await modelManager.resumeDownload();
  }, [modelManager]);

  const cancelDownload = useCallback(() => {
    modelManager.cancelDownload();
    setDownloadProgress(INITIAL_DOWNLOAD_STATE);
  }, [modelManager]);

  const importLocalModel = useCallback(async () => {
    const imported = await modelManager.importLocalModel();
    refreshModels();
    return imported;
  }, [modelManager, refreshModels]);

  const scanPreloadedModels = useCallback(async () => {
    const found = await modelManager.scanPreloadedModels();
    refreshModels();
    return found.length;
  }, [modelManager, refreshModels]);

  const deleteModelTier = useCallback(
    async (tier: ModelTierId) => {
      await modelManager.deleteTier(tier);
      refreshModels();
    },
    [modelManager, refreshModels],
  );

  const activateTier = useCallback(
    async (tier: ModelTierId) => {
      await modelManager.activateTier(tier);
      refreshModels();
      if (db.getSettings().memory_mode === "resident") {
        void orchestrator.warmupModels().catch(() => undefined);
      }
    },
    [db, modelManager, orchestrator, refreshModels],
  );

  const setMemoryMode = useCallback(
    (mode: RuntimeMemoryMode) => {
      updateSettings({ memory_mode: mode });
    },
    [updateSettings],
  );

  const neuralTtsSupported = useMemo(() => neuralEngine.isNativeSupported(), [neuralEngine]);

  const downloadVoicePack = useCallback(
    async (packId: string) => {
      try {
        const next = await voicePackManager.downloadPack(packId, (state) => {
          setVoiceDownloadProgress(state);
        });
        setInstalledVoicePacks(next);
      } catch (err) {
        setVoiceDownloadProgress({
          ...INITIAL_VOICE_DOWNLOAD_STATE,
          phase: "error",
          errorMessage: err instanceof Error ? err.message : "Voice download failed",
        });
        throw err;
      }
    },
    [voicePackManager],
  );

  const deleteVoicePack = useCallback(
    async (packId: string) => {
      await voicePackManager.deletePack(packId);
      setInstalledVoicePacks(voicePackManager.listInstalled());
      const currentPrefs = { ...db.getSettings().voice_preferences };
      let changed = false;
      for (const [langKey, pref] of Object.entries(currentPrefs)) {
        if (pref?.packId === packId) {
          delete currentPrefs[langKey as SpeakOnLangCode];
          changed = true;
        }
      }
      if (changed) {
        updateSettings({ voice_preferences: currentPrefs });
      }
    },
    [db, updateSettings, voicePackManager],
  );

  const cancelVoiceDownload = useCallback(() => {
    voicePackManager.cancelDownload();
    setVoiceDownloadProgress(INITIAL_VOICE_DOWNLOAD_STATE);
  }, [voicePackManager]);

  const setVoicePreference = useCallback(
    (lang: SpeakOnLangCode, pref: VoicePreference | null) => {
      const nextPrefs = { ...db.getSettings().voice_preferences };
      if (!pref) {
        delete nextPrefs[lang];
      } else {
        nextPrefs[lang] = pref;
      }
      updateSettings({ voice_preferences: nextPrefs });
    },
    [db, updateSettings],
  );

  const downloadMandarinPack = useCallback(
    async (tier: "starter" | "full") => {
      const manifest = await fetchPublicPackManifest();
      const entry = manifest[tier];
      if (!entry) {
        throw new Error(`No ${tier} Mandarin pack found in public manifest.`);
      }
      const installed = await downloadAndInstallPublicMandarinPack({ entry });
      mandarinStore.attachPackDriver(installed.driver);
      mandarinStore.savePackInfo(installed.info);
      refreshMandarinState();
      return installed.info;
    },
    [mandarinStore, refreshMandarinState],
  );

  const importMandarinPackFile = useCallback(async () => {
    const imported = await importLocalMandarinPack("full");
    if (!imported) return null;
    mandarinStore.attachPackDriver(imported.driver);
    mandarinStore.savePackInfo(imported.info);
    refreshMandarinState();
    return imported.info;
  }, [mandarinStore, refreshMandarinState]);

  const exportBackup = useCallback(async () => {
    const json = db.exportBackupJson();
    const outFile = new File(Paths.cache, `speakon-backup-${Date.now()}.json`);
    outFile.write(json);
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(outFile.uri, {
        mimeType: "application/json",
        dialogTitle: "SpeakOn Backup",
      });
    }
  }, [db]);

  const importBackup = useCallback(async () => {
    const picked = await pickSingleFileSafely();
    if (!picked) return null;
    const raw = await picked.text();
    const summary = db.importBackupJson(raw);
    setProfile(db.getProfile());
    setSettings(db.getSettings());
    refreshSessions();
    refreshAnalytics();
    return summary;
  }, [db, refreshAnalytics, refreshSessions]);

  const resetAllProgress = useCallback(async () => {
    tts.stop();
    db.resetConversationAndProgress();
    refreshSessions();
    refreshAnalytics();
  }, [db, refreshAnalytics, refreshSessions, tts]);

  const hasActiveLlm = Boolean(
    installedModels.find((m) => m.kind === "llm" && (m.id === settings.active_llm_id || m.id in MODEL_ARTIFACTS)),
  );
  const hasActiveStt = Boolean(
    installedModels.find((m) => m.kind === "stt" && (m.id === settings.active_stt_id || m.id in MODEL_ARTIFACTS)),
  );

  useEffect(() => {
    if (isReady && settings.memory_mode === "resident" && (hasActiveLlm || hasActiveStt)) {
      void orchestrator.warmupModels().catch(() => undefined);
    }
  }, [isReady, hasActiveLlm, hasActiveStt, settings.memory_mode, orchestrator]);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      db,
      mandarinStore,
      modelManager,
      tts,
      orchestrator,
      deviceRamBytes,
      recommendedTier: hwRecommendation.tier,
      profile,
      settings,
      updateSettings,
      sessions,
      refreshSessions,
      activeSessionId,
      setActiveSessionId,
      analytics,
      refreshAnalytics,
      installedModels,
      refreshModels,
      hasActiveLlm,
      hasActiveStt,
      downloadProgress,
      downloadTier,
      reinstallTier,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      importLocalModel,
      scanPreloadedModels,
      deleteModelTier,
      activateTier,
      setMemoryMode,
      neuralTtsSupported,
      installedVoicePacks,
      voiceDownloadProgress,
      downloadVoicePack,
      deleteVoicePack,
      cancelVoiceDownload,
      setVoicePreference,
      packInfo,
      refreshMandarinState,
      downloadMandarinPack,
      importMandarinPackFile,
      exportBackup,
      importBackup,
      resetAllProgress,
      useEarpiece,
      setUseEarpiece,
      appLanguage,
      setAppLanguage,
    }),
    [
      isReady,
      db,
      mandarinStore,
      modelManager,
      tts,
      orchestrator,
      deviceRamBytes,
      hwRecommendation.tier,
      profile,
      settings,
      updateSettings,
      sessions,
      refreshSessions,
      activeSessionId,
      setActiveSessionId,
      analytics,
      refreshAnalytics,
      installedModels,
      refreshModels,
      hasActiveLlm,
      hasActiveStt,
      downloadProgress,
      downloadTier,
      reinstallTier,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      importLocalModel,
      scanPreloadedModels,
      deleteModelTier,
      activateTier,
      setMemoryMode,
      neuralTtsSupported,
      installedVoicePacks,
      voiceDownloadProgress,
      downloadVoicePack,
      deleteVoicePack,
      cancelVoiceDownload,
      setVoicePreference,
      packInfo,
      refreshMandarinState,
      downloadMandarinPack,
      importMandarinPackFile,
      exportBackup,
      importBackup,
      resetAllProgress,
      useEarpiece,
      appLanguage,
      setAppLanguage,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
