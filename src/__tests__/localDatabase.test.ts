import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { LocalSpeakOnDb } from "@/storage/localDatabase";
import { MandarinOfflineStore } from "@/storage/mandarinStore";
import type { SqliteDriver } from "@/storage/sqliteTypes";

function createMemoryDriver(): SqliteDriver {
  const conn = new Database(":memory:");
  return {
    execSync: (sql) => conn.exec(sql),
    runSync: (sql, params = []) => {
      conn.query(sql).run(...params);
    },
    getFirstSync: <T,>(sql: string, params: Array<string | number | null> = []) =>
      (conn.query(sql).get(...params) as T | null) ?? null,
    getAllSync: <T,>(sql: string, params: Array<string | number | null> = []) =>
      conn.query(sql).all(...params) as T[],
  };
}

describe("LocalSpeakOnDb standalone SQLite WAL engine", () => {
  it("seeds default profile, settings, and all 22 deterministic Tier 1 & Tier 2 roleplays", () => {
    const db = new LocalSpeakOnDb(createMemoryDriver());
    expect(db.getProfile().display_name).toBe("Learner");
    expect(db.getSettings().target_lang).toBe("en");

    const allRoleplays = db.listRoleplays();
    expect(allRoleplays.length).toBe(22);
    expect(db.listRoleplays("zh").length).toBe(6);
    expect(db.listRoleplays("pt").length).toBe(1);
  });

  it("persists sessions, turns, streaks, speaking time, and pronunciation analytics", () => {
    const driver = createMemoryDriver();
    const db = new LocalSpeakOnDb(driver);
    const mandarin = new MandarinOfflineStore(driver);

    const session = db.createSession({
      target_language: "es",
      native_language: "en",
      cefr_level: "A2",
      topic: "travel",
    });

    db.appendTurn({
      session_id: session.id,
      user_text: "Dónde está el tren?",
      assistant_reply: "¡El tren sale del andén dos!",
      translation: "The train leaves from platform two!",
      duration_sec: 4.5,
      pronunciation: {
        overall_score: 75,
        flagged_words: ["andén"],
        words: [{ text: "andén", start: 0.2, end: 0.8, probability: 0.55, flagged: true }],
      },
      created_at: "2026-12-04T12:00:00.000Z",
    });

    db.appendTurn({
      session_id: session.id,
      user_text: "Muchas gracias",
      assistant_reply: "¡De nada!",
      translation: "You're welcome!",
      duration_sec: 2.5,
      pronunciation: {
        overall_score: 95,
        flagged_words: [],
        words: [],
      },
      created_at: "2026-12-05T09:00:00.000Z",
    });

    mandarin.recordOfflineReview({
      targetKey: "茶",
      itemType: "hanzi",
      rating: 3,
      reviewedAt: new Date("2026-12-03T18:00:00.000Z"),
    });

    const analytics = db.computeAnalyticsSnapshot(new Date("2026-12-05T10:00:00.000Z"));
    expect(analytics.streak.current_streak_days).toBe(3);
    expect(analytics.streak.longest_streak_days).toBe(3);
    expect(analytics.speakingTime.total_speaking_seconds).toBe(7);
    expect(analytics.speakingTime.total_turns).toBe(2);
    expect(analytics.speakingTime.by_language.es).toBe(7);
    expect(analytics.speakingTime.daily.length).toBe(7);
    expect(analytics.speakingTime.daily.find((d) => d.date === "2026-12-04")?.seconds).toBe(4.5);
    expect(analytics.speakingTime.daily.find((d) => d.date === "2026-12-05")?.seconds).toBe(2.5);
    expect(analytics.pronunciation.turns_scored).toBe(2);
    expect(analytics.pronunciation.average_score).toBe(85);
    expect(analytics.pronunciation.top_flagged_words).toEqual(["andén"]);
  });

  it("round-trips conversation turns, settings, and FSRS state via JSON backup export/import", () => {
    const driver = createMemoryDriver();
    const db = new LocalSpeakOnDb(driver);
    const mandarin = new MandarinOfflineStore(driver);

    db.updateSettings({ target_lang: "zh", tts_speed: 0.8 });
    const session = db.createSession({
      target_language: "zh",
      native_language: "pt-BR",
      cefr_level: "A1",
      topic: "tea",
    });
    db.appendTurn({
      session_id: session.id,
      user_text: "你好",
      assistant_reply: "你好！你想喝什么茶？",
      translation: "Olá! Que chá você gostaria de tomar?",
      pinyin: "Nǐ hǎo! Nǐ xiǎng hē shénme chá?",
      hanzi: "你好！你想喝什么茶？",
      duration_sec: 3.2,
    });
    mandarin.recordOfflineReview({ targetKey: "十", itemType: "hanzi", rating: 4 });

    const backupJson = db.exportBackupJson();
    db.resetConversationAndProgress();
    expect(db.listSessions().length).toBe(0);

    const restored = db.importBackupJson(backupJson);
    expect(restored).toEqual({ sessions: 1, turns: 1 });
    expect(db.listSessions()[0]?.target_language).toBe("zh");
    expect(db.listTurns(session.id)[0]?.assistant_reply).toBe("你好！你想喝什么茶？");
    expect(db.getSettings().tts_speed).toBe(0.8);
  });

  it("migrates legacy turns tables, cleans JSON replies on read, caches coaching, and excludes starters from streaks", () => {
    const conn = new Database(":memory:");
    // Simulate a legacy schema without `corrections_checked`
    conn.exec(`
      CREATE TABLE local_profile (id INTEGER PRIMARY KEY CHECK (id = 1), display_name TEXT NOT NULL, created_at TEXT NOT NULL, onboarding_completed INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE user_settings (id INTEGER PRIMARY KEY CHECK (id = 1), native_lang TEXT NOT NULL, target_lang TEXT NOT NULL, script TEXT NOT NULL, hands_free INTEGER NOT NULL, tts_speed REAL NOT NULL, active_tier TEXT NOT NULL, active_llm_id TEXT, active_stt_id TEXT, memory_mode TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE roleplay_presets (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, language TEXT NOT NULL, tier INTEGER NOT NULL, cefr_level TEXT NOT NULL, topic TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, system_directive TEXT NOT NULL, starter_prompt TEXT NOT NULL);
      CREATE TABLE sessions (id TEXT PRIMARY KEY, target_language TEXT NOT NULL, native_language TEXT NOT NULL, cefr_level TEXT NOT NULL, topic TEXT NOT NULL, title TEXT NOT NULL, roleplay_preset_id TEXT, model_name TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE turns (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, turn_index INTEGER NOT NULL, user_text TEXT NOT NULL, assistant_reply TEXT NOT NULL, translation TEXT NOT NULL DEFAULT '', pinyin TEXT, hanzi TEXT, user_audio_uri TEXT, corrections_json TEXT NOT NULL DEFAULT '[]', pronunciation_json TEXT, suggested_followups_json TEXT NOT NULL DEFAULT '[]', latency_json TEXT NOT NULL DEFAULT '{}', duration_sec REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE TABLE installed_models (id TEXT PRIMARY KEY, kind TEXT NOT NULL, tier TEXT NOT NULL, filename TEXT NOT NULL, file_uri TEXT NOT NULL, sha256 TEXT NOT NULL, size_bytes INTEGER NOT NULL, installed_at TEXT NOT NULL);
      CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    const legacyDriver: SqliteDriver = {
      execSync: (sql) => conn.exec(sql),
      runSync: (sql, params = []) => {
        conn.query(sql).run(...params);
      },
      getFirstSync: <T,>(sql: string, params: Array<string | number | null> = []) =>
        (conn.query(sql).get(...params) as T | null) ?? null,
      getAllSync: <T,>(sql: string, params: Array<string | number | null> = []) =>
        conn.query(sql).all(...params) as T[],
    };

    const db = new LocalSpeakOnDb(legacyDriver);
    const session = db.createSession({
      target_language: "en",
      native_language: "pt-BR",
      cefr_level: "A2",
      topic: "daily life",
    });

    // Starter greeting has empty user_text -> should not count toward streak
    db.appendTurn({
      session_id: session.id,
      user_text: "",
      assistant_reply: "Hi! How is your morning going?",
      translation: "",
      corrections_checked: true,
      created_at: "2026-12-06T09:00:00.000Z",
    });
    expect(db.computeStreak(new Date("2026-12-06T12:00:00.000Z")).current_streak_days).toBe(0);

    // Simulate legacy raw truncated JSON row inserted directly
    legacyDriver.runSync(
      `INSERT INTO turns (id, session_id, turn_index, user_text, assistant_reply, translation, corrections_json, corrections_checked, latency_json, duration_sec, created_at)
       VALUES (?, ?, ?, ?, ?, '', '[]', 0, '{}', 1.5, ?)`,
      [
        "legacy-turn-1",
        session.id,
        1,
        "I went coffee shop",
        '{"reply":"Sounds fun! What did you order?","translation":"Parece',
        "2026-12-06T10:00:00.000Z",
      ],
    );

    const hydrated = db.getTurn("legacy-turn-1");
    expect(hydrated?.assistant_reply).toBe("Sounds fun! What did you order?");
    expect(hydrated?.corrections_checked).toBe(false);

    const updated = db.updateTurnCoaching("legacy-turn-1", {
      translation: "Parece divertido! O que você pediu?",
      corrections: [
        {
          original: "I went coffee shop",
          corrected: "I went to a coffee shop",
          explanation: "Faltou 'to a' antes de 'coffee shop'.",
          category: "grammar",
        },
      ],
      corrections_checked: true,
    });
    expect(updated?.translation).toBe("Parece divertido! O que você pediu?");
    expect(updated?.corrections.length).toBe(1);
    expect(updated?.corrections_checked).toBe(true);
    expect(db.computeStreak(new Date("2026-12-06T12:00:00.000Z")).current_streak_days).toBe(1);
  });

  it("migrates legacy user_settings columns, persists patience/style/voice preferences, and tracks installed voice packs", () => {
    const legacySettingsDriver = createMemoryDriver();
    legacySettingsDriver.execSync(`
      CREATE TABLE user_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        native_lang TEXT NOT NULL DEFAULT 'en',
        target_lang TEXT NOT NULL DEFAULT 'en',
        script TEXT NOT NULL DEFAULT 'simplified',
        hands_free INTEGER NOT NULL DEFAULT 0,
        tts_speed REAL NOT NULL DEFAULT 1.0,
        active_tier TEXT NOT NULL DEFAULT 'balanced',
        active_llm_id TEXT,
        active_stt_id TEXT,
        memory_mode TEXT NOT NULL DEFAULT 'resident',
        updated_at TEXT NOT NULL
      );
      INSERT INTO user_settings VALUES (1, 'pt-BR', 'zh', 'simplified', 1, 1.0, 'balanced', NULL, NULL, 'resident', '2026-12-01T00:00:00Z');
    `);

    const db = new LocalSpeakOnDb(legacySettingsDriver);
    const initial = db.getSettings();
    expect(initial.vad_patience).toBe("natural");
    expect(initial.conversation_style).toBe("chat");
    expect(initial.voice_preferences).toEqual({});

    const updated = db.updateSettings({
      vad_patience: "patient",
      conversation_style: "coach",
      voice_preferences: {
        zh: {
          engine: "neural",
          packId: "kokoro-int8-multi-lang-v1_0",
          voiceId: "kokoro:zf_xiaobei",
          speakerId: 45,
          label: "Xiaobei",
        },
      },
    });
    expect(updated.vad_patience).toBe("patient");
    expect(updated.conversation_style).toBe("coach");
    expect(updated.voice_preferences.zh?.speakerId).toBe(45);

    db.upsertInstalledVoicePack({
      id: "kokoro-int8-multi-lang-v1_0",
      engine: "kokoro",
      dirUri: "file:///mock/voices/kokoro",
      sha256: "72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653",
      sizeBytes: 132353410,
      installedAt: "2026-12-06T12:00:00Z",
    });
    expect(db.listInstalledVoicePacks().length).toBe(1);

    const backup = db.exportBackupJson();
    db.updateSettings({ vad_patience: "quick", conversation_style: "immersive", voice_preferences: {} });
    db.importBackupJson(backup);
    const restored = db.getSettings();
    expect(restored.vad_patience).toBe("patient");
    expect(restored.conversation_style).toBe("coach");
    expect(restored.voice_preferences.zh?.voiceId).toBe("kokoro:zf_xiaobei");

    db.removeInstalledVoicePack("kokoro-int8-multi-lang-v1_0");
    expect(db.listInstalledVoicePacks().length).toBe(0);
  });
});
