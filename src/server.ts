import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MemoryStore } from "./core/memoryStore.js";

/**
 * Builds the MCP server and registers tools against the execution layer
 * (MemoryStore). Knows nothing about how it will be transported.
 */
export function createServer(memoryStore: MemoryStore): McpServer {
	const server = new McpServer({ name: "memory-mcp", version: "0.1.0" });

	server.registerTool(
		"index_session",
		{
			description:
				"Index a dev session's summary metadata for later semantic search",
			inputSchema: {
				sessionId: z
					.string()
					.describe("Stable external id, e.g. 2026-07-28-sep-99"),
				project: z.string(),
				ticket: z.string().optional(),
				branch: z.string().optional(),
				repository: z.string().optional(),
				sessionDate: z.string().describe("ISO date, e.g. 2026-07-28"),
				topics: z.array(z.string()).optional(),
				decisions: z.array(z.string()).optional(),
				summary: z
					.string()
					.describe("Short, descriptive summary — this is what search returns"),
				sessionPath: z
					.string()
					.describe("Path to the file holding the full session content"),
				filesTouched: z
					.array(z.string())
					.describe("Code files this session touched"),
				tree: z
					.object({
						vaultDir: z.string().describe("Absolute path of the vault folder"),
						repo: z.string().describe("Repository name, not a URL"),
						subProject: z
							.string()
							.optional()
							.describe("Monorepos only: the internal project"),
					})
					.optional()
					.describe(
						"Pass to have the server create the repo/sub-project/ticket pages and write the note's Parent line. Do not create or edit those pages yourself.",
					),
			},
		},
		async (input) => {
			const result = await memoryStore.index(input);
			return { content: [{ type: "text", text: JSON.stringify(result) }] };
		},
	);

	server.registerTool(
		"search_sessions",
		{
			description:
				"Semantic search over indexed dev sessions. Returns metadata only (project, ticket, branch, topics, summary, distance) — each hit includes its cosine distance (0 = identical, 2 = opposite) to the query, so relevance can be judged by the number, not just the text. By default only hits within maxDistance 0.42 are returned (empirically, unrelated noise in this corpus starts around 0.40-0.47 while genuinely relevant hits stay under ~0.39) — if that comes back thin, retry with a larger maxDistance rather than assuming there's nothing to find. Summary is truncated and decisions are omitted to keep results cheap; pass verbose: true for full fidelity. Pass project to scope the search to one project and cut cross-project noise.",
			inputSchema: {
				query: z.string().describe("Natural-language query"),
				limit: z.number().int().positive().max(50).optional(),
				project: z
					.string()
					.optional()
					.describe(
						"Filter to this project — cuts cross-project noise before ranking",
					),
				verbose: z
					.boolean()
					.optional()
					.describe(
						"Return full summary + decisions instead of a truncated snippet. Default false.",
					),
				maxDistance: z
					.number()
					.min(0)
					.max(2)
					.optional()
					.describe(
						"Cosine distance cutoff (0-2, lower = closer). Defaults to 0.42, calibrated to exclude unrelated noise. Pass a larger value to widen the search if the default scope returns too few results.",
					),
			},
		},
		async ({ query, limit, project, verbose, maxDistance }) => {
			const results = await memoryStore.search({
				query,
				limit,
				project,
				verbose,
				maxDistance,
			});
			return { content: [{ type: "text", text: JSON.stringify(results) }] };
		},
	);

	server.registerTool(
		"find_sessions",
		{
			description:
				"Exact lookup of indexed sessions, newest first. Use this instead of search_sessions when you know a concrete identifier: a ticket id, project, branch, file path, or an exact name or error string. Filters combine with AND; pass at least one. It matches indexed metadata only (summary, topics, decisions, ticket, branch), not the full note text. Use search_sessions for vague or conceptual questions.",
			inputSchema: {
				ticket: z.string().optional().describe("Ticket id, e.g. SEP-99"),
				project: z.string().optional(),
				branch: z.string().optional(),
				text: z
					.string()
					.optional()
					.describe("Literal substring, case-insensitive"),
				file: z
					.string()
					.optional()
					.describe("Part of a touched file path, case-insensitive"),
				limit: z.number().int().positive().max(50).optional(),
			},
		},
		async (input) => {
			const results = await memoryStore.find(input);
			return { content: [{ type: "text", text: JSON.stringify(results) }] };
		},
	);

	server.registerTool(
		"get_session_files",
		{
			description:
				"Resolve previously-chosen session ids to their sessionPath and filesTouched. Does NOT return file contents — the caller must Read sessionPath itself to load the note. Prefer get_context instead unless you specifically need sessionPath without the Digest text (e.g. you're about to do a full Read anyway).",
			inputSchema: {
				ids: z
					.array(z.string().uuid())
					.describe("Session ids returned by search_sessions"),
			},
		},
		async ({ ids }) => {
			const results = await memoryStore.getFiles(ids);
			return { content: [{ type: "text", text: JSON.stringify(results) }] };
		},
	);

	server.registerTool(
		"get_context",
		{
			description:
				"Resolve previously-chosen session ids straight to their frontmatter + `## Digest` text (the whole note if it has no Digest), in one call — this is the tool to use for context-recovery lookups after search_sessions, instead of get_session_files followed by a separate Read/Bash extraction step. Pass only the 2-3 ids you judged actually relevant, not every hit search_sessions returned. Still includes sessionPath and filesTouched, for the rare case the Digest doesn't answer the question and a full Read of that one note is justified.",
			inputSchema: {
				ids: z
					.array(z.string().uuid())
					.max(5)
					.describe(
						"Session ids returned by search_sessions — the ones you judged relevant, capped at 5",
					),
			},
		},
		async ({ ids }) => {
			const results = await memoryStore.getContext(ids);
			return { content: [{ type: "text", text: JSON.stringify(results) }] };
		},
	);

	return server;
}
