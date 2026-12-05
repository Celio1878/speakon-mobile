import * as SQLite from "expo-sqlite";
import { LocalSpeakOnDb } from "@/storage/localDatabase";
import type { SqlBindParam, SqliteDriver } from "@/storage/sqliteTypes";

export * from "@/storage/localDatabase";
export * from "@/storage/sqliteTypes";

export function createExpoSqliteDriver(dbName = "speakon_local.db"): SqliteDriver {
  const db = SQLite.openDatabaseSync(dbName);
  return {
    execSync: (sql) => {
      db.execSync(sql);
    },
    runSync: (sql, params = []) => {
      db.runSync(sql, params);
    },
    getFirstSync: <T,>(sql: string, params: SqlBindParam[] = []) => {
      return db.getFirstSync<T>(sql, params);
    },
    getAllSync: <T,>(sql: string, params: SqlBindParam[] = []) => {
      return db.getAllSync<T>(sql, params);
    },
  };
}

export { LocalSpeakOnDb };
