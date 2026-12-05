import createClient from "openapi-fetch";
import type { components, paths } from "@/api/schema";

export type AuthProvidersResponse = components["schemas"]["AuthProvidersResponse"];
export type HealthResponse = components["schemas"]["HealthResponse"];
export type ReadyResponse = components["schemas"]["ReadyResponse"];
export type ModelsResponse = components["schemas"]["ModelsResponse"];
export type ModelInfo = components["schemas"]["ModelInfo"];
export type TokenResponse = components["schemas"]["TokenResponse"];
export type MeResponse = components["schemas"]["MeResponse"];
export type UserProfile = components["schemas"]["UserProfile"];
export type UserSettingsResponse = components["schemas"]["UserSettingsResponse"];
export type UserSettingsUpdate = components["schemas"]["UserSettingsUpdate"];
export type RoleplayResponse = components["schemas"]["RoleplayResponse"];
export type SessionSummaryResponse = components["schemas"]["SessionSummaryResponse"];
export type SessionDetailResponse = components["schemas"]["SessionDetailResponse"];
export type TurnResponse = components["schemas"]["TurnResponse"];
export type CorrectionResponse = components["schemas"]["CorrectionResponse"];
export type PronunciationResult = components["schemas"]["PronunciationResult"];
export type StreakResponse = components["schemas"]["StreakResponse"];
export type SpeakingTimeResponse = components["schemas"]["SpeakingTimeResponse"];
export type PronunciationAnalyticsResponse = components["schemas"]["PronunciationAnalyticsResponse"];
export type PairingClaimResponse = components["schemas"]["PairingClaimResponse"];

export class SpeakOnMobileError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = "SpeakOnMobileError";
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function extractApiDetail(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) return detail;
  }
  if (typeof payload === "string" && payload.trim()) return payload;
  return fallback;
}

export interface ServerHealthProbe {
  ok: boolean;
  latencyMs: number | null;
  ready: ReadyResponse | null;
  providers: AuthProvidersResponse;
}

const DEFAULT_PROVIDERS: AuthProvidersResponse = {
  email_otp: true,
  apple: false,
  google: false,
};

