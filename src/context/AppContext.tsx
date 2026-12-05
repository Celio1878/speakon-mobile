import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  createSpeakOnMobileClient,
  probeServerHealth,
  type AuthProvidersResponse,
  type MeResponse,
  type PairingClaimResponse,
  type ReadyResponse,
  type SessionSummaryResponse,
  type SpeakOnMobileClient,
  type TokenResponse,
  type UserProfile,
  type UserSettingsResponse,
} from "@/api/client";
import { i18n } from "@/i18n";
import { DEFAULT_LOOPBACK_SERVER_URL, normalizeServerUrl } from "@/lib/serverUrl";
import {
  clearAuthTokens,
  loadStoredCredentials,
  saveAppLanguage,
  saveAuthTokens,
  savePairingCredentials,
} from "@/storage/secureStore";
import {
  type CachedAnalyticsSnapshot,
  MobileOfflineCache,
  createExpoSqliteDriver,
} from "@/storage/sqliteCache";
import { downloadAndInstallMandarinPack, openOfflinePackDriver } from "@/storage/mandarinPack";
import { MandarinOfflineStore, type MandarinPackManifestInfo } from "@/storage/mandarinStore";

interface AppContextValue {
  isReady: boolean;
  serverUrl: string;
  deviceId: string | null;
  deviceHeader: string | null;
  isPaired: boolean;
  isOnline: boolean;
  latencyMs: number | null;
  readyDiag: ReadyResponse | null;
  providers: AuthProvidersResponse;
  accessToken: string | null;
  user: UserProfile | null;
  settings: UserSettingsResponse | null;
  cachedSessions: SessionSummaryResponse[];
  cachedAnalytics: CachedAnalyticsSnapshot | null;
  useEarpiece: boolean;
  setUseEarpiece: (value: boolean) => void;
  appLanguage: "en" | "pt";
  setAppLanguage: (lang: "en" | "pt") => Promise<void>;
  api: SpeakOnMobileClient;
  cache: MobileOfflineCache;
  mandarinStore: MandarinOfflineStore;
  packInfo: MandarinPackManifestInfo | null;
  pendingMandarinSyncCount: number;
  refreshMandarinState: () => void;
  downloadMandarinPack: (tier: "starter" | "full") => Promise<MandarinPackManifestInfo>;
  flushMandarinSync: (force?: boolean) => Promise<number>;
  checkDesktopHealth: (overrideUrl?: string) => Promise<boolean>;
  configureUsbLoopback: (url?: string) => Promise<boolean>;
  claimLanPairing: (params: { serverUrl: string; code: string; deviceName: string }) => Promise<PairingClaimResponse>;
  applyAuthSession: (res: TokenResponse) => Promise<void>;
  syncAll: () => Promise<void>;
  syncSessionTurns: (sessionId: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const DEFAULT_PROVIDERS: AuthProvidersResponse = {
  email_otp: true,
  apple: false,
  google: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [userDb] = useState(() => createExpoSqliteDriver());
  const [cache] = useState(() => new MobileOfflineCache(userDb));
  const [mandarinStore] = useState(() => new MandarinOfflineStore(userDb, openOfflinePackDriver()));
  const [isReady, setIsReady] = useState(false);

  const [serverUrl, setServerUrl] = useState(DEFAULT_LOOPBACK_SERVER_URL);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [deviceHeader, setDeviceHeader] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [readyDiag, setReadyDiag] = useState<ReadyResponse | null>(null);
  const [providers, setProviders] = useState<AuthProvidersResponse>(DEFAULT_PROVIDERS);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettingsResponse | null>(null);
  const [cachedSessions, setCachedSessions] = useState<SessionSummaryResponse[]>([]);
  const [cachedAnalytics, setCachedAnalytics] = useState<CachedAnalyticsSnapshot | null>(null);
  const [useEarpiece, setUseEarpiece] = useState(false);
  const [appLanguage, setAppLanguageState] = useState<"en" | "pt">("en");

  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const deviceHeaderRef = useRef<string | null>(null);
  accessTokenRef.current = accessToken;
  refreshTokenRef.current = refreshToken;
  deviceHeaderRef.current = deviceHeader;

  const setAppLanguage = useCallback(async (lang: "en" | "pt") => {
    setAppLanguageState(lang);
    await i18n.changeLanguage(lang);
    await saveAppLanguage(lang);
  }, []);

  const handleSessionExpired = useCallback(async () => {
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    setAccessToken(null);
    setRefreshToken(null);
    await clearAuthTokens();
  }, []);

  const handleTokensRotated = useCallback(
    async (tokens: { accessToken: string; refreshToken: string }, nextUser: UserProfile) => {
      accessTokenRef.current = tokens.accessToken;
      refreshTokenRef.current = tokens.refreshToken;
      setAccessToken(tokens.accessToken);
      setRefreshToken(tokens.refreshToken);
      setUser(nextUser);
      await saveAuthTokens(tokens.accessToken, tokens.refreshToken);
    },
    [],
  );

  const api = useMemo(
    () =>
      createSpeakOnMobileClient({
        baseUrl: serverUrl,
        getAccessToken: () => accessTokenRef.current,
        getRefreshToken: () => refreshTokenRef.current,
        getDeviceHeader: () => deviceHeaderRef.current,
        onTokensRotated: handleTokensRotated,
        onSessionExpired: handleSessionExpired,
      }),
    [serverUrl, handleTokensRotated, handleSessionExpired],
  );

  const checkDesktopHealth = useCallback(
    async (overrideUrl?: string): Promise<boolean> => {
      const target = overrideUrl ? normalizeServerUrl(overrideUrl) : serverUrl;
      const res = await probeServerHealth(target, deviceHeaderRef.current);
      setIsOnline(res.ok);
      setLatencyMs(res.latencyMs);
      setReadyDiag(res.ready);
      setProviders(res.providers);
      return res.ok;
    },
    [serverUrl],
  );

  const syncAll = useCallback(async () => {
    if (!accessTokenRef.current) return;
    try {
      const [meRes, sessRes, streakRes, timeRes, pronRes] = await Promise.all([
        api.raw.GET("/api/me"),
        api.raw.GET("/api/sessions"),
        api.raw.GET("/api/analytics/streak"),
        api.raw.GET("/api/analytics/speaking-time"),
        api.raw.GET("/api/analytics/pronunciation"),
      ]);

      if (meRes.response.ok && meRes.data) {
        const me = meRes.data as MeResponse;
        setUser(me.user);
        setSettings(me.settings);
        cache.upsertProfile(me);
      }

      if (sessRes.response.ok && sessRes.data) {
        cache.upsertSessions(sessRes.data);
        setCachedSessions(cache.listSessions());
      }

      const snapshot: CachedAnalyticsSnapshot = {
        streak: streakRes.response.ok && streakRes.data ? streakRes.data : null,
        speakingTime: timeRes.response.ok && timeRes.data ? timeRes.data : null,
        pronunciation: pronRes.response.ok && pronRes.data ? pronRes.data : null,
        updatedAt: new Date().toISOString(),
      };
      cache.upsertAnalytics(snapshot);
      cache.setCursor("last_sync_at", snapshot.updatedAt);
      setCachedAnalytics(snapshot);
      setIsOnline(true);
    } catch {
      // Keep offline cache untouched when server disconnects.
    }
  }, [api, cache]);

  const syncSessionTurns = useCallback(
    async (sessionId: string) => {
      if (!accessTokenRef.current) return;
      try {
        const { data, response } = await api.raw.GET("/api/sessions/{session_id}", {
          params: { path: { session_id: sessionId } },
        });
        if (response.ok && data) {
          cache.upsertSessions([data.session]);
          cache.upsertTurns(sessionId, data.turns);
          setCachedSessions(cache.listSessions());
        }
      } catch {
        // Offline mode reads cached turns directly from SQLite.
      }
    },
    [api, cache],
  );

  const configureUsbLoopback = useCallback(
    async (rawUrl = DEFAULT_LOOPBACK_SERVER_URL): Promise<boolean> => {
      const normalized = normalizeServerUrl(rawUrl);
      setServerUrl(normalized);
      setDeviceId(null);
      setDeviceHeader(null);
      deviceHeaderRef.current = null;
      await savePairingCredentials({
        serverUrl: normalized,
        deviceId: null,
        deviceHeader: null,
      });
      const probe = await probeServerHealth(normalized, null);
      setIsOnline(probe.ok);
      setLatencyMs(probe.latencyMs);
      setReadyDiag(probe.ready);
      setProviders(probe.providers);
      return probe.ok;
    },
    [],
  );

  const claimLanPairing = useCallback(
    async (params: {
      serverUrl: string;
      code: string;
      deviceName: string;
    }): Promise<PairingClaimResponse> => {
      const normalized = normalizeServerUrl(params.serverUrl);
      const claimRes = await fetch(`${normalized}/api/pairing/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: params.code.trim(),
          device_name: params.deviceName.trim() || "SpeakOn Mobile",
        }),
      });
      if (!claimRes.ok) {
        const msg = await claimRes.text();
        throw new Error(msg || `Pairing rejected (${claimRes.status})`);
      }
      const claimed = (await claimRes.json()) as PairingClaimResponse;
      setServerUrl(normalized);
      setDeviceId(claimed.device_id);
      setDeviceHeader(claimed.device_header);
      deviceHeaderRef.current = claimed.device_header;
      await savePairingCredentials({
        serverUrl: normalized,
        deviceId: claimed.device_id,
        deviceHeader: claimed.device_header,
      });

      const probe = await probeServerHealth(normalized, claimed.device_header);
      setIsOnline(probe.ok);
      setLatencyMs(probe.latencyMs);
      setReadyDiag(probe.ready);
      setProviders(probe.providers);
      return claimed;
    },
    [],
  );

  const applyAuthSession = useCallback(
    async (res: TokenResponse) => {
      await handleTokensRotated(
        { accessToken: res.access_token, refreshToken: res.refresh_token },
        res.user,
      );
      await syncAll();
    },
    [handleTokensRotated, syncAll],
  );

  const logout = useCallback(async () => {
    try {
      if (accessTokenRef.current) {
        await api.raw.POST("/api/auth/logout");
      }
    } catch {
      // Allow local sign-out even offline.
    } finally {
      await handleSessionExpired();
      setUser(null);
      setSettings(null);
      setCachedSessions([]);
      setCachedAnalytics(null);
      cache.clearAll();
    }
  }, [api, cache, handleSessionExpired]);

  const deleteAccount = useCallback(async () => {
    const { response } = await api.raw.DELETE("/api/me");
    if (!response.ok) {
      throw new Error(`Account deletion failed (${response.status})`);
    }
    await handleSessionExpired();
    setUser(null);
    setSettings(null);
    setCachedSessions([]);
    setCachedAnalytics(null);
    cache.clearAll();
  }, [api, cache, handleSessionExpired]);

  const [packInfo, setPackInfo] = useState<MandarinPackManifestInfo | null>(null);
  const [pendingMandarinSyncCount, setPendingMandarinSyncCount] = useState(0);

  const refreshMandarinState = useCallback(() => {
    setPackInfo(mandarinStore.getPackInfo());
    const counts = mandarinStore.getPendingQueueCounts();
    setPendingMandarinSyncCount(counts.reviewLogs + counts.writingAttempts + counts.queuedAi);
  }, [mandarinStore]);

  const flushMandarinSync = useCallback(async (force = false): Promise<number> => {
    const counts = mandarinStore.getPendingQueueCounts();
    const totalPending = counts.reviewLogs + counts.writingAttempts + counts.queuedAi;
    if (!accessTokenRef.current) {
      setPendingMandarinSyncCount(totalPending);
      return 0;
    }
    const payload = mandarinStore.buildSyncPayload();
    if (
      !force &&
      payload.review_logs.length === 0 &&
      payload.writing_attempts.length === 0 &&
      payload.queued_ai_requests.length === 0
    ) {
      setPendingMandarinSyncCount(0);
      return 0;
    }
    try {
      const res = await api.syncMandarinDelta(payload);
      mandarinStore.markSynced({
        reviewLogIds: payload.review_logs.map((r) => r.id),
        writingAttemptIds: payload.writing_attempts.map((w) => w.id),
        queuedAiIds: payload.queued_ai_requests.map((q) => q.client_id ?? "").filter(Boolean),
        queuedAiResults: res.queued_ai_results,
        serverStudyItems: res.study_items,
      });
      refreshMandarinState();
      return (
        (res.ingested?.review_logs ?? 0) +
        (res.ingested?.writing_attempts ?? 0) +
        (res.ingested?.queued_ai ?? 0)
      );
    } catch {
      refreshMandarinState();
      return 0;
    }
  }, [api, mandarinStore, refreshMandarinState]);

  const downloadMandarinPack = useCallback(
    async (tier: "starter" | "full"): Promise<MandarinPackManifestInfo> => {
      const token = accessTokenRef.current;
      if (!token) {
        throw new Error("Sign in before downloading the offline Mandarin SQLite pack.");
      }
      const manifest = await api.getPackManifest(tier);
      const installed = await downloadAndInstallMandarinPack({
        serverUrl,
        tier: manifest.tier,
        expectedSha256: manifest.sha256,
        version: manifest.version,
        sizeBytes: manifest.size_bytes,
        accessToken: token,
        deviceHeader: deviceHeaderRef.current,
      });
      mandarinStore.attachPackDriver(installed.driver);
      mandarinStore.savePackInfo(installed.info);
      refreshMandarinState();
      return installed.info;
    },
    [api, mandarinStore, refreshMandarinState, serverUrl],
  );

  useEffect(() => {
    let mounted = true;
    void (async () => {
      // Hydrate offline SQLite cache immediately so airplane mode works instantly.
      const offlineProfile = cache.getProfile();
      if (offlineProfile && mounted) {
        setUser(offlineProfile.user);
        setSettings(offlineProfile.settings);
      }
      if (mounted) {
        setCachedSessions(cache.listSessions());
        setCachedAnalytics(cache.getAnalytics());
        refreshMandarinState();
      }

      const stored = await loadStoredCredentials();
      if (!mounted) return;
      if (stored.nativeLang) {
        setAppLanguageState(stored.nativeLang);
        await i18n.changeLanguage(stored.nativeLang);
      }
      setServerUrl(stored.serverUrl);
      setDeviceId(stored.deviceId);
      setDeviceHeader(stored.deviceHeader);
      deviceHeaderRef.current = stored.deviceHeader;
      setAccessToken(stored.accessToken);
      setRefreshToken(stored.refreshToken);
      accessTokenRef.current = stored.accessToken;
      refreshTokenRef.current = stored.refreshToken;
      setIsReady(true);

      const probe = await probeServerHealth(stored.serverUrl, stored.deviceHeader);
      if (!mounted) return;
      setIsOnline(probe.ok);
      setLatencyMs(probe.latencyMs);
      setReadyDiag(probe.ready);
      setProviders(probe.providers);
      if (probe.ok && stored.accessToken) {
        await syncAll();
        await flushMandarinSync();
      }
    })();

    return () => {
      mounted = false;
    };
  }, [cache, flushMandarinSync, refreshMandarinState, syncAll]);

  useEffect(() => {
    if (isOnline && accessToken) {
      void flushMandarinSync();
    }
  }, [accessToken, flushMandarinSync, isOnline]);

  const isPaired = Boolean(deviceHeader) || serverUrl.includes("127.0.0.1") || serverUrl.includes("localhost");

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      serverUrl,
      deviceId,
      deviceHeader,
      isPaired,
      isOnline,
      latencyMs,
      readyDiag,
      providers,
      accessToken,
      user,
      settings,
      cachedSessions,
      cachedAnalytics,
      useEarpiece,
      setUseEarpiece,
      appLanguage,
      setAppLanguage,
      api,
      cache,
      mandarinStore,
      packInfo,
      pendingMandarinSyncCount,
      refreshMandarinState,
      downloadMandarinPack,
      flushMandarinSync,
      checkDesktopHealth,
      configureUsbLoopback,
      claimLanPairing,
      applyAuthSession,
      syncAll,
      syncSessionTurns,
      logout,
      deleteAccount,
    }),
    [
      isReady,
      serverUrl,
      deviceId,
      deviceHeader,
      isPaired,
      isOnline,
      latencyMs,
      readyDiag,
      providers,
      accessToken,
      user,
      settings,
      cachedSessions,
      cachedAnalytics,
      useEarpiece,
      appLanguage,
      setAppLanguage,
      api,
      cache,
      mandarinStore,
      packInfo,
      pendingMandarinSyncCount,
      refreshMandarinState,
      downloadMandarinPack,
      flushMandarinSync,
      checkDesktopHealth,
      configureUsbLoopback,
      claimLanPairing,
      applyAuthSession,
      syncAll,
      syncSessionTurns,
      logout,
      deleteAccount,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
