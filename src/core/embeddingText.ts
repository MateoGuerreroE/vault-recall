import type { IndexInput } from "./memoryStore.js";

/**
 * Turns the structured session JSON a caller (e.g. a summary skill) sends
 * into a single natural-language blob that embeds well for free-text
 * queries. Kept separate from storage/search so the composition strategy
 * can evolve independently of the DB shape.
 */
export function buildEmbeddingText(input: IndexInput): string {
	const parts = [
		`${input.project}${input.repository ? ` (${input.repository})` : ""}`,
		input.ticket ? `Ticket: ${input.ticket}` : null,
		input.branch ? `Branch: ${input.branch}` : null,
		input.topics?.length ? `Topics: ${input.topics.join(", ")}` : null,
		input.summary,
		input.decisions?.length ? `Decisions: ${input.decisions.join("; ")}` : null,
	];
	return parts.filter((part): part is string => Boolean(part)).join("\n");
}
