import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { closeDb, pool } from "../db/client.js";

/**
 * Reconciles the index with the vault after notes are moved or deleted.
 * Dry run unless --apply. Only touches rows whose path is inside <vaultDir>,
 * so other vaults sharing the database are left alone. Edited or renamed
 * notes need to be indexed again, since summaries are written by the model.
 */
async function main() {
	const args = process.argv.slice(2);
	const apply = args.includes("--apply");
	const dir = args.find((arg) => !arg.startsWith("--"));
	if (!dir || !existsSync(dir)) {
		throw new Error("usage: pnpm vault:sync <existing vaultDir> [--apply]");
	}
	const vaultDir = path.resolve(dir);

	const found = new Map<string, string[]>();
	for (const entry of await readdir(vaultDir, { recursive: true })) {
		if (!entry.endsWith(".md")) continue;
		const name = path.basename(entry, ".md");
		found.set(name, [...(found.get(name) ?? []), path.join(vaultDir, entry)]);
	}

	const { rows } = await pool.query<{
		id: string;
		session_id: string;
		session_path: string;
	}>(`SELECT id, session_id, session_path FROM sessions`);

	let changes = 0;
	for (const row of rows) {
		if (!row.session_path.startsWith(vaultDir + path.sep)) continue;
		if (existsSync(row.session_path)) continue;
		const matches = found.get(row.session_id) ?? [];
		if (matches.length > 1) {
			console.log(`skip (several files named ${row.session_id}.md)`);
			continue;
		}
		changes++;
		const moved = matches[0];
		console.log(
			moved
				? `moved   ${row.session_id} -> ${moved}`
				: `missing ${row.session_id} (${row.session_path})`,
		);
		if (!apply) continue;
		if (moved) {
			await pool.query(`UPDATE sessions SET session_path = $1 WHERE id = $2`, [
				moved,
				row.id,
			]);
		} else {
			await pool.query(`DELETE FROM sessions WHERE id = $1`, [row.id]);
		}
	}
	console.log(
		`${changes} stale entr${changes === 1 ? "y" : "ies"}${apply ? " fixed" : " (dry run, pass --apply to fix)"}`,
	);
}

main()
	.catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	})
	.finally(closeDb);
