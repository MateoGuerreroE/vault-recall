/**
 * Returns the frontmatter (if any) plus the `## Digest` section of a session
 * note. A note without a Digest is returned whole, so nothing is lost.
 */
export function extractFrontmatterAndDigest(content: string): string {
	const lines = content.split("\n");
	const start = lines.findIndex((line) => line.trim() === "## Digest");
	if (start < 0) return content.trimEnd();

	const next = lines.findIndex((line, i) => i > start && line.startsWith("## "));
	const digest = lines.slice(start, next < 0 ? undefined : next);
	// Drop a section separator left at the end.
	while (["", "---"].includes(digest.at(-1)?.trim() ?? "x")) digest.pop();

	const close = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
	const frontmatter = close > 0 ? lines.slice(0, close + 1) : [];
	return [...frontmatter, ...digest].join("\n").trimEnd();
}
