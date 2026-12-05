export type SqlBindParam = string | number | null;

export interface SqliteDriver {
  execSync: (sql: string) => void;
  runSync: (sql: string, params?: SqlBindParam[]) => void;
  getFirstSync: <T>(sql: string, params?: SqlBindParam[]) => T | null;
  getAllSync: <T>(sql: string, params?: SqlBindParam[]) => T[];
}