/** Measure `/health` RTT latency and collect `/health/ready` + `/api/auth/providers`. */
export async function probeServerHealth(
  baseUrl: string,
  deviceHeader?: string | null,
): Promise<ServerHealthProbe> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const headers: Record<string, string> = {};
    if (deviceHeader) {
      headers["X-SpeakOn-Device"] = deviceHeader;
    }
    const healthRes = await fetch(`${baseUrl}/health`, { signal: controller.signal });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!healthRes.ok) {
      return { ok: false, latencyMs, ready: null, providers: DEFAULT_PROVIDERS };
    }

    const [readyRes, providersRes] = await Promise.all([
      fetch(`${baseUrl}/health/ready`, { headers, signal: controller.signal }),
      fetch(`${baseUrl}/api/auth/providers`, { headers, signal: controller.signal }),
    ]);

    const ready = readyRes.ok ? ((await readyRes.json()) as ReadyResponse) : null;
    const providers = providersRes.ok
      ? ((await providersRes.json()) as AuthProvidersResponse)
      : DEFAULT_PROVIDERS;

    return {
      ok: true,
      latencyMs,
      ready,
      providers,
    };
  } catch {
    return {
      ok: false,
      latencyMs: null,
      ready: null,
      providers: DEFAULT_PROVIDERS,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface MobileClientDeps {
  baseUrl: string;
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  getDeviceHeader: () => string | null;
  onTokensRotated: (tokens: { accessToken: string; refreshToken: string }, user: UserProfile) => Promise<void>;
  onSessionExpired: () => Promise<void>;
}

/**
 * Create typed mobile OpenAPI client injecting `Authorization` and `X-SpeakOn-Device`.
 */
export function createSpeakOnMobileClient(deps: MobileClientDeps) {
  let refreshPromise: Promise<string | null> | null = null;

  async function refreshSession(): Promise<string | null> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const refreshToken = deps.getRefreshToken();
      if (!refreshToken) return null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const devHeader = deps.getDeviceHeader();
      if (devHeader) headers["X-SpeakOn-Device"] = devHeader;
      try {
        const res = await fetch(`${deps.baseUrl}/api/auth/refresh`, {
          method: "POST",
          headers,
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!res.ok) {
          await deps.onSessionExpired();
          return null;
        }
        const data = (await res.json()) as TokenResponse;
        await deps.onTokensRotated(
          { accessToken: data.access_token, refreshToken: data.refresh_token },
          data.user,
        );
        return data.access_token;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  function buildAuthHeaders(extra?: HeadersInit): Headers {
    const headers = new Headers(extra);
    const token = deps.getAccessToken();
    const device = deps.getDeviceHeader();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (device && !headers.has("X-SpeakOn-Device")) {
      headers.set("X-SpeakOn-Device", device);
    }
    return headers;
  }

  const raw = createClient<paths>({
    baseUrl: deps.baseUrl,
    fetch: async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      const firstHeaders = buildAuthHeaders(req.headers);
      let res: Response;
      try {
        res = await fetch(new Request(req, { headers: firstHeaders }));
      } catch (err) {
        throw new SpeakOnMobileError(
          err instanceof Error ? err.message : "Desktop server unreachable",
          0,
          true,
        );
      }

      const isAuthPath =
        req.url.includes("/api/auth/refresh") ||
        req.url.includes("/api/auth/email/") ||
        req.url.includes("/api/auth/apple") ||
        req.url.includes("/api/auth/google");

      if (res.status === 401 && !isAuthPath && deps.getRefreshToken()) {
        const nextToken = await refreshSession();
        if (nextToken) {
          const retryHeaders = buildAuthHeaders(req.headers);
          retryHeaders.set("Authorization", `Bearer ${nextToken}`);
          return fetch(new Request(req, { headers: retryHeaders }));
        }
      }
      return res;
    },
  });

  async function submitTurnMultipart(
    sessionId: string,
    payload: { audioUri?: string; text?: string; model?: string | null },
  ): Promise<TurnResponse> {
    const formData = new FormData();
    if (payload.audioUri) {
      // React Native FormData file descriptor for local audio recordings.
      const rnFile = {
        uri: payload.audioUri,
        name: "turn.m4a",
        type: "audio/m4a",
      } as unknown as Blob;
      formData.append("audio", rnFile);
    }
    if (payload.text && payload.text.trim()) {
      formData.append("text", payload.text.trim());
    }
    if (payload.model) {
      formData.append("model", payload.model);
    }

    const sendOnce = () =>
      fetch(`${deps.baseUrl}/api/sessions/${encodeURIComponent(sessionId)}/turn`, {
        method: "POST",
        headers: buildAuthHeaders(),
        body: formData,
      });

    let res: Response;
    try {
      res = await sendOnce();
      if (res.status === 401 && deps.getRefreshToken()) {
        const refreshed = await refreshSession();
        if (refreshed) {
          res = await sendOnce();
        }
      }
    } catch (err) {
      throw new SpeakOnMobileError(
        err instanceof Error ? err.message : "Desktop server unreachable",
        0,
        true,
      );
    }

    if (!res.ok) {
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = await res.text();
      }
      throw new SpeakOnMobileError(
        extractApiDetail(body, `Voice turn failed (${res.status})`),
        res.status,
      );
    }
    return (await res.json()) as TurnResponse;
  }

  async function dissectSentence(params: {
    text: string;
    nativeLang?: string;
    hskLevel?: number;
    fast?: boolean;
  }) {
    const res = await raw.POST("/api/mandarin/dissect", {
      body: {
        text: params.text,
        native_lang: params.nativeLang ?? "en",
        hsk_level: params.hskLevel ?? 2,
        fast: params.fast ?? false,
      },
    });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to dissect sentence (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as {
      sentence: string;
      traditional: string;
      pinyin: string;
      literal_gloss: string;
      natural_translation: string;
      syntax_summary: string;
      particle_rationale: string;
      segments: Array<{ word: string; pinyin: string; role: string; gloss: string; grammar_note?: string }>;
      grammar_rule_ids: string[];
      cached?: boolean;
    };
  }

  async function compareNuance(params: {
    words: string[];
    nativeLang?: string;
    fast?: boolean;
  }) {
    const res = await raw.POST("/api/mandarin/nuance", {
      body: {
        words: params.words,
        native_lang: params.nativeLang ?? "en",
        fast: params.fast ?? false,
      },
    });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to compare nuance (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as {
      words: string[];
      summary: string;
      register_notes: string;
      cultural_pragmatics?: string;
      profiles?: Array<{
        word: string;
        pinyin: string;
        core_meaning: string;
        usage_register: string;
        grammar_pattern: string;
        when_to_use: string;
      }>;
      examples: Array<{ zh: string; pinyin: string; translation?: string; en?: string; pt?: string }>;
      source: string;
      cached?: boolean;
    };
  }

  async function coachComposition(params: {
    text: string;
    nativeLang?: string;
    hskLevel?: number;
    fast?: boolean;
  }) {
    const res = await raw.POST("/api/mandarin/compose", {
      body: {
        text: params.text,
        native_lang: params.nativeLang ?? "en",
        hsk_level: params.hskLevel ?? 2,
        fast: params.fast ?? false,
      },
    });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to coach composition (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as {
      original: string;
      corrected: string;
      corrected_pinyin: string;
      natural_native: string;
      natural_pinyin: string;
      score: number;
      grammar_feedback: string;
      register_feedback: string;
      rewrites: Array<{ style: string; zh: string; pinyin: string; explanation: string }>;
      cached?: boolean;
    };
  }

  async function generateStory(params: {
    topic: string;
    nativeLang?: string;
    hskLevel?: number;
    lengthSentences?: number;
  }) {
    const res = await raw.POST("/api/mandarin/stories/generate", {
      body: {
        topic: params.topic,
        native_lang: params.nativeLang ?? "en",
        hsk_level: params.hskLevel ?? 2,
        length_sentences: params.lengthSentences ?? 5,
      },
    });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to generate story (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as {
      id: string;
      hsk_level: number;
      topic: string;
      title_zh: string;
      title_en: string;
      title_pt: string;
      sentences: Array<{ simplified: string; traditional: string; pinyin: string; en?: string; pt?: string; translation?: string }>;
    };
  }

  async function getPackManifest(tier: "starter" | "full") {
    const res = await raw.GET("/api/mandarin/offline-pack/manifest", {
      params: { query: { tier } },
    });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to load pack manifest (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as {
      tier: "starter" | "full";
      version: string;
      sha256: string;
      size_bytes: number;
      etag: string;
    };
  }

  async function syncMandarinDelta(body: components["schemas"]["MandarinDeltaSyncRequest"]) {
    const res = await raw.POST("/api/mandarin/sync", { body });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to sync Mandarin delta (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as {
      ingested?: { review_logs?: number; writing_attempts?: number; queued_ai?: number };
      study_items?: Array<Record<string, unknown>>;
      queued_ai_results?: Array<{ client_id?: string | null; kind: string; result: unknown }>;
    };
  }

  async function synthesizeMandarinAudio(text: string, speed = 1.0, voice?: string | null) {
    const res = await raw.POST("/api/mandarin/audio", {
      body: { text, speed, voice: voice ?? null },
    });
    if (!res.response.ok || res.data === undefined) {
      throw new SpeakOnMobileError(
        extractApiDetail(res.error, `Failed to synthesize audio (${res.response.status})`),
        res.response.status,
      );
    }
    return res.data as unknown as { audio_url: string; cached?: boolean };
  }

  return {
    raw,
    submitTurnMultipart,
    dissectSentence,
    compareNuance,
    coachComposition,
    generateStory,
    getPackManifest,
    syncMandarinDelta,
    synthesizeMandarinAudio,
    getRequestHeaders: () => {
      const out: Record<string, string> = {};
      const token = deps.getAccessToken();
      const device = deps.getDeviceHeader();
      if (token) out.Authorization = `Bearer ${token}`;
      if (device) out["X-SpeakOn-Device"] = device;
      return out;
    },
  };
}

export type SpeakOnMobileClient = ReturnType<typeof createSpeakOnMobileClient>;
