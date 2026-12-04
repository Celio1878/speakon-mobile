import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { MobileOfflineCache, type SqliteDriver } from "@/storage/offlineCache";

function createBunSqliteDriver(): SqliteDriver {
  const db = new Database(":memory:");
  return {
    execSync: (sql) => {
      db.exec(sql);
    },
    runSync: (sql, params = []) => {
      db.query(sql).run(...params);
    },
    getFirstSync: <T,>(sql: string, params: Array<string | number | null> = []) => {
      return (db.query(sql).get(...params) as T | null) ?? null;
    },
    getAllSync: <T,>(sql: string, params: Array<string | number | null> = []) => {
      return db.query(sql).all(...params) as T[];
    },
  };
}

describe("MobileOfflineCache (SQLite WAL offline mode)", () => {
  it("persists profile, sessions, turns, and analytics cleanly and cascades session deletes", () => {
    const cache = new MobileOfflineCache(createBunSqliteDriver());

    cache.upsertProfile({
      user: { id: "u1", email: "learner@example.invalid", display_name: "Learner" },
      settings: {
        native_lang: "pt-BR",
        target_lang: "zh",
        pinyin_mode: "full",
        script: "simplified",
        tts_speed: 1.0,
        hands_free: false,
        timezone: "America/Sao_Paulo",
      },
    });
    expect(cache.getProfile()?.user.email).toBe("learner@example.invalid");

    cache.upsertSessions([
      {
        id: "s1",
        target_language: "zh",
        native_language: "pt-BR",
        cefr_level: "A2",
        title: "Tea Shop",
        topic: "ordering tea",
        roleplay_preset_id: null,
        model_name: "llama3.1:latest",
        created_at: "2026-12-04T10:00:00Z",
        updated_at: "2026-12-04T10:05:00Z",
      },
    ]);

    cache.upsertTurns("s1", [
      {
        id: "t1",
        session_id: "s1",
        turn_index: 1,
        user_text: "我想喝茶",
        assistant_reply: "好的！你要红茶还是绿茶？",
        translation: "Sure! Would you like black tea or green tea?",
        pinyin: "Hǎo de! Nǐ yào hóngchá háishì lǜchá?",
        hanzi: "好的！你要红茶还是绿茶？",
        user_audio_url: null,
        assistant_audio_urls: ["/api/audio/a1"],
        corrections: [],
        pronunciation: { overall_score: 92, flagged_words: [], words: [] },
        latency_ms: { total: 1150 },
        duration_sec: 2.1,
        created_at: "2026-12-04T10:02:00Z",
      },
    ]);

    expect(cache.listSessions()).toHaveLength(1);
    expect(cache.listTurns("s1")[0]?.pinyin).toContain("lǜchá");

    cache.upsertAnalytics({
      streak: {
        current_streak_days: 3,
        longest_streak_days: 7,
        active_days: ["2026-12-04"],
        timezone: "UTC",
      },
      speakingTime: {
        total_speaking_seconds: 125,
        total_turns: 9,
        daily: [{ date: "2026-12-04", speaking_seconds: 40, turn_count: 3 }],
      },
      pronunciation: {
        average_score: 90,
        sample_count: 9,
        top_flagged_words: ["roughly"],
        recent: [],
      },
      updatedAt: "2026-12-04T10:10:00Z",
    });
    expect(cache.getAnalytics()?.streak?.current_streak_days).toBe(3);

    cache.setCursor("last_sync_at", "2026-12-04T10:10:00Z");
    expect(cache.getCursor("last_sync_at")).toBe("2026-12-04T10:10:00Z");

    cache.deleteSession("s1");
    expect(cache.listSessions()).toEqual([]);
    expect(cache.listTurns("s1")).toEqual([]);
  });
});
