import { buildSeedRoleplays } from "@/data/roleplaySeeds";
import type { ConversationStyle } from "@/engine/prompts";
import { sanitizeAssistantText } from "@/engine/speechGuards";
import type { VadPatiencePreset } from "@/engine/vadPure";
import type { CefrLevel, SpeakOnLangCode } from "@/lib/languages";
import type { SqliteDriver } from "@/storage/sqliteTypes";
import type {
  GrammarCorrection,
  InstalledModelState,
  InstalledVoicePackState,
  LocalAnalyticsSnapshot,
  LocalProfile,
  MessageTurn,
  ModelArtifactKind,
  ModelTierId,
  NeuralVoiceEngineType,
  PronunciationAnalytics,
  PronunciationResult,
  RoleplayPreset,
  RuntimeMemoryMode,
  SessionSummary,
  SpeakOnBackupPayload,
  SpeakingTimeStats,
  StreakStats,
  TurnLatencyMs,
  UserSettings,
  VoicePreference,
} from "@/types/domain";

export const LOCAL_DB_SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS local_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT 'Learner',
  created_at TEXT NOT NULL,
  onboarding_completed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  native_lang TEXT NOT NULL DEFAULT 'en',
  target_lang TEXT NOT NULL DEFAULT 'en',
  script TEXT NOT NULL DEFAULT 'simplified',
  hands_free INTEGER NOT NULL DEFAULT 0,
  vad_patience TEXT NOT NULL DEFAULT 'natural',
  conversation_style TEXT NOT NULL DEFAULT 'chat',
  tts_speed REAL NOT NULL DEFAULT 1.0,
  active_tier TEXT NOT NULL DEFAULT 'balanced',
  active_llm_id TEXT,
  active_stt_id TEXT,
  memory_mode TEXT NOT NULL DEFAULT 'resident',
  voice_preferences_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roleplay_presets (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  language TEXT NOT NULL,
  tier INTEGER NOT NULL,
  cefr_level TEXT NOT NULL,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  system_directive TEXT NOT NULL,
  starter_prompt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  target_language TEXT NOT NULL,
  native_language TEXT NOT NULL,
  cefr_level TEXT NOT NULL,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  roleplay_preset_id TEXT,
  model_name TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  user_text TEXT NOT NULL,
  assistant_reply TEXT NOT NULL,
  translation TEXT NOT NULL DEFAULT '',
  pinyin TEXT,
  hanzi TEXT,
  user_audio_uri TEXT,
  corrections_json TEXT NOT NULL DEFAULT '[]',
  corrections_checked INTEGER NOT NULL DEFAULT 0,
  pronunciation_json TEXT,
  suggested_followups_json TEXT NOT NULL DEFAULT '[]',
  latency_json TEXT NOT NULL DEFAULT '{}',
  duration_sec REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_turns_session_idx
  ON turns (session_id, turn_index);

CREATE TABLE IF NOT EXISTS installed_models (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  tier TEXT NOT NULL,
  filename TEXT NOT NULL,
  file_uri TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  installed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS installed_voice_packs (
  id TEXT PRIMARY KEY,
  engine TEXT NOT NULL,
  dir_uri TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  installed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function generateId(): string {
  const randomUuid = globalThis.crypto?.randomUUID?.bind(globalThis.crypto);
  if (randomUuid) return randomUuid();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4000-8000-000000000000`;
}

function isoDateUtc(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function addDaysUtc(dayStr: string, delta: number): string {
  const d = new Date(`${dayStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/**
 * Primary standalone local database backed by SQLite WAL (`expo-sqlite` on device, `bun:sqlite` in tests).
 */
export class LocalSpeakOnDb {
  private readonly db: SqliteDriver;

  constructor(driver: SqliteDriver) {
    this.db = driver;
    this.db.execSync(LOCAL_DB_SCHEMA_SQL);
    this.ensureMigrations();
    this.ensureDefaults();
    this.seedRoleplays();
  }

  private ensureMigrations(): void {
    const turnCols = this.db.getAllSync<{ name: string }>("PRAGMA table_info(turns)");
    if (!turnCols.some((c) => c.name === "corrections_checked")) {
      this.db.execSync("ALTER TABLE turns ADD COLUMN corrections_checked INTEGER NOT NULL DEFAULT 0");
    }

    const settingCols = this.db.getAllSync<{ name: string }>("PRAGMA table_info(user_settings)");
    if (!settingCols.some((c) => c.name === "vad_patience")) {
      this.db.execSync(
        "ALTER TABLE user_settings ADD COLUMN vad_patience TEXT NOT NULL DEFAULT 'natural'",
      );
    }
    if (!settingCols.some((c) => c.name === "conversation_style")) {
      this.db.execSync(
        "ALTER TABLE user_settings ADD COLUMN conversation_style TEXT NOT NULL DEFAULT 'chat'",
      );
    }
    if (!settingCols.some((c) => c.name === "voice_preferences_json")) {
      this.db.execSync(
        "ALTER TABLE user_settings ADD COLUMN voice_preferences_json TEXT NOT NULL DEFAULT '{}'",
      );
    }
  }

  private ensureDefaults(): void {
    const now = new Date().toISOString();
    const prof = this.db.getFirstSync<{ id: number }>("SELECT id FROM local_profile WHERE id = 1");
    if (!prof) {
      this.db.runSync(
        "INSERT INTO local_profile (id, display_name, created_at, onboarding_completed) VALUES (1, 'Learner', ?, 0)",
        [now],
      );
    }
    const prefs = this.db.getFirstSync<{ id: number }>("SELECT id FROM user_settings WHERE id = 1");
    if (!prefs) {
      this.db.runSync(
        `INSERT INTO user_settings (id, native_lang, target_lang, script, hands_free, vad_patience, conversation_style, tts_speed, active_tier, active_llm_id, active_stt_id, memory_mode, voice_preferences_json, updated_at)
         VALUES (1, 'en', 'en', 'simplified', 0, 'natural', 'chat', 1.0, 'balanced', NULL, NULL, 'resident', '{}', ?)`,
        [now],
      );
    }
  }

  private seedRoleplays(): void {
    for (const preset of buildSeedRoleplays()) {
      this.db.runSync(
        `INSERT INTO roleplay_presets (id, slug, language, tier, cefr_level, topic, title, description, system_directive, starter_prompt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(slug) DO NOTHING`,
        [
          preset.id,
          preset.slug,
          preset.language,
          preset.tier,
          preset.cefr_level,
          preset.topic,
          preset.title,
          preset.description,
          preset.system_directive,
          preset.starter_prompt,
        ],
      );
    }
  }

  getProfile(): LocalProfile {
    const row = this.db.getFirstSync<{
      display_name: string;
      created_at: string;
      onboarding_completed: number;
    }>("SELECT display_name, created_at, onboarding_completed FROM local_profile WHERE id = 1");
    if (!row) {
      return { display_name: "Learner", created_at: new Date().toISOString(), onboarding_completed: false };
    }
    return {
      display_name: row.display_name,
      created_at: row.created_at,
      onboarding_completed: Boolean(row.onboarding_completed),
    };
  }

  updateProfile(patch: Partial<LocalProfile>): LocalProfile {
    const cur = this.getProfile();
    const next: LocalProfile = {
      display_name: patch.display_name?.trim() || cur.display_name,
      created_at: patch.created_at ?? cur.created_at,
      onboarding_completed: patch.onboarding_completed ?? cur.onboarding_completed,
    };
    this.db.runSync(
      `INSERT INTO local_profile (id, display_name, created_at, onboarding_completed)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         display_name = excluded.display_name,
         onboarding_completed = excluded.onboarding_completed`,
      [next.display_name, next.created_at, next.onboarding_completed ? 1 : 0],
    );
    return next;
  }

  getSettings(): UserSettings {
    const row = this.db.getFirstSync<{
      native_lang: string;
      target_lang: string;
      script: string;
      hands_free: number;
      vad_patience?: string;
      conversation_style?: string;
      tts_speed: number;
      active_tier: string;
      active_llm_id: string | null;
      active_stt_id: string | null;
      memory_mode: string;
      voice_preferences_json?: string;
      updated_at: string;
    }>("SELECT * FROM user_settings WHERE id = 1");
    if (!row) {
      return {
        native_lang: "en",
        target_lang: "en",
        script: "simplified",
        hands_free: false,
        vad_patience: "natural",
        conversation_style: "chat",
        tts_speed: 1.0,
        active_tier: "balanced",
        active_llm_id: null,
        active_stt_id: null,
        memory_mode: "resident",
        voice_preferences: {},
        updated_at: new Date().toISOString(),
      };
    }
    let parsedVoicePrefs: Partial<Record<SpeakOnLangCode, VoicePreference>> = {};
    try {
      const rawObj = JSON.parse(row.voice_preferences_json || "{}");
      if (rawObj && typeof rawObj === "object" && !Array.isArray(rawObj)) {
        parsedVoicePrefs = rawObj as Partial<Record<SpeakOnLangCode, VoicePreference>>;
      }
    } catch {
      parsedVoicePrefs = {};
    }
    const patience: VadPatiencePreset =
      row.vad_patience === "quick" || row.vad_patience === "patient" ? row.vad_patience : "natural";
    const style: ConversationStyle =
      row.conversation_style === "coach" || row.conversation_style === "immersive"
        ? row.conversation_style
        : "chat";

    return {
      native_lang: row.native_lang.startsWith("pt") ? "pt-BR" : "en",
      target_lang: row.target_lang as SpeakOnLangCode,
      script: row.script === "traditional" ? "traditional" : "simplified",
      hands_free: Boolean(row.hands_free),
      vad_patience: patience,
      conversation_style: style,
      tts_speed: row.tts_speed || 1.0,
      active_tier: (row.active_tier as ModelTierId) || "balanced",
      active_llm_id: row.active_llm_id,
      active_stt_id: row.active_stt_id,
      memory_mode: row.memory_mode === "sequential" ? "sequential" : "resident",
      voice_preferences: parsedVoicePrefs,
      updated_at: row.updated_at,
    };
  }

  updateSettings(patch: Partial<UserSettings>): UserSettings {
    const cur = this.getSettings();
    const next: UserSettings = {
      native_lang: patch.native_lang ?? cur.native_lang,
      target_lang: patch.target_lang ?? cur.target_lang,
      script: patch.script ?? cur.script,
      hands_free: patch.hands_free ?? cur.hands_free,
      vad_patience: patch.vad_patience ?? cur.vad_patience,
      conversation_style: patch.conversation_style ?? cur.conversation_style,
      tts_speed: patch.tts_speed ?? cur.tts_speed,
      active_tier: patch.active_tier ?? cur.active_tier,
      active_llm_id: patch.active_llm_id !== undefined ? patch.active_llm_id : cur.active_llm_id,
      active_stt_id: patch.active_stt_id !== undefined ? patch.active_stt_id : cur.active_stt_id,
      memory_mode: patch.memory_mode ?? cur.memory_mode,
      voice_preferences: patch.voice_preferences ?? cur.voice_preferences,
      updated_at: new Date().toISOString(),
    };
    this.db.runSync(
      `INSERT INTO user_settings (id, native_lang, target_lang, script, hands_free, vad_patience, conversation_style, tts_speed, active_tier, active_llm_id, active_stt_id, memory_mode, voice_preferences_json, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         native_lang = excluded.native_lang,
         target_lang = excluded.target_lang,
         script = excluded.script,
         hands_free = excluded.hands_free,
         vad_patience = excluded.vad_patience,
         conversation_style = excluded.conversation_style,
         tts_speed = excluded.tts_speed,
         active_tier = excluded.active_tier,
         active_llm_id = excluded.active_llm_id,
         active_stt_id = excluded.active_stt_id,
         memory_mode = excluded.memory_mode,
         voice_preferences_json = excluded.voice_preferences_json,
         updated_at = excluded.updated_at`,
      [
        next.native_lang,
        next.target_lang,
        next.script,
        next.hands_free ? 1 : 0,
        next.vad_patience,
        next.conversation_style,
        next.tts_speed,
        next.active_tier,
        next.active_llm_id,
        next.active_stt_id,
        next.memory_mode,
        JSON.stringify(next.voice_preferences ?? {}),
        next.updated_at,
      ],
    );
    return next;
  }

  listRoleplays(language?: SpeakOnLangCode): RoleplayPreset[] {
    const rows = language
      ? this.db.getAllSync<RoleplayPreset>(
          "SELECT * FROM roleplay_presets WHERE language = ? ORDER BY tier ASC, slug ASC",
          [language],
        )
      : this.db.getAllSync<RoleplayPreset>(
          "SELECT * FROM roleplay_presets ORDER BY tier ASC, language ASC, slug ASC",
        );
    return rows;
  }

  getRoleplay(id: string | null): RoleplayPreset | null {
    if (!id) return null;
    return this.db.getFirstSync<RoleplayPreset>("SELECT * FROM roleplay_presets WHERE id = ?", [id]);
  }

  createSession(params: {
    target_language: SpeakOnLangCode;
    native_language: string;
    cefr_level: CefrLevel;
    topic: string;
    roleplay_preset_id?: string | null;
    model_name?: string | null;
    title?: string | null;
  }): SessionSummary {
    const now = new Date().toISOString();
    const cleanTopic = params.topic.trim() || "daily life";
    const session: SessionSummary = {
      id: generateId(),
      target_language: params.target_language,
      native_language: params.native_language,
      cefr_level: params.cefr_level,
      topic: cleanTopic,
      title: params.title?.trim() || `${params.target_language.toUpperCase()} · ${cleanTopic}`,
      roleplay_preset_id: params.roleplay_preset_id ?? null,
      model_name: params.model_name ?? null,
      created_at: now,
      updated_at: now,
    };
    this.db.runSync(
      `INSERT INTO sessions (id, target_language, native_language, cefr_level, topic, title, roleplay_preset_id, model_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.target_language,
        session.native_language,
        session.cefr_level,
        session.topic,
        session.title,
        session.roleplay_preset_id,
        session.model_name,
        session.created_at,
        session.updated_at,
      ],
    );
    return session;
  }

  getSession(sessionId: string): SessionSummary | null {
    return this.db.getFirstSync<SessionSummary>("SELECT * FROM sessions WHERE id = ?", [sessionId]);
  }

  listSessions(): SessionSummary[] {
    return this.db.getAllSync<SessionSummary>("SELECT * FROM sessions ORDER BY updated_at DESC");
  }

  deleteSession(sessionId: string): void {
    this.db.runSync("DELETE FROM sessions WHERE id = ?", [sessionId]);
  }

  appendTurn(params: {
    id?: string;
    session_id: string;
    user_text: string;
    assistant_reply: string;
    translation: string;
    pinyin?: string | null;
    hanzi?: string | null;
    user_audio_uri?: string | null;
    corrections?: GrammarCorrection[];
    corrections_checked?: boolean;
    pronunciation?: PronunciationResult | null;
    suggested_followups?: string[];
    latency_ms?: TurnLatencyMs;
    duration_sec?: number;
    created_at?: string;
  }): MessageTurn {
    const countRow = this.db.getFirstSync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM turns WHERE session_id = ?",
      [params.session_id],
    );
    const createdAt = params.created_at ?? new Date().toISOString();
    const corrections = params.corrections ?? [];
    const correctionsChecked = params.corrections_checked ?? corrections.length > 0;
    const cleanReply = sanitizeAssistantText(params.assistant_reply) || params.assistant_reply;
    const turn: MessageTurn = {
      id: params.id ?? generateId(),
      session_id: params.session_id,
      turn_index: countRow?.cnt ?? 0,
      user_text: params.user_text,
      assistant_reply: cleanReply,
      translation: params.translation,
      pinyin: params.pinyin ?? null,
      hanzi: params.hanzi ?? null,
      user_audio_uri: params.user_audio_uri ?? null,
      corrections,
      corrections_checked: correctionsChecked,
      pronunciation: params.pronunciation ?? null,
      suggested_followups: params.suggested_followups ?? [],
      latency_ms: params.latency_ms ?? {},
      duration_sec: params.duration_sec ?? 0,
      created_at: createdAt,
    };

    this.db.runSync(
      `INSERT INTO turns
       (id, session_id, turn_index, user_text, assistant_reply, translation, pinyin, hanzi, user_audio_uri, corrections_json, corrections_checked, pronunciation_json, suggested_followups_json, latency_json, duration_sec, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        turn.id,
        turn.session_id,
        turn.turn_index,
        turn.user_text,
        turn.assistant_reply,
        turn.translation,
        turn.pinyin,
        turn.hanzi,
        turn.user_audio_uri,
        JSON.stringify(turn.corrections),
        correctionsChecked ? 1 : 0,
        turn.pronunciation ? JSON.stringify(turn.pronunciation) : null,
        JSON.stringify(turn.suggested_followups),
        JSON.stringify(turn.latency_ms),
        turn.duration_sec,
        turn.created_at,
      ],
    );
    this.db.runSync("UPDATE sessions SET updated_at = ? WHERE id = ?", [createdAt, params.session_id]);
    return turn;
  }

  private hydrateTurnRow(r: {
    id: string;
    session_id: string;
    turn_index: number;
    user_text: string;
    assistant_reply: string;
    translation: string;
    pinyin: string | null;
    hanzi: string | null;
    user_audio_uri: string | null;
    corrections_json: string;
    corrections_checked?: number;
    pronunciation_json: string | null;
    suggested_followups_json: string;
    latency_json: string;
    duration_sec: number;
    created_at: string;
  }): MessageTurn {
    const corrections = JSON.parse(r.corrections_json || "[]") as GrammarCorrection[];
    const cleanedReply = sanitizeAssistantText(r.assistant_reply) || r.assistant_reply;
    return {
      id: r.id,
      session_id: r.session_id,
      turn_index: r.turn_index,
      user_text: r.user_text,
      assistant_reply: cleanedReply,
      translation: r.translation,
      pinyin: r.pinyin,
      hanzi: r.hanzi,
      user_audio_uri: r.user_audio_uri,
      corrections,
      corrections_checked: Boolean(r.corrections_checked) || corrections.length > 0,
      pronunciation: r.pronunciation_json ? (JSON.parse(r.pronunciation_json) as PronunciationResult) : null,
      suggested_followups: JSON.parse(r.suggested_followups_json || "[]") as string[],
      latency_ms: JSON.parse(r.latency_json || "{}") as TurnLatencyMs,
      duration_sec: r.duration_sec ?? 0,
      created_at: r.created_at,
    };
  }

  getTurn(turnId: string): MessageTurn | null {
    const row = this.db.getFirstSync<{
      id: string;
      session_id: string;
      turn_index: number;
      user_text: string;
      assistant_reply: string;
      translation: string;
      pinyin: string | null;
      hanzi: string | null;
      user_audio_uri: string | null;
      corrections_json: string;
      corrections_checked?: number;
      pronunciation_json: string | null;
      suggested_followups_json: string;
      latency_json: string;
      duration_sec: number;
      created_at: string;
    }>("SELECT * FROM turns WHERE id = ?", [turnId]);
    return row ? this.hydrateTurnRow(row) : null;
  }

  updateTurnCoaching(
    turnId: string,
    patch: {
      translation?: string;
      corrections?: GrammarCorrection[];
      corrections_checked?: boolean;
    },
  ): MessageTurn | null {
    const existing = this.getTurn(turnId);
    if (!existing) return null;
    const nextTranslation = patch.translation !== undefined ? patch.translation : existing.translation;
    const nextCorrections = patch.corrections !== undefined ? patch.corrections : existing.corrections;
    const nextChecked =
      patch.corrections_checked !== undefined
        ? patch.corrections_checked
        : Boolean(existing.corrections_checked);

    this.db.runSync(
      `UPDATE turns
       SET translation = ?, corrections_json = ?, corrections_checked = ?
       WHERE id = ?`,
      [nextTranslation, JSON.stringify(nextCorrections), nextChecked ? 1 : 0, turnId],
    );
    return this.getTurn(turnId);
  }

  listTurns(sessionId: string): MessageTurn[] {
    const rows = this.db.getAllSync<{
      id: string;
      session_id: string;
      turn_index: number;
      user_text: string;
      assistant_reply: string;
      translation: string;
      pinyin: string | null;
      hanzi: string | null;
      user_audio_uri: string | null;
      corrections_json: string;
      corrections_checked?: number;
      pronunciation_json: string | null;
      suggested_followups_json: string;
      latency_json: string;
      duration_sec: number;
      created_at: string;
    }>("SELECT * FROM turns WHERE session_id = ? ORDER BY turn_index ASC, created_at ASC", [sessionId]);

    return rows.map((r) => this.hydrateTurnRow(r));
  }

  upsertInstalledModel(model: InstalledModelState): void {
    this.db.runSync(
      `INSERT INTO installed_models (id, kind, tier, filename, file_uri, sha256, size_bytes, installed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         kind = excluded.kind,
         tier = excluded.tier,
         filename = excluded.filename,
         file_uri = excluded.file_uri,
         sha256 = excluded.sha256,
         size_bytes = excluded.size_bytes,
         installed_at = excluded.installed_at`,
      [
        model.id,
        model.kind,
        model.tier,
        model.filename,
        model.fileUri,
        model.sha256,
        model.sizeBytes,
        model.installedAt,
      ],
    );
  }

  listInstalledModels(): InstalledModelState[] {
    const rows = this.db.getAllSync<{
      id: string;
      kind: ModelArtifactKind;
      tier: ModelTierId;
      filename: string;
      file_uri: string;
      sha256: string;
      size_bytes: number;
      installed_at: string;
    }>("SELECT * FROM installed_models ORDER BY installed_at DESC");
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      tier: r.tier,
      filename: r.filename,
      fileUri: r.file_uri,
      sha256: r.sha256,
      sizeBytes: r.size_bytes,
      installedAt: r.installed_at,
    }));
  }

  removeInstalledModel(id: string): void {
    this.db.runSync("DELETE FROM installed_models WHERE id = ?", [id]);
  }

  upsertInstalledVoicePack(pack: InstalledVoicePackState): void {
    this.db.runSync(
      `INSERT INTO installed_voice_packs (id, engine, dir_uri, sha256, size_bytes, installed_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         engine = excluded.engine,
         dir_uri = excluded.dir_uri,
         sha256 = excluded.sha256,
         size_bytes = excluded.size_bytes,
         installed_at = excluded.installed_at`,
      [pack.id, pack.engine, pack.dirUri, pack.sha256, pack.sizeBytes, pack.installedAt],
    );
  }

  listInstalledVoicePacks(): InstalledVoicePackState[] {
    const rows = this.db.getAllSync<{
      id: string;
      engine: NeuralVoiceEngineType;
      dir_uri: string;
      sha256: string;
      size_bytes: number;
      installed_at: string;
    }>("SELECT * FROM installed_voice_packs ORDER BY installed_at DESC");
    return rows.map((r) => ({
      id: r.id,
      engine: r.engine,
      dirUri: r.dir_uri,
      sha256: r.sha256,
      sizeBytes: r.size_bytes,
      installedAt: r.installed_at,
    }));
  }

  removeInstalledVoicePack(id: string): void {
    this.db.runSync("DELETE FROM installed_voice_packs WHERE id = ?", [id]);
  }

  setMeta(key: string, value: string): void {
    this.db.runSync(
      `INSERT INTO app_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  }

  getMeta(key: string): string | null {
    const row = this.db.getFirstSync<{ value: string }>("SELECT value FROM app_meta WHERE key = ?", [key]);
    return row?.value ?? null;
  }

  computeStreak(now = new Date()): StreakStats {
    const turnDates = this.db.getAllSync<{ created_at: string }>(
      "SELECT created_at FROM turns WHERE TRIM(user_text) != ''",
    );
    const daySet = new Set<string>();
    for (const r of turnDates) {
      const day = isoDateUtc(r.created_at);
      if (day) daySet.add(day);
    }

    // Include Mandarin FSRS review logs when that table exists in the shared DB.
    try {
      const reviewDates = this.db.getAllSync<{ reviewed_at: string }>(
        "SELECT reviewed_at FROM local_fsrs_review_logs",
      );
      for (const r of reviewDates) {
        const day = isoDateUtc(r.reviewed_at);
        if (day) daySet.add(day);
      }
    } catch {
      // Mandarin table not initialized in standalone DB tests.
    }

    const activeDays = Array.from(daySet).sort();
    if (activeDays.length === 0) {
      return { current_streak_days: 0, longest_streak_days: 0, active_days: [] };
    }

    let longest = 1;
    let run = 1;
    for (let i = 1; i < activeDays.length; i += 1) {
      if (addDaysUtc(activeDays[i - 1], 1) === activeDays[i]) {
        run += 1;
        if (run > longest) longest = run;
      } else {
        run = 1;
      }
    }

    const today = isoDateUtc(now);
    const yesterday = addDaysUtc(today, -1);
    let current = 0;
    let cursor = daySet.has(today) ? today : daySet.has(yesterday) ? yesterday : "";
    while (cursor && daySet.has(cursor)) {
      current += 1;
      cursor = addDaysUtc(cursor, -1);
    }

    return {
      current_streak_days: current,
      longest_streak_days: longest,
      active_days: activeDays,
    };
  }

  computeSpeakingTime(now = new Date()): SpeakingTimeStats {
    const rows = this.db.getAllSync<{
      duration_sec: number;
      created_at: string;
      target_language: string;
      user_text: string;
    }>(
      `SELECT t.duration_sec, t.created_at, s.target_language, t.user_text
       FROM turns t
       JOIN sessions s ON s.id = t.session_id`,
    );

    const dayBuckets = new Map<string, number>();
    const orderedKeys: Array<{ date: string; label: string }> = [];
    const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      dayBuckets.set(key, 0);
      orderedKeys.push({ date: key, label: weekdayNames[d.getUTCDay()] ?? key.slice(5) });
    }

    const sevenDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    sevenDaysAgo.setUTCHours(0, 0, 0, 0);
    const cutoffMs = sevenDaysAgo.getTime();

    let total = 0;
    let last7 = 0;
    let totalTurns = 0;
    const byLanguage: Record<string, number> = {};

    for (const row of rows) {
      if ((row.user_text ?? "").trim().length > 0) {
        totalTurns += 1;
      }
      const sec = Number(row.duration_sec) || 0;
      total += sec;
      const dt = new Date(row.created_at);
      const ts = dt.getTime();
      if (!Number.isNaN(ts) && ts >= cutoffMs) {
        last7 += sec;
        const dayKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
        if (dayBuckets.has(dayKey)) {
          dayBuckets.set(dayKey, (dayBuckets.get(dayKey) ?? 0) + sec);
        }
      }
      if (sec > 0 || (row.user_text ?? "").trim().length > 0) {
        byLanguage[row.target_language] =
          Math.round(((byLanguage[row.target_language] ?? 0) + sec) * 10) / 10;
      }
    }

    return {
      total_speaking_seconds: Math.round(total * 10) / 10,
      last_7_days_seconds: Math.round(last7 * 10) / 10,
      total_turns: totalTurns,
      by_language: byLanguage,
      daily: orderedKeys.map((item) => ({
        date: item.date,
        label: item.label,
        seconds: Math.round((dayBuckets.get(item.date) ?? 0) * 10) / 10,
      })),
    };
  }

  computePronunciationAnalytics(): PronunciationAnalytics {
    const rows = this.db.getAllSync<{ pronunciation_json: string }>(
      "SELECT pronunciation_json FROM turns WHERE pronunciation_json IS NOT NULL ORDER BY created_at ASC",
    );
    const scores: number[] = [];
    const flaggedCounts = new Map<string, number>();

    for (const r of rows) {
      try {
        const p = JSON.parse(r.pronunciation_json) as PronunciationResult;
        if (typeof p.overall_score === "number") {
          scores.push(p.overall_score);
        }
        for (const w of p.flagged_words ?? []) {
          const clean = w.trim();
          if (clean) flaggedCounts.set(clean, (flaggedCounts.get(clean) ?? 0) + 1);
        }
      } catch {
        // Ignore malformed JSON row.
      }
    }

    const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    const topFlagged = Array.from(flaggedCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([word]) => word);

    return {
      average_score: Math.round(avg * 10) / 10,
      turns_scored: scores.length,
      recent_scores: scores.slice(-20),
      top_flagged_words: topFlagged,
    };
  }

  computeAnalyticsSnapshot(now = new Date()): LocalAnalyticsSnapshot {
    return {
      streak: this.computeStreak(now),
      speakingTime: this.computeSpeakingTime(now),
      pronunciation: this.computePronunciationAnalytics(),
      updatedAt: now.toISOString(),
    };
  }

  exportBackupJson(): string {
    const sessions = this.listSessions();
    const turns = sessions.flatMap((s) => this.listTurns(s.id));

    let mandarin: SpeakOnBackupPayload["mandarin"] | undefined;
    try {
      const study_items = this.db.getAllSync<{
        target_key: string;
        item_type: string;
        hsk_level: number;
        card_state_json: string;
        due_at: string;
        reps: number;
        lapses: number;
        state: string;
        updated_at: string;
      }>("SELECT * FROM local_mandarin_study_items");
      const review_logs = this.db.getAllSync<{
        id: string;
        item_type: string;
        target_key: string;
        rating: number;
        review_duration_ms: number;
        reviewed_at: string;
        hsk_level: number;
      }>(
        "SELECT id, item_type, target_key, rating, review_duration_ms, reviewed_at, hsk_level FROM local_fsrs_review_logs",
      );
      const writing_attempts = this.db.getAllSync<{
        id: string;
        char: string;
        mode: string;
        accuracy_score: number;
        mistakes_count: number;
        strokes_completed: number;
        duration_ms: number;
        created_at: string;
      }>(
        "SELECT id, char, mode, accuracy_score, mistakes_count, strokes_completed, duration_ms, created_at FROM local_writing_attempts",
      );
      mandarin = { study_items, review_logs, writing_attempts };
    } catch {
      mandarin = undefined;
    }

    const payload: SpeakOnBackupPayload = {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      profile: this.getProfile(),
      settings: this.getSettings(),
      sessions,
      turns,
      mandarin,
    };
    return JSON.stringify(payload, null, 2);
  }

  importBackupJson(raw: string): { sessions: number; turns: number } {
    const parsed = JSON.parse(raw) as Partial<SpeakOnBackupPayload>;
    if (!parsed || parsed.schema_version !== 1 || !Array.isArray(parsed.sessions) || !Array.isArray(parsed.turns)) {
      throw new Error("Invalid SpeakOn backup file (expected schema_version: 1)");
    }

    this.db.execSync("BEGIN TRANSACTION");
    try {
      if (parsed.profile) {
        this.updateProfile(parsed.profile);
      }
      if (parsed.settings) {
        this.updateSettings(parsed.settings);
      }

      for (const s of parsed.sessions) {
        this.db.runSync(
          `INSERT INTO sessions (id, target_language, native_language, cefr_level, topic, title, roleplay_preset_id, model_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             topic = excluded.topic,
             title = excluded.title,
             updated_at = excluded.updated_at`,
          [
            s.id,
            s.target_language,
            s.native_language,
            s.cefr_level,
            s.topic,
            s.title,
            s.roleplay_preset_id ?? null,
            s.model_name ?? null,
            s.created_at,
            s.updated_at,
          ],
        );
      }

      for (const t of parsed.turns) {
        const checked = t.corrections_checked ? 1 : t.corrections?.length ? 1 : 0;
        this.db.runSync(
          `INSERT INTO turns (id, session_id, turn_index, user_text, assistant_reply, translation, pinyin, hanzi, user_audio_uri, corrections_json, corrections_checked, pronunciation_json, suggested_followups_json, latency_json, duration_sec, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             assistant_reply = excluded.assistant_reply,
             translation = excluded.translation,
             corrections_json = excluded.corrections_json,
             corrections_checked = excluded.corrections_checked`,
          [
            t.id,
            t.session_id,
            t.turn_index,
            t.user_text,
            t.assistant_reply,
            t.translation ?? "",
            t.pinyin ?? null,
            t.hanzi ?? null,
            t.user_audio_uri ?? null,
            JSON.stringify(t.corrections ?? []),
            checked,
            t.pronunciation ? JSON.stringify(t.pronunciation) : null,
            JSON.stringify(t.suggested_followups ?? []),
            JSON.stringify(t.latency_ms ?? {}),
            t.duration_sec ?? 0,
            t.created_at,
          ],
        );
      }

      if (parsed.mandarin) {
        try {
          for (const item of parsed.mandarin.study_items ?? []) {
            this.db.runSync(
              `INSERT INTO local_mandarin_study_items (target_key, item_type, hsk_level, card_state_json, due_at, reps, lapses, state, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(target_key) DO UPDATE SET
                 card_state_json = excluded.card_state_json,
                 due_at = excluded.due_at,
                 reps = excluded.reps,
                 lapses = excluded.lapses,
                 state = excluded.state,
                 updated_at = excluded.updated_at`,
              [
                item.target_key,
                item.item_type,
                item.hsk_level,
                item.card_state_json,
                item.due_at,
                item.reps,
                item.lapses,
                item.state,
                item.updated_at,
              ],
            );
          }
          for (const log of parsed.mandarin.review_logs ?? []) {
            this.db.runSync(
              `INSERT INTO local_fsrs_review_logs (id, item_type, target_key, rating, review_duration_ms, reviewed_at, hsk_level, synced)
               VALUES (?, ?, ?, ?, ?, ?, ?, 1)
               ON CONFLICT(id) DO NOTHING`,
              [log.id, log.item_type, log.target_key, log.rating, log.review_duration_ms, log.reviewed_at, log.hsk_level],
            );
          }
          for (const att of parsed.mandarin.writing_attempts ?? []) {
            this.db.runSync(
              `INSERT INTO local_writing_attempts (id, char, mode, accuracy_score, mistakes_count, strokes_completed, duration_ms, created_at, synced)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
               ON CONFLICT(id) DO NOTHING`,
              [att.id, att.char, att.mode, att.accuracy_score, att.mistakes_count, att.strokes_completed, att.duration_ms, att.created_at],
            );
          }
        } catch {
          // Mandarin tables optional if not initialized.
        }
      }

      this.db.execSync("COMMIT");
    } catch (err) {
      this.db.execSync("ROLLBACK");
      throw err;
    }

    return { sessions: parsed.sessions.length, turns: parsed.turns.length };
  }

  resetConversationAndProgress(): void {
    this.db.execSync("DELETE FROM turns; DELETE FROM sessions;");
    try {
      this.db.execSync(
        "DELETE FROM local_mandarin_study_items; DELETE FROM local_fsrs_review_logs; DELETE FROM local_writing_attempts; DELETE FROM local_cached_ai_results;",
      );
    } catch {
      // Mandarin tables optional.
    }
  }
}
