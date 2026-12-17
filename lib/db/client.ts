import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type PortfolioDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseConnection {
  db: PortfolioDatabase;
  sqlite: Database.Database;
  dbPath: string;
}

export function resolveDatabasePath(customPath?: string): string {
  const configured = customPath ?? process.env.DATABASE_PATH ?? './data/portfolio.sqlite';
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export function ensureDatabaseDirectory(dbPath: string): void {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function createDatabaseClient(customPath?: string): DatabaseConnection {
  const dbPath = resolveDatabasePath(customPath);
  ensureDatabaseDirectory(dbPath);

  const sqlite = new Database(dbPath);
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');

  const db = drizzle(sqlite, { schema });
  return { db, sqlite, dbPath };
}

const globalForDb = globalThis as unknown as {
  __portfolioDbConn?: DatabaseConnection;
};

export function getDb(): PortfolioDatabase {
  const targetPath = resolveDatabasePath();
  if (!globalForDb.__portfolioDbConn || globalForDb.__portfolioDbConn.dbPath !== targetPath) {
    if (globalForDb.__portfolioDbConn) {
      globalForDb.__portfolioDbConn.sqlite.close();
    }
    globalForDb.__portfolioDbConn = createDatabaseClient(targetPath);
  }
  return globalForDb.__portfolioDbConn.db;
}
