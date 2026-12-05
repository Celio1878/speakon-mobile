import {
  STARTER_FALLBACK_CHARS,
  STARTER_FALLBACK_FOUNDATIONS,
  STARTER_FALLBACK_GRAMMAR,
  STARTER_FALLBACK_NUANCES,
  STARTER_FALLBACK_PASSAGES,
  type OfflineCharRecord,
  type OfflineFoundationsData,
  type OfflineGrammarRecord,
  type OfflineNuanceRecord,
  type OfflinePassageRecord,
} from "@/data/mandarinStarterFallback";
import { parseCardJson, scheduleNextFsrsCard } from "@/lib/localFsrs";
import type { StrokeIndexCandidate, StrokePolyline } from "@/lib/strokeMatcher";
import type { SqliteDriver } from "@/storage/offlineCache";

export interface LocalStudyCardRow {
  id: string;
  item_type: "hanzi" | "writing" | "vocab" | "grammar" | "nuance";
  target_key: string;
  hsk_level: number;
  card_state_json: string;
  due_at: string;
  reps: number;
  lapses: number;
  state: string;
  updated_at: string;
}

export interface OfflineDictHit {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_marked: string;
  definitions: string[];
  hsk_level: number | null;
}

export interface MandarinPackManifestInfo {
  version: string;
  tier: "starter" | "full";
  sha256: string;
  size_bytes: number;
  installed_at: string;
}

export interface QueuedAiRequestItem {
  id: string;
  kind: "dissect" | "nuance" | "compose";
  text: string | null;
  words: string[];
  native_lang: string;
  hsk_level: number;
  created_at: string;
}

