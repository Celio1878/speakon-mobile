import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import {
  applyToneSandhi,
  computeOutOfLevelRatio,
  parseIdsTree,
  segmentMandarinOffline,
} from "@/lib/mandarinLinguistics";
import { nextPinyinFadeMode, shouldRevealPinyin } from "@/lib/pinyinFade";
import {
  matchFreehandStrokes,
  normalizeStrokes,
  resampleStroke,
  type StrokeIndexCandidate,
  type StrokePolyline,
  validateStrokeOrder,
} from "@/lib/strokeMatcher";
import { LocalSpeakOnDb } from "@/storage/localDatabase";
import { MandarinOfflineStore } from "@/storage/mandarinStore";
import type { SqliteDriver } from "@/storage/sqliteTypes";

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
  it("records local FSRS reviews, writing attempts, cached AI results, and queries attached SQLite pack", () => {
    const userDb = createBunSqliteDriver();
    new LocalSpeakOnDb(userDb);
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

    store.saveCachedAiResult("dissect:我喜欢喝茶", "dissect", {
      natural_translation: "Eu gosto de beber chá.",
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

  it("computes deterministic Mandarin tone sandhi, IDS trees, coverage, and offline store helpers", () => {
    const nihao = applyToneSandhi("你好");
    expect(nihao.citationPinyin).toBe("nǐ hǎo");
    expect(nihao.spokenPinyin).toBe("ní hǎo");
    expect(nihao.hasSandhi).toBe(true);
    expect(nihao.syllables[0]?.sandhiRule).toBe("third_tone_sandhi");

    const bushi = applyToneSandhi("不是");
    expect(bushi.citationPinyin).toBe("bù shì");
    expect(bushi.spokenPinyin).toBe("bú shì");
    expect(bushi.syllables[0]?.sandhiRule).toBe("bu_tone4_to_2");

    const yibei = applyToneSandhi("一杯");
    expect(yibei.spokenPinyin).toBe("yì bēi");
    expect(yibei.syllables[0]?.sandhiRule).toBe("yi_tone123_to_4");

    const yige = applyToneSandhi("一个");
    expect(yige.spokenPinyin).toBe("yí gè");
    expect(yige.syllables[0]?.sandhiRule).toBe("yi_tone4_to_2");

    const tree = parseIdsTree("⿱艹余");
    expect(tree?.operator).toBe("⿱");
    expect(tree?.children.map((c) => c.symbol)).toEqual(["艹", "余"]);

    const known = new Set(["我", "茶"]);
    const segmented = segmentMandarinOffline("我喝茶", known);
    expect(segmented.some((tok) => tok.text.includes("茶"))).toBe(true);
    const cov = computeOutOfLevelRatio(["我", "喝", "茶"], known);
    expect(cov.known_tokens).toBe(2);
    expect(cov.unknown_tokens).toBe(1);

    const userDb = createBunSqliteDriver();
    new LocalSpeakOnDb(userDb);
    const store = new MandarinOfflineStore(userDb);

    expect(store.findCuratedNuancePair(["认识", "知道"])?.id).toBe("renshi-zhidao-liaojie");
    expect(store.getRadicals().some((r) => r.radical === "艹")).toBe(true);
    expect(store.buildRadicalTree("茶").root?.operator).toBe("⿱");

    store.saveCachedAiResult("dissect:茶", "dissect", { sentence: "茶", pinyin: "chá" });
    expect(store.getCachedAiResult<{ sentence: string }>("dissect:茶", "dissect")?.sentence).toBe("茶");

    store.saveCachedAiResult("story:s1", "story", {
      id: "s1",
      hsk_level: 1,
      topic: "tea",
      title_zh: "喝茶",
      title_en: "Tea",
      title_pt: "Chá",
      sentences: [{ simplified: "我喝茶。", traditional: "我喝茶。", pinyin: "Wǒ hē chá." }],
    });
    expect(store.listSavedStories().length).toBe(1);
    expect(store.computeHskCoverage("茶十", 1).vocab_coverage_pct).toBe(100);
  });
});
