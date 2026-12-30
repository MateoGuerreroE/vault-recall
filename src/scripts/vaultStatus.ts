import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { closeDb, pool } from "../db/client.js";

/** Bump when the note format changes; keep in step with the command templates. */
const TEMPLATE_VERSION = 2;
const VERSION_LINE = /^(?:template:|\*\*Template:\*\*)\s*(\d+)/m;

/** Pages the tree is made of: server-written (heading + parent only) or `node_type` pages. */
function isTreePage(content: string): boolean {
	if (/^node_type:/m.test(content)) return true;
	const lines = content.split("\n").filter((line) => line.trim() !== "");
	return (
		lines.length > 0 &&
		lines.every((l) => l.startsWith("# ") || l.startsWith("**Parent:** "))
	);
}

/**
 * Lists which notes still need migrating, without spending any model tokens.
 * A note is done when it is indexed and carries the current template version.
 */
async function main() {
	const args = process.argv.slice(2);
	const dir = args[0];
	const limitAt = args.indexOf("--limit");
	const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : 10;
	if (!dir || !existsSync(dir) || !(limit > 0)) {
		throw new Error("usage: pnpm vault:status <vaultDir> [--limit N]");
	}
	const vaultDir = path.resolve(dir);

	const { rows } = await pool.query<{ session_id: string }>(
		`SELECT session_id FROM sessions`,
	);
	const indexed = new Set(rows.map((row) => row.session_id));

	const pending: { file: string; reason: string; chars: number }[] = [];
	let current = 0;
	const entries = await readdir(vaultDir, { recursive: true });
	for (const entry of entries.sort()) {
		const hidden = entry.split(path.sep).some((part) => part.startsWith("."));
		if (hidden || !entry.endsWith(".md")) continue;
		const file = path.join(vaultDir, entry);
		const content = await readFile(file, "utf8");
		if (isTreePage(content)) continue;

		const reasons: string[] = [];
		if (!indexed.has(path.basename(entry, ".md"))) reasons.push("unindexed");
		const version = Number(VERSION_LINE.exec(content)?.[1] ?? 0);
		if (version < TEMPLATE_VERSION) reasons.push("outdated");
		if (reasons.length === 0) current++;
		else pending.push({ file, reason: reasons.join("+"), chars: content.length });
	}

	const tokens = Math.round(pending.reduce((sum, p) => sum + p.chars, 0) / 4);
	console.log(
		`current: ${current}  pending: ${pending.length}  (~${tokens} input tokens to read all pending)`,
	);
	for (const p of pending.slice(0, limit)) console.log(`${p.reason}\t${p.file}`);
}

main()
	.catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	})
	.finally(closeDb);
