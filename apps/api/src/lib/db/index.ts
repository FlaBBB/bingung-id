import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "./migrate.ts";
import * as schema from "./schema.ts";

/**
 * One SQLite file on a Docker volume. SQLite rather than Postgres because the
 * deployment has no Postgres service and a 256 MB memory cap; at this scale a single
 * writer costs nothing and the file survives redeploys. Moving to Postgres later is a
 * `drizzle-orm/pg-core` swap in `schema.ts` plus this file.
 *
 * `:memory:` under NODE_ENV=test so the suite never touches a real file.
 */

const DEFAULT_PATH = "./.data/bingung.db";

export function databasePath(): string {
	const configured = process.env.DATABASE_PATH;
	if (configured) return configured;
	return process.env.NODE_ENV === "test" ? ":memory:" : resolve(DEFAULT_PATH);
}

function open(path: string) {
	if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
	const sqlite = new Database(path, { create: true });
	migrate(sqlite);
	return drizzle(sqlite, { schema });
}

export const db = open(databasePath());

export type Db = typeof db;
export { schema };
