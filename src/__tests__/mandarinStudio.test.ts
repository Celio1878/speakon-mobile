import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { nextPinyinFadeMode, shouldRevealPinyin } from "@/lib/pinyinFade";
import {
  matchFreehandStrokes,
  normalizeStrokes,
  resampleStroke,
  type StrokeIndexCandidate,
  type StrokePolyline,
  validateStrokeOrder,
} from "@/lib/strokeMatcher";
import { MandarinOfflineStore } from "@/storage/mandarinStore";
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

function makeCandidates(): StrokeIndexCandidate[] {
  const tenMedians = normalizeStrokes(
    [
      [
        [0.12, 0.45],
        [0.88, 0.45],
      ],
      [
        [0.5, 0.12],
        [0.5, 0.9],
      ],
    ],
    false,
  ).map((s) => resampleStroke(s, 16));

  const renMedians = normalizeStrokes(
    [
      [
        [0.5, 0.15],
        [0.2, 0.88],
      ],
      [
        [0.45, 0.45],
        [0.85, 0.88],
      ],
    ],
    false,
  ).map((s) => resampleStroke(s, 16));

  return [
    { char: "十", pinyin: "shí", definition: "ten", stroke_count: 2, hsk_level: 1, medians: tenMedians },
    { char: "人", pinyin: "rén", definition: "person", stroke_count: 2, hsk_level: 1, medians: renMedians },
  ];
}

describe("Mandarin Studio shared stroke & fade helpers", () => {
  it("matches drawn 十 over 人 and validates stroke direction", () => {
    const candidates = makeCandidates();
    const drawnTen: StrokePolyline[] = [
      [
        [0.15, 0.48],
        [0.52, 0.47],
        [0.86, 0.46],
      ],
      [
        [0.51, 0.14],
        [0.51, 0.88],
      ],
    ];

    const matches = matchFreehandStrokes(drawnTen, candidates, { topK: 2 });
    expect(matches[0]?.char).toBe("十");

    const ok = validateStrokeOrder(
      [
        [0.1, 0.45],
        [0.9, 0.45],
      ],
      candidates[0].medians[0],
    );
    expect(ok.matched).toBe(true);
    expect(ok.reason).toBe("ok");

    const reversed = validateStrokeOrder(
      [
        [0.9, 0.45],
        [0.1, 0.45],
      ],
      candidates[0].medians[0],
    );
    expect(reversed.matched).toBe(false);
    expect(reversed.reason).toBe("wrong_direction");
  });

  it("cycles pinyin fade modes and evaluates reveal state", () => {
    expect(nextPinyinFadeMode("full")).toBe("hover");
    expect(nextPinyinFadeMode("hover")).toBe("hanzi");
    expect(nextPinyinFadeMode("hanzi")).toBe("full");

    expect(shouldRevealPinyin("full", false)).toBe(true);
    expect(shouldRevealPinyin("hover", false)).toBe(false);
    expect(shouldRevealPinyin("hover", true)).toBe(true);
    expect(shouldRevealPinyin("hanzi", true)).toBe(false);
  });
});

describe("MandarinOfflineStore (ts-fsrs + SQLite WAL + offline pack)", () => {
  it("records offline reviews/attempts/AI queue, delta-syncs, and queries attached SQLite pack", () => {
    const userDb = createBunSqliteDriver();
    new MobileOfflineCache(userDb);
    const store = new MandarinOfflineStore(userDb);

    // Offline FSRS review scheduling via ts-fsrs
    const reviewDate = new Date("2026-12-01T10:00:00.000Z");
    const scheduled = store.recordOfflineReview({
      targetKey: "茶",
      itemType: "hanzi",
      rating: 3,
      hskLevel: 1,
      durationMs: 2200,
      reviewedAt: reviewDate,
    });
    expect(scheduled.reps).toBe(1);
    expect(new Date(scheduled.due_at).getTime()).toBeGreaterThan(reviewDate.getTime());

    store.recordOfflineWritingAttempt({
      char: "十",
      mode: "guided",
      accuracyScore: 95,
      mistakesCount: 0,
      strokesCompleted: 2,
      durationMs: 1800,
    });
    const aiId = store.enqueueOfflineAiRequest({
      kind: "dissect",
      text: "我喜欢喝茶",
      nativeLang: "pt-BR",
      hskLevel: 1,
    });

    expect(store.getPendingQueueCounts()).toEqual({
      reviewLogs: 1,
      writingAttempts: 1,
      queuedAi: 1,
    });

    const payload = store.buildSyncPayload();
    expect(payload.review_logs.length).toBe(1);
    expect(payload.writing_attempts.length).toBe(1);
    expect(payload.queued_ai_requests[0]?.client_id).toBe(aiId);

    store.markSynced({
      reviewLogIds: payload.review_logs.map((r) => r.id),
      writingAttemptIds: payload.writing_attempts.map((w) => w.id),
      queuedAiIds: [aiId],
      queuedAiResults: [
        {
          client_id: aiId,
          kind: "dissect",
          result: { natural_translation: "Eu gosto de beber chá." },
        },
      ],
      serverStudyItems: [
        {
          target_key: "人",
          item_type: "hanzi",
          hsk_level: 1,
          due_at: "2026-12-06T10:00:00.000Z",
          reps: 4,
          lapses: 0,
          state: "review",
          updated_at: "2026-12-04T12:00:00.000Z",
        },
      ],
    });

    expect(store.getPendingQueueCounts()).toEqual({
      reviewLogs: 0,
      writingAttempts: 0,
      queuedAi: 0,
    });
    expect(store.listCachedAiResults("dissect")[0]?.result.natural_translation).toBe(
      "Eu gosto de beber chá.",
    );

    // Attach mock SQLite pack DB and verify queries
    const packDb = createBunSqliteDriver();
    packDb.execSync(`
      CREATE TABLE hanzi_characters (
        char TEXT PRIMARY KEY,
        traditional TEXT,
        pinyin TEXT,
        definition TEXT,
        radical TEXT,
        stroke_count INTEGER,
        hsk_level INTEGER,
        decomposition TEXT,
        resampled_medians_json TEXT
      );
      CREATE TABLE mandarin_dictionary_entries (
        id TEXT PRIMARY KEY,
        simplified TEXT,
        traditional TEXT,
        pinyin_numeric TEXT,
        pinyin_marked TEXT,
        definitions_json TEXT,
        hsk_level INTEGER,
        frequency_rank INTEGER
      );
    `);
    packDb.runSync(
      `INSERT INTO hanzi_characters VALUES ('茶', '茶', 'chá', 'tea', '艹', 9, 1, '⿱艹⿱人木', ?)`,
      [JSON.stringify([[[0.2, 0.2], [0.8, 0.2]]])],
    );
    packDb.runSync(
      `INSERT INTO mandarin_dictionary_entries VALUES ('d1', '喝茶', '喝茶', 'he1 cha2', 'hē chá', '["to drink tea"]', 1, 100)`,
    );

    store.attachPackDriver(packDb);
    store.savePackInfo({
      version: "v1",
      tier: "starter",
      sha256: "abc123",
      size_bytes: 2822144,
      installed_at: "2026-12-04T20:00:00.000Z",
    });

    expect(store.getPackInfo()?.tier).toBe("starter");
    expect(store.getCharacter("茶")?.definition).toBe("tea");
    expect(store.getStrokeIndex(2).some((c) => c.char === "茶")).toBe(true);
    expect(store.searchDictionary("tea")[0]?.simplified).toBe("喝茶");
  });
});
