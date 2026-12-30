import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Builds the repo -> sub-project -> ticket -> session tree in the vault.
 * Every link points from child to parent; parent pages never list children
 * (Obsidian backlinks and graph view show them), so no page grows with the vault.
 */
export interface TreeInput {
	vaultDir: string;
	repo: string;
	/** Only for monorepos. */
	subProject?: string;
}

const PARENT_PREFIX = "**Parent:** ";

const slug = (value: string) =>
	value
		.trim()
		.replace(/[^A-Za-z0-9._-]+/g, "-")
		.replace(/^[.-]+|-+$/g, "");

/** Creates the page if missing; otherwise only adds parent links it lacks. */
async function ensureNode(
	vaultDir: string,
	name: string,
	title: string,
	parents: string[],
): Promise<void> {
	const file = path.join(vaultDir, `${name}.md`);
	const links = parents.map((parent) => `[[${parent}]]`);
	try {
		const line = links.length ? `\n${PARENT_PREFIX}${links.join(" · ")}\n` : "";
		await writeFile(file, `# ${title}\n${line}`, { flag: "wx" });
		return;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
	}
	const content = await readFile(file, "utf8");
	const lines = content.split("\n");
	const at = lines.findIndex((l) => l.startsWith(PARENT_PREFIX));
	const existing = at >= 0 ? (lines[at]?.match(/\[\[[^\]]+\]\]/g) ?? []) : [];
	const merged = withoutShortcuts([...new Set([...existing, ...links])]);
	if (merged.join() === existing.join()) return;
	const line = `${PARENT_PREFIX}${merged.join(" · ")}`;
	if (at >= 0) lines[at] = line;
	else lines.push(line, "");
	await writeFile(file, lines.join("\n"));
}

/** A repo link is redundant once one of that repo's sub-projects is a parent. */
function withoutShortcuts(links: string[]): string[] {
	return links.filter((link) => {
		const repo = /^\[\[repo-(.+)\]\]$/.exec(link)?.[1];
		return !repo || !links.some((l) => l.startsWith(`[[project-${repo}-`));
	});
}

/** Sets the note's single parent line: after frontmatter and title, if present. */
export function withParent(content: string, parent: string): string {
	const line = `${PARENT_PREFIX}[[${parent}]]`;
	const lines = content.split("\n");
	const existing = lines.findIndex((l) => l.startsWith(PARENT_PREFIX));
	if (existing >= 0) {
		lines[existing] = line;
		return lines.join("\n");
	}
	let start = 0;
	if (lines[0] === "---") {
		const close = lines.indexOf("---", 1);
		if (close > 0) start = close + 1;
	}
	let next = start;
	while (next < lines.length && lines[next]?.trim() === "") next++;
	const at = lines[next]?.startsWith("# ") ? next + 1 : start;
	lines.splice(at, 0, "", line);
	return lines.join("\n");
}

/** Returns the name of the page the note was attached to. */
export async function attachToTree(
	tree: TreeInput,
	sessionPath: string,
	ticket?: string,
): Promise<string> {
	const vaultDir = path.resolve(tree.vaultDir);
	const relative = path.relative(vaultDir, path.resolve(sessionPath));
	if (relative.startsWith("..") || path.isAbsolute(relative)) {
		throw new Error(`sessionPath is not inside vaultDir ${vaultDir}`);
	}
	const repo = slug(tree.repo);
	if (!repo) throw new Error("tree.repo is empty");
	const note = await readFile(sessionPath, "utf8");
	await mkdir(vaultDir, { recursive: true });

	let parent = `repo-${repo}`;
	await ensureNode(vaultDir, parent, tree.repo, []);
	const sub = tree.subProject ? slug(tree.subProject) : "";
	if (sub) {
		const name = `project-${repo}-${sub}`;
		await ensureNode(vaultDir, name, `${tree.repo} / ${tree.subProject}`, [parent]);
		parent = name;
	}
	const ticketName = ticket ? slug(ticket) : "";
	if (ticketName) {
		await ensureNode(vaultDir, ticketName, ticketName, [parent]);
		parent = ticketName;
	}
	await writeFile(sessionPath, withParent(note, parent));
	return parent;
}
