import 'dotenv/config';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createDatabaseClient } from '../lib/db/client';

async function main() {
  const { db, sqlite, dbPath } = createDatabaseClient();
  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

  try {
    migrate(db, { migrationsFolder });
    console.log(`Database migrated successfully at ${dbPath}`);
  } finally {
    sqlite.close();
  }
}

main().catch((error) => {
  console.error('Database migration failed:', error);
  process.exit(1);
});