export const MANDARIN_USER_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS local_mandarin_study_items (
  target_key TEXT PRIMARY KEY,
  item_type TEXT NOT NULL,
  hsk_level INTEGER NOT NULL DEFAULT 1,
  card_state_json TEXT NOT NULL DEFAULT '{}',
  due_at TEXT NOT NULL,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'new',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_local_mandarin_due
  ON local_mandarin_study_items (due_at);

CREATE TABLE IF NOT EXISTS local_fsrs_review_logs (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL,
  target_key TEXT NOT NULL,
  rating INTEGER NOT NULL,
  review_duration_ms INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT NOT NULL,
  hsk_level INTEGER NOT NULL DEFAULT 1,
  synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS local_writing_attempts (
  id TEXT PRIMARY KEY,
  char TEXT NOT NULL,
  mode TEXT NOT NULL,
  accuracy_score REAL NOT NULL,
  mistakes_count INTEGER NOT NULL DEFAULT 0,
  strokes_completed INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS local_queued_ai_requests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  text TEXT,
  words_json TEXT NOT NULL DEFAULT '[]',
  native_lang TEXT NOT NULL DEFAULT 'en',
  hsk_level INTEGER NOT NULL DEFAULT 2,
  created_at TEXT NOT NULL,
  synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS local_cached_ai_results (
  cache_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  result_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

function generateClientUuid(): string {
  const randomUuid = globalThis.crypto?.randomUUID?.bind(globalThis.crypto);
  if (randomUuid) return randomUuid();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4000-8000-000000000000`;
}

/**
 * Offline-first Mandarin Studio store backed by SQLite WAL + optional attached offline pack SQLite DB.
 */
export class MandarinOfflineStore {
  private readonly userDb: SqliteDriver;
  private packDb: SqliteDriver | null = null;

  constructor(userDb: SqliteDriver, packDb: SqliteDriver | null = null) {
    this.userDb = userDb;
    this.packDb = packDb;
    this.userDb.execSync(MANDARIN_USER_SCHEMA_SQL);
  }

  attachPackDriver(packDb: SqliteDriver | null): void {
    this.packDb = packDb;
  }

  getPackInfo(): MandarinPackManifestInfo | null {
    const row = this.userDb.getFirstSync<{ value: string }>(
      "SELECT value FROM sync_meta WHERE key = 'mandarin_pack_manifest'",
    );
    if (!row) return null;
    try {
      return JSON.parse(row.value) as MandarinPackManifestInfo;
    } catch {
      return null;
    }
  }

  savePackInfo(info: MandarinPackManifestInfo): void {
    this.userDb.runSync(
      `INSERT INTO sync_meta (key, value) VALUES ('mandarin_pack_manifest', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [JSON.stringify(info)],
    );
  }

  getFoundations(): OfflineFoundationsData {
    if (this.packDb) {
      try {
        const row = this.packDb.getFirstSync<{ value: string }>(
          "SELECT value FROM pack_metadata WHERE key = 'foundations_json'",
        );
        if (row?.value) {
          return JSON.parse(row.value) as OfflineFoundationsData;
        }
      } catch {
        // fallback cleanly
      }
    }
    return STARTER_FALLBACK_FOUNDATIONS;
  }

  getCharacter(char: string): OfflineCharRecord | null {
    const ch = char.trim().slice(0, 1);
    if (!ch) return null;
    if (this.packDb) {
      try {
        const row = this.packDb.getFirstSync<{
          char: string;
          traditional: string | null;
          pinyin: string;
          definition: string;
          radical: string;
          stroke_count: number;
          hsk_level: number | null;
          decomposition: string;
          resampled_medians_json: string;
        }>("SELECT * FROM hanzi_characters WHERE char = ?", [ch]);
        if (row) {
          return {
            char: row.char,
            traditional: row.traditional ?? row.char,
            pinyin: row.pinyin,
            definition: row.definition,
            radical: row.radical,
            stroke_count: row.stroke_count,
            hsk_level: row.hsk_level ?? 1,
            decomposition: row.decomposition,
            resampled_medians: JSON.parse(row.resampled_medians_json || "[]") as StrokePolyline[],
          };
        }
      } catch {
        // fallback cleanly
      }
    }
    return STARTER_FALLBACK_CHARS.find((c) => c.char === ch) ?? null;
  }

  getStrokeIndex(maxHskLevel = 2): StrokeIndexCandidate[] {
    if (this.packDb) {
      try {
        const rows = this.packDb.getAllSync<{
          char: string;
          pinyin: string;
          definition: string;
          stroke_count: number;
          hsk_level: number | null;
          resampled_medians_json: string;
        }>(
          "SELECT char, pinyin, definition, stroke_count, hsk_level, resampled_medians_json FROM hanzi_characters WHERE stroke_count > 0 AND (hsk_level IS NOT NULL AND hsk_level <= ?) ORDER BY stroke_count, char",
          [maxHskLevel],
        );
        if (rows.length > 0) {
          return rows
            .map((r) => ({
              char: r.char,
              pinyin: r.pinyin,
              definition: r.definition,
              stroke_count: r.stroke_count,
              hsk_level: r.hsk_level,
              medians: JSON.parse(r.resampled_medians_json || "[]") as StrokePolyline[],
            }))
            .filter((r) => r.medians.length > 0);
        }
      } catch {
        // fallback cleanly
      }
    }
    return STARTER_FALLBACK_CHARS.map((c) => ({
      char: c.char,
      pinyin: c.pinyin,
      definition: c.definition,
      stroke_count: c.stroke_count,
      hsk_level: c.hsk_level,
      medians: c.resampled_medians,
    }));
  }

  searchDictionary(query: string, limit = 20): OfflineDictHit[] {
    const q = query.trim();
    if (!q) return [];
    if (this.packDb) {
      try {
        const like = `%${q}%`;
        const rows = this.packDb.getAllSync<{
          id: string;
          simplified: string;
          traditional: string;
          pinyin_marked: string;
          definitions_json: string;
          hsk_level: number | null;
        }>(
          `SELECT id, simplified, traditional, pinyin_marked, definitions_json, hsk_level
           FROM mandarin_dictionary_entries
           WHERE simplified LIKE ? OR traditional LIKE ? OR pinyin_numeric LIKE ? OR pinyin_marked LIKE ? OR definitions_json LIKE ?
           ORDER BY hsk_level ASC, frequency_rank ASC LIMIT ?`,
          [like, like, like, like, like, limit],
        );
        if (rows.length > 0) {
          return rows.map((r) => ({
            id: r.id,
            simplified: r.simplified,
            traditional: r.traditional,
            pinyin_marked: r.pinyin_marked,
            definitions: JSON.parse(r.definitions_json || "[]") as string[],
            hsk_level: r.hsk_level,
          }));
        }
      } catch {
        // fallback cleanly
      }
    }
    const lower = q.toLowerCase();
    return STARTER_FALLBACK_CHARS.filter(
      (c) =>
        c.char.includes(q) ||
        c.pinyin.toLowerCase().includes(lower) ||
        c.definition.toLowerCase().includes(lower),
    ).map((c) => ({
      id: `fallback:${c.char}`,
      simplified: c.char,
      traditional: c.traditional,
      pinyin_marked: c.pinyin,
      definitions: [c.definition],
      hsk_level: c.hsk_level,
    }));
  }

  getGrammarRules(hskLevel?: number): OfflineGrammarRecord[] {
    if (this.packDb) {
      try {
        const sql =
          hskLevel !== undefined
            ? "SELECT * FROM grammar_rules WHERE hsk_level = ? ORDER BY id"
            : "SELECT * FROM grammar_rules ORDER BY hsk_level, id";
        const rows = this.packDb.getAllSync<{
          id: string;
          hsk_level: number;
          category: string;
          title_en: string;
          title_pt: string;
          pattern: string;
          explanation_en: string;
          explanation_pt: string;
          examples_json: string;
        }>(sql, hskLevel !== undefined ? [hskLevel] : []);
        if (rows.length > 0) {
          return rows.map((r) => ({
            id: r.id,
            hsk_level: r.hsk_level,
            category: r.category,
            title_en: r.title_en,
            title_pt: r.title_pt,
            pattern: r.pattern,
            explanation_en: r.explanation_en,
            explanation_pt: r.explanation_pt,
            examples: JSON.parse(r.examples_json || "[]") as OfflineGrammarRecord["examples"],
          }));
        }
      } catch {
        // fallback cleanly
      }
    }
    return hskLevel !== undefined
      ? STARTER_FALLBACK_GRAMMAR.filter((g) => g.hsk_level === hskLevel)
      : STARTER_FALLBACK_GRAMMAR;
  }

  getNuancePairs(): OfflineNuanceRecord[] {
    if (this.packDb) {
      try {
        const rows = this.packDb.getAllSync<{
          id: string;
          hsk_level: number;
          words_json: string;
          summary_en: string;
          summary_pt: string;
          register_notes_en: string;
          register_notes_pt: string;
        }>("SELECT * FROM nuance_pairs ORDER BY hsk_level, id");
        if (rows.length > 0) {
          return rows.map((r) => ({
            id: r.id,
            hsk_level: r.hsk_level,
            words: JSON.parse(r.words_json || "[]") as string[],
            summary_en: r.summary_en,
            summary_pt: r.summary_pt,
            register_notes_en: r.register_notes_en,
            register_notes_pt: r.register_notes_pt,
          }));
        }
      } catch {
        // fallback cleanly
      }
    }
    return STARTER_FALLBACK_NUANCES;
  }

  getPassages(hskLevel?: number): OfflinePassageRecord[] {
    if (this.packDb) {
      try {
        const sql =
          hskLevel !== undefined
            ? "SELECT * FROM graded_passages WHERE hsk_level = ? ORDER BY id"
            : "SELECT * FROM graded_passages ORDER BY hsk_level, id";
        const rows = this.packDb.getAllSync<{
          id: string;
          hsk_level: number;
          topic: string;
          title_zh: string;
          title_en: string;
          title_pt: string;
          sentences_json: string;
        }>(sql, hskLevel !== undefined ? [hskLevel] : []);
        if (rows.length > 0) {
          return rows.map((r) => ({
            id: r.id,
            hsk_level: r.hsk_level,
            topic: r.topic,
            title_zh: r.title_zh,
            title_en: r.title_en,
            title_pt: r.title_pt,
            sentences: JSON.parse(r.sentences_json || "[]") as OfflinePassageRecord["sentences"],
          }));
        }
      } catch {
        // fallback cleanly
      }
    }
    return hskLevel !== undefined
      ? STARTER_FALLBACK_PASSAGES.filter((p) => p.hsk_level === hskLevel)
      : STARTER_FALLBACK_PASSAGES;
  }

  recordOfflineReview(params: {
    targetKey: string;
    itemType: "hanzi" | "writing" | "vocab" | "grammar" | "nuance";
    rating: number;
    hskLevel?: number;
    durationMs?: number;
    reviewedAt?: Date;
  }): LocalStudyCardRow {
    const now = params.reviewedAt ?? new Date();
    const existing = this.userDb.getFirstSync<LocalStudyCardRow>(
      "SELECT * FROM local_mandarin_study_items WHERE target_key = ?",
      [params.targetKey],
    );
    const currentCard = parseCardJson(existing?.card_state_json, now);
    const nextCard = scheduleNextFsrsCard(currentCard, params.rating, now);
    const dueIso = nextCard.due.toISOString();
    const updatedIso = now.toISOString();
    const stateStr = String(nextCard.state);
    const logId = generateClientUuid();

    this.userDb.runSync(
      `INSERT INTO local_mandarin_study_items
       (target_key, item_type, hsk_level, card_state_json, due_at, reps, lapses, state, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(target_key) DO UPDATE SET
         item_type = excluded.item_type,
         hsk_level = excluded.hsk_level,
         card_state_json = excluded.card_state_json,
         due_at = excluded.due_at,
         reps = excluded.reps,
         lapses = excluded.lapses,
         state = excluded.state,
         updated_at = excluded.updated_at`,
      [
        params.targetKey,
        params.itemType,
        params.hskLevel ?? existing?.hsk_level ?? 1,
        JSON.stringify(nextCard),
        dueIso,
        nextCard.reps,
        nextCard.lapses,
        stateStr,
        updatedIso,
      ],
    );

    this.userDb.runSync(
      `INSERT INTO local_fsrs_review_logs
       (id, item_type, target_key, rating, review_duration_ms, reviewed_at, hsk_level, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        logId,
        params.itemType,
        params.targetKey,
        Math.round(params.rating),
        params.durationMs ?? 0,
        updatedIso,
        params.hskLevel ?? 1,
      ],
    );

    return {
      id: params.targetKey,
      item_type: params.itemType,
      target_key: params.targetKey,
      hsk_level: params.hskLevel ?? 1,
      card_state_json: JSON.stringify(nextCard),
      due_at: dueIso,
      reps: nextCard.reps,
      lapses: nextCard.lapses,
      state: stateStr,
      updated_at: updatedIso,
    };
  }

  getDueReviewCards(limit = 30, now = new Date()): LocalStudyCardRow[] {
    const dueRows = this.userDb.getAllSync<LocalStudyCardRow>(
      `SELECT target_key as id, item_type, target_key, hsk_level, card_state_json, due_at, reps, lapses, state, updated_at
       FROM local_mandarin_study_items
       WHERE due_at <= ?
       ORDER BY due_at ASC LIMIT ?`,
      [now.toISOString(), limit],
    );
    if (dueRows.length > 0) return dueRows;

    // Seed starter cards seamlessly on first visit if deck is empty so offline users can review right away.
    const totalCount = this.userDb.getFirstSync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM local_mandarin_study_items",
    );
    if ((totalCount?.cnt ?? 0) === 0) {
      const nowIso = now.toISOString();
      return STARTER_FALLBACK_CHARS.map((c) => ({
        id: c.char,
        item_type: "hanzi",
        target_key: c.char,
        hsk_level: c.hsk_level,
        card_state_json: "{}",
        due_at: nowIso,
        reps: 0,
        lapses: 0,
        state: "new",
        updated_at: nowIso,
      }));
    }
    return [];
  }

  recordOfflineWritingAttempt(params: {
    char: string;
    mode: "guided" | "ghost" | "blind";
    accuracyScore: number;
    mistakesCount: number;
    strokesCompleted: number;
    durationMs: number;
  }): string {
    const id = generateClientUuid();
    this.userDb.runSync(
      `INSERT INTO local_writing_attempts
       (id, char, mode, accuracy_score, mistakes_count, strokes_completed, duration_ms, created_at, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        id,
        params.char.trim().slice(0, 8),
        params.mode,
        params.accuracyScore,
        params.mistakesCount,
        params.strokesCompleted,
        params.durationMs,
        new Date().toISOString(),
      ],
    );
    return id;
  }

  enqueueOfflineAiRequest(params: {
    kind: "dissect" | "nuance" | "compose";
    text?: string;
    words?: string[];
    nativeLang: string;
    hskLevel?: number;
  }): string {
    const id = generateClientUuid();
    this.userDb.runSync(
      `INSERT INTO local_queued_ai_requests
       (id, kind, text, words_json, native_lang, hsk_level, created_at, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        id,
        params.kind,
        params.text ?? null,
        JSON.stringify(params.words ?? []),
        params.nativeLang,
        params.hskLevel ?? 2,
        new Date().toISOString(),
      ],
    );
    return id;
  }

  getPendingQueueCounts(): { reviewLogs: number; writingAttempts: number; queuedAi: number } {
    const r = this.userDb.getFirstSync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM local_fsrs_review_logs WHERE synced = 0",
    );
    const w = this.userDb.getFirstSync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM local_writing_attempts WHERE synced = 0",
    );
    const q = this.userDb.getFirstSync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM local_queued_ai_requests WHERE synced = 0",
    );
    return {
      reviewLogs: r?.cnt ?? 0,
      writingAttempts: w?.cnt ?? 0,
      queuedAi: q?.cnt ?? 0,
    };
  }

  buildSyncPayload() {
    const reviewRows = this.userDb.getAllSync<{
      id: string;
      item_type: "hanzi" | "writing" | "vocab" | "grammar" | "nuance";
      target_key: string;
      rating: number;
      review_duration_ms: number;
      reviewed_at: string;
      hsk_level: number;
    }>("SELECT id, item_type, target_key, rating, review_duration_ms, reviewed_at, hsk_level FROM local_fsrs_review_logs WHERE synced = 0");

    const attemptRows = this.userDb.getAllSync<{
      id: string;
      char: string;
      mode: "guided" | "ghost" | "blind";
      accuracy_score: number;
      mistakes_count: number;
      strokes_completed: number;
      duration_ms: number;
      created_at: string;
    }>("SELECT id, char, mode, accuracy_score, mistakes_count, strokes_completed, duration_ms, created_at FROM local_writing_attempts WHERE synced = 0");

    const aiRows = this.userDb.getAllSync<{
      id: string;
      kind: "dissect" | "nuance" | "compose";
      text: string | null;
      words_json: string;
      native_lang: string;
      hsk_level: number;
    }>("SELECT id, kind, text, words_json, native_lang, hsk_level FROM local_queued_ai_requests WHERE synced = 0");

    return {
      review_logs: reviewRows,
      writing_attempts: attemptRows,
      queued_ai_requests: aiRows.map((a) => ({
        client_id: a.id,
        kind: a.kind,
        text: a.text,
        words: JSON.parse(a.words_json || "[]") as string[],
        native_lang: a.native_lang,
        hsk_level: a.hsk_level,
        fast: false,
      })),
    };
  }

  markSynced(params: {
    reviewLogIds: string[];
    writingAttemptIds: string[];
    queuedAiIds: string[];
    queuedAiResults?: { client_id?: string | null; kind: string; result: unknown }[];
    serverStudyItems?: Array<Record<string, unknown>>;
  }): void {
    for (const id of params.reviewLogIds) {
      this.userDb.runSync("UPDATE local_fsrs_review_logs SET synced = 1 WHERE id = ?", [id]);
    }
    for (const id of params.writingAttemptIds) {
      this.userDb.runSync("UPDATE local_writing_attempts SET synced = 1 WHERE id = ?", [id]);
    }
    for (const id of params.queuedAiIds) {
      this.userDb.runSync("UPDATE local_queued_ai_requests SET synced = 1 WHERE id = ?", [id]);
    }
    for (const item of params.queuedAiResults ?? []) {
      const key = item.client_id ?? generateClientUuid();
      this.userDb.runSync(
        `INSERT INTO local_cached_ai_results (cache_key, kind, result_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET result_json = excluded.result_json, updated_at = excluded.updated_at`,
        [key, item.kind, JSON.stringify(item.result), new Date().toISOString()],
      );
    }
    for (const item of params.serverStudyItems ?? []) {
      const targetKey = typeof item.target_key === "string" ? item.target_key : "";
      const dueAt = typeof item.due_at === "string" ? item.due_at : "";
      if (!targetKey || !dueAt) continue;
      const itemType = typeof item.item_type === "string" ? item.item_type : "hanzi";
      const hskLevel = typeof item.hsk_level === "number" ? item.hsk_level : 1;
      const reps = typeof item.reps === "number" ? item.reps : 0;
      const lapses = typeof item.lapses === "number" ? item.lapses : 0;
      const state = typeof item.state === "string" ? item.state : "review";
      const updatedAt = typeof item.updated_at === "string" ? item.updated_at : new Date().toISOString();
      this.userDb.runSync(
        `INSERT INTO local_mandarin_study_items
         (target_key, item_type, hsk_level, card_state_json, due_at, reps, lapses, state, updated_at)
         VALUES (?, ?, ?, '{}', ?, ?, ?, ?, ?)
         ON CONFLICT(target_key) DO UPDATE SET
           due_at = excluded.due_at,
           reps = excluded.reps,
           lapses = excluded.lapses,
           state = excluded.state,
           updated_at = excluded.updated_at`,
        [targetKey, itemType, hskLevel, dueAt, reps, lapses, state, updatedAt],
      );
    }
  }

  saveCachedAiResult(cacheKey: string, kind: "dissect" | "nuance" | "compose", result: unknown): void {
    this.userDb.runSync(
      `INSERT INTO local_cached_ai_results (cache_key, kind, result_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET kind = excluded.kind, result_json = excluded.result_json, updated_at = excluded.updated_at`,
      [cacheKey, kind, JSON.stringify(result), new Date().toISOString()],
    );
  }

  listCachedAiResults(kind?: "dissect" | "nuance" | "compose"): Array<{
    cache_key: string;
    kind: string;
    result: Record<string, unknown>;
    updated_at: string;
  }> {
    const rows = kind
      ? this.userDb.getAllSync<{ cache_key: string; kind: string; result_json: string; updated_at: string }>(
          "SELECT cache_key, kind, result_json, updated_at FROM local_cached_ai_results WHERE kind = ? ORDER BY updated_at DESC LIMIT 20",
          [kind],
        )
      : this.userDb.getAllSync<{ cache_key: string; kind: string; result_json: string; updated_at: string }>(
          "SELECT cache_key, kind, result_json, updated_at FROM local_cached_ai_results ORDER BY updated_at DESC LIMIT 20",
        );
    return rows.map((r) => ({
      cache_key: r.cache_key,
      kind: r.kind,
      result: JSON.parse(r.result_json || "{}") as Record<string, unknown>,
      updated_at: r.updated_at,
    }));
  }

  listQueuedAiRequests(): QueuedAiRequestItem[] {
    const rows = this.userDb.getAllSync<{
      id: string;
      kind: "dissect" | "nuance" | "compose";
      text: string | null;
      words_json: string;
      native_lang: string;
      hsk_level: number;
      created_at: string;
    }>(
      "SELECT id, kind, text, words_json, native_lang, hsk_level, created_at FROM local_queued_ai_requests WHERE synced = 0 ORDER BY created_at DESC",
    );
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      text: r.text,
      words: JSON.parse(r.words_json || "[]") as string[],
      native_lang: r.native_lang,
      hsk_level: r.hsk_level,
      created_at: r.created_at,
    }));
  }
}
