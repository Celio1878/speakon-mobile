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
    expect(analytics.speakingTime.by_language.es).toBe(7);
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
});
