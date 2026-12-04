import * as SQLite from "expo-sqlite";
import { MobileOfflineCache, type SqlBindParam, type SqliteDriver } from "./offlineCache";

export * from "./offlineCache";

export function createExpoSqliteDriver(dbName = "speakon_mobile.db"): SqliteDriver {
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

export { MobileOfflineCache };
