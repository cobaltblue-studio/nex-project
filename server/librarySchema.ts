import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { db } from "./db";

/** 찜·플레이리스트 tables (idempotent). Runs at boot so code never goes live before its tables exist. */
export async function ensureLibraryTables(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const ddl = readFileSync(join(here, "..", "migrations", "20261218_add_saves_and_playlists.sql"), "utf8");
  await db.execute(sql.raw(ddl));
}
