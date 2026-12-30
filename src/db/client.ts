import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { config } from "../config.js";

const schemaPath = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"schema.sql",
);

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

export async function ensureSchema(): Promise<void> {
	const schema = await readFile(schemaPath, "utf8");
	await pool.query(schema);
}

export async function closeDb(): Promise<void> {
	await pool.end();
}
