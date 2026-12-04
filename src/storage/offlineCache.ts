import type {
  MeResponse,
  PronunciationAnalyticsResponse,
  SessionSummaryResponse,
  SpeakingTimeResponse,
  StreakResponse,
  TurnResponse,
} from "@/api/client";

export type SqlBindParam = string | number | null;

export interface SqliteDriver {
  execSync: (sql: string) => void;
  runSync: (sql: string, params?: SqlBindParam[]) => void;
  getFirstSync: <T>(sql: string, params?: SqlBindParam[]) => T | null;
  getAllSync: <T>(sql: string, params?: SqlBindParam[]) => T[];
}

export interface CachedAnalyticsSnapshot {
  streak: StreakResponse | null;
  speakingTime: SpeakingTimeResponse | null;
  pronunciation: PronunciationAnalyticsResponse | null;
  updatedAt: string;
}

export const SQLITE_SCHEMA_STATEMENTS = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS cached_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cached_sessions (
  id TEXT PRIMARY KEY,
  target_language TEXT NOT NULL,
  cefr_level TEXT NOT NULL,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cached_turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES cached_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cached_turns_session_idx
  ON cached_turns (session_id, turn_index);

CREATE TABLE IF NOT EXISTS cached_analytics (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/**
 * Offline-first mobile cache preserving user profile, sessions, turns, and streaks in SQLite WAL.
 */
export class MobileOfflineCache {
  private readonly db: SqliteDriver;

  constructor(driver: SqliteDriver) {
    this.db = driver;
    this.db.execSync(SQLITE_SCHEMA_STATEMENTS);
  }

  upsertProfile(profile: MeResponse): void {
    this.db.runSync(
      `INSERT INTO cached_profile (id, payload_json, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      [JSON.stringify(profile), new Date().toISOString()],
    );
  }

  getProfile(): MeResponse | null {
    const row = this.db.getFirstSync<{ payload_json: string }>(
      "SELECT payload_json FROM cached_profile WHERE id = 1",
    );
    return row ? (JSON.parse(row.payload_json) as MeResponse) : null;
  }

  upsertSessions(sessions: SessionSummaryResponse[]): void {
    for (const item of sessions) {
      this.db.runSync(
        `INSERT INTO cached_sessions (id, target_language, cefr_level, title, topic, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           target_language = excluded.target_language,
           cefr_level = excluded.cefr_level,
           title = excluded.title,
           topic = excluded.topic,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`,
        [
          item.id,
          item.target_language,
          item.cefr_level,
          item.title,
          item.topic,
          item.updated_at,
          JSON.stringify(item),
        ],
      );
    }
  }

  listSessions(): SessionSummaryResponse[] {
    const rows = this.db.getAllSync<{ payload_json: string }>(
      "SELECT payload_json FROM cached_sessions ORDER BY updated_at DESC",
    );
    return rows.map((row) => JSON.parse(row.payload_json) as SessionSummaryResponse);
  }

  deleteSession(sessionId: string): void {
    this.db.runSync("DELETE FROM cached_sessions WHERE id = ?", [sessionId]);
  }

  upsertTurns(sessionId: string, turns: TurnResponse[]): void {
    for (const turn of turns) {
      this.db.runSync(
        `INSERT INTO cached_turns (id, session_id, turn_index, created_at, payload_json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           session_id = excluded.session_id,
           turn_index = excluded.turn_index,
           created_at = excluded.created_at,
           payload_json = excluded.payload_json`,
        [turn.id, sessionId, turn.turn_index, turn.created_at, JSON.stringify(turn)],
      );
    }
  }

  listTurns(sessionId: string): TurnResponse[] {
    const rows = this.db.getAllSync<{ payload_json: string }>(
      "SELECT payload_json FROM cached_turns WHERE session_id = ? ORDER BY turn_index ASC, created_at ASC",
      [sessionId],
    );
    return rows.map((row) => JSON.parse(row.payload_json) as TurnResponse);
  }

  upsertAnalytics(snapshot: CachedAnalyticsSnapshot): void {
    this.db.runSync(
      `INSERT INTO cached_analytics (id, payload_json, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      [JSON.stringify(snapshot), snapshot.updatedAt],
    );
  }

  getAnalytics(): CachedAnalyticsSnapshot | null {
    const row = this.db.getFirstSync<{ payload_json: string }>(
      "SELECT payload_json FROM cached_analytics WHERE id = 1",
    );
    return row ? (JSON.parse(row.payload_json) as CachedAnalyticsSnapshot) : null;
  }

  setCursor(key: string, value: string): void {
    this.db.runSync(
      `INSERT INTO sync_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  }

  getCursor(key: string): string | null {
    const row = this.db.getFirstSync<{ value: string }>(
      "SELECT value FROM sync_meta WHERE key = ?",
      [key],
    );
    return row?.value ?? null;
  }

  clearAll(): void {
    this.db.execSync(
      "DELETE FROM cached_turns; DELETE FROM cached_sessions; DELETE FROM cached_profile; DELETE FROM cached_analytics; DELETE FROM sync_meta;",
    );
  }
}
