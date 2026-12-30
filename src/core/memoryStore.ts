import { readFile } from "node:fs/promises";
import type { Pool, QueryResultRow } from "pg";
import type { EmbeddingProvider } from "../embeddings/embeddingProvider.js";
import { buildEmbeddingText } from "./embeddingText.js";
import { extractFrontmatterAndDigest } from "./digestExtractor.js";
import { attachToTree, type TreeInput } from "./vaultTree.js";

export interface IndexInput {
	sessionId: string;
	project: string;
	ticket?: string;
	branch?: string;
	repository?: string;
	sessionDate: string;
	topics?: string[];
	decisions?: string[];
	summary: string;
	/** Path to the single file holding the full session content — never embedded, only referenced. */
	sessionPath: string;
	/** Code files this session touched. */
	filesTouched: string[];
	/** When given, the server links the note into the vault tree. */
	tree?: TreeInput;
}

export interface IndexResult {
	/** Tree page the note was linked to, if `tree` was given. */
	parent?: string;
	id: string;
	createdAt: string;
}

export interface SearchInput {
	query: string;
	limit?: number;
	/** Restrict results to this project — cuts cross-project noise before ranking. */
	project?: string;
	/** Return full summary + decisions instead of a truncated snippet. Default false. */
	verbose?: boolean;
	/** Cosine distance cutoff (0 = identical, 2 = opposite). Defaults to DEFAULT_MAX_DISTANCE; pass a larger value to loosen the search when the default scope comes back thin. */
	maxDistance?: number;
}

const SUMMARY_SNIPPET_LENGTH = 240;
/**
 * Cosine distance is bounded [0, 2]. Calibrated empirically against this corpus across two
 * unrelated queries: genuinely relevant hits (including same-ticket second-order matches)
 * clustered at <=0.39, unrelated cross-project/cross-topic noise started at >=0.40. 0.42 keeps
 * a small margin above that gap. Callers can pass a larger maxDistance to widen the search when
 * the default scope comes back thin.
 */
const DEFAULT_MAX_DISTANCE = 0.42;

/** Metadata-only search hit — no file contents, no file list, just enough to decide relevance. */
export interface SearchResult {
	id: string;
	sessionId: string;
	project: string;
	ticket: string | null;
	branch: string | null;
	repository: string | null;
	sessionDate: string;
	topics: string[];
	/** Only populated when the search was called with verbose: true. */
	decisions?: string[];
	summary: string;
	/** Indexing timestamp — only populated when verbose: true, since it doesn't help judge relevance. */
	createdAt?: string;
	/** Cosine distance to the query embedding — 0 is identical, 2 is opposite. Lower is closer. */
	distance: number;
}

export interface FindInput {
	ticket?: string;
	project?: string;
	branch?: string;
	/** Case-insensitive literal substring of the indexed metadata. */
	text?: string;
	/** Case-insensitive literal substring of any touched file path. */
	file?: string;
	limit?: number;
}

export interface FindResult {
	id: string;
	sessionId: string;
	project: string;
	ticket: string | null;
	sessionDate: string;
	summary: string;
}

export interface FileResult {
	id: string;
	sessionPath: string;
	filesTouched: string[];
}

export interface ContextResult {
	id: string;
	sessionId: string;
	sessionPath: string;
	filesTouched: string[];
	/** Frontmatter + `## Digest` section, or the whole note if it has none. */
	digest: string;
}

/**
 * Execution layer: indexing, metadata search, and file-path resolution live
 * here, independent of how a caller talks to it (stdio today, HTTP later —
 * see src/transport). Mirrors the three MCP tools: index / search / getFiles.
 */
export class MemoryStore {
	constructor(
		private readonly pool: Pool,
		private readonly embeddingProvider: EmbeddingProvider,
	) {}

	/** Tool 1: embed a session's structured metadata and store it (upsert by sessionId). */
	async index(input: IndexInput): Promise<IndexResult> {
		const embeddingText = buildEmbeddingText(input);
		const [embedding] = await this.embeddingProvider.embed(
			[embeddingText],
			"document",
		);
		const parent = input.tree
			? await attachToTree(input.tree, input.sessionPath, input.ticket)
			: undefined;
		const result = await this.pool.query<{ id: string; created_at: string }>(
			`INSERT INTO sessions (
         session_id, project, ticket, branch, repository,
         session_date, topics, decisions, summary, session_path,
         files_touched, embedding_text, embedding
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (session_id) DO UPDATE SET
         project = EXCLUDED.project,
         ticket = EXCLUDED.ticket,
         branch = EXCLUDED.branch,
         repository = EXCLUDED.repository,
         session_date = EXCLUDED.session_date,
         topics = EXCLUDED.topics,
         decisions = EXCLUDED.decisions,
         summary = EXCLUDED.summary,
         session_path = EXCLUDED.session_path,
         files_touched = EXCLUDED.files_touched,
         embedding_text = EXCLUDED.embedding_text,
         embedding = EXCLUDED.embedding
       RETURNING id, created_at`,
			[
				input.sessionId,
				input.project,
				input.ticket ?? null,
				input.branch ?? null,
				input.repository ?? null,
				input.sessionDate,
				input.topics ?? [],
				input.decisions ?? [],
				input.summary,
				input.sessionPath,
				input.filesTouched,
				embeddingText,
				JSON.stringify(embedding),
			],
		);
		const row = result.rows[0];
		if (!row) throw new Error("insert returned no row");
		return { id: row.id, createdAt: row.created_at, parent };
	}

	/** Tool 2: vector-similarity search, unranked beyond that — the caller decides what's relevant. */
	async search(input: SearchInput): Promise<SearchResult[]> {
		const [embedding] = await this.embeddingProvider.embed(
			[input.query],
			"query",
		);
		const params: unknown[] = [JSON.stringify(embedding)];
		const conditions: string[] = [];
		if (input.project) {
			params.push(input.project);
			conditions.push(`project = $${params.length}`);
		}
		params.push(input.maxDistance ?? DEFAULT_MAX_DISTANCE);
		conditions.push(`embedding <=> $1 <= $${params.length}`);
		params.push(input.limit ?? 10);

		const result = await this.queryWithIterativeScan<{
			id: string;
			session_id: string;
			project: string;
			ticket: string | null;
			branch: string | null;
			repository: string | null;
			session_date: string;
			topics: string[];
			decisions: string[];
			summary: string;
			created_at: string;
			distance: number;
		}>(
			`SELECT id, session_id, project, ticket, branch, repository, session_date,
              topics, decisions, summary, created_at, embedding <=> $1 AS distance
       FROM sessions
       WHERE ${conditions.join(" AND ")}
       ORDER BY embedding <=> $1
       LIMIT $${params.length}`,
			params,
		);
		return result.rows.map((row) => {
			const summary = input.verbose
				? row.summary
				: row.summary.length > SUMMARY_SNIPPET_LENGTH
					? `${row.summary.slice(0, SUMMARY_SNIPPET_LENGTH)}…`
					: row.summary;
			// repository/branch usually duplicate project/ticket in this corpus — only send them
			// when they actually diverge, instead of repeating the same string across two fields
			// on every row.
			const repository =
				row.repository && row.repository !== row.project
					? row.repository
					: null;
			const branch =
				row.branch && row.branch !== row.ticket ? row.branch : null;
			return {
				id: row.id,
				sessionId: row.session_id,
				project: row.project,
				ticket: row.ticket,
				branch,
				repository,
				sessionDate: row.session_date,
				topics: row.topics,
				...(input.verbose ? { decisions: row.decisions } : {}),
				summary,
				// indexing timestamp, not useful for judging relevance — verbose-only
				...(input.verbose ? { createdAt: row.created_at } : {}),
				distance: row.distance,
			};
		});
	}

	/**
	 * HNSW filters after picking candidates, so a narrow `project` filter can
	 * come back empty on a large table. Iterative scan (pgvector >= 0.8) keeps
	 * going until the LIMIT is met or the index's scan cap is reached.
	 */
	private async queryWithIterativeScan<T extends QueryResultRow>(
		sql: string,
		params: unknown[],
	) {
		const client = await this.pool.connect();
		try {
			await client.query("BEGIN");
			await client.query("SET LOCAL hnsw.iterative_scan = strict_order");
			const result = await client.query<T>(sql, params);
			await client.query("COMMIT");
			return result;
		} catch (error) {
			await client.query("ROLLBACK");
			throw error;
		} finally {
			client.release();
		}
	}

	/** Exact lookup over indexed metadata. No embedding, so the model never starts. */
	async find(input: FindInput): Promise<FindResult[]> {
		const params: unknown[] = [];
		const conditions: string[] = [];
		const add = (value: string, condition: (p: string) => string) => {
			params.push(value);
			conditions.push(condition(`$${params.length}`));
		};
		// strpos rather than ILIKE, so "_" and "%" in identifiers stay literal.
		const contains = (column: string, p: string) =>
			`strpos(lower(${column}), lower(${p})) > 0`;

		if (input.ticket) add(input.ticket, (p) => `lower(ticket) = lower(${p})`);
		if (input.project) add(input.project, (p) => `project = ${p}`);
		if (input.branch) add(input.branch, (p) => `lower(branch) = lower(${p})`);
		if (input.text) add(input.text, (p) => contains("embedding_text", p));
		if (input.file)
			add(input.file, (p) =>
				`EXISTS (SELECT 1 FROM unnest(files_touched) AS f WHERE ${contains("f", p)})`,
			);
		if (conditions.length === 0) {
			throw new Error("pass at least one of ticket, project, branch, text, file");
		}
		params.push(input.limit ?? 10);

		const result = await this.pool.query<{
			id: string;
			session_id: string;
			project: string;
			ticket: string | null;
			session_date: string;
			summary: string;
		}>(
			`SELECT id, session_id, project, ticket, session_date, summary
       FROM sessions
       WHERE ${conditions.join(" AND ")}
       ORDER BY session_date DESC, created_at DESC
       LIMIT $${params.length}`,
			params,
		);
		return result.rows.map((row) => ({
			id: row.id,
			sessionId: row.session_id,
			project: row.project,
			ticket: row.ticket,
			sessionDate: row.session_date,
			summary:
				row.summary.length > SUMMARY_SNIPPET_LENGTH
					? `${row.summary.slice(0, SUMMARY_SNIPPET_LENGTH)}…`
					: row.summary,
		}));
	}

	/** Tool 3: resolve chosen ids (already reranked by the caller) to their file locations for context loading. */
	async getFiles(ids: string[]): Promise<FileResult[]> {
		const result = await this.pool.query<{
			id: string;
			session_path: string;
			files_touched: string[];
		}>(
			`SELECT id, session_path, files_touched FROM sessions WHERE id = ANY($1::uuid[])`,
			[ids],
		);
		return result.rows.map((row) => ({
			id: row.id,
			sessionPath: row.session_path,
			filesTouched: row.files_touched,
		}));
	}

	/**
	 * Tool 4: resolve chosen ids straight to their frontmatter+Digest text, in one round trip.
	 * This is the common case for context-recovery callers — search, pick 2-3 ids, get the
	 * Digest — so it collapses getFiles + a separate Read/Bash extraction step into one call.
	 * sessionPath is still returned for the rare case a caller needs the full note.
	 */
	async getContext(ids: string[]): Promise<ContextResult[]> {
		const result = await this.pool.query<{
			id: string;
			session_id: string;
			session_path: string;
			files_touched: string[];
		}>(
			`SELECT id, session_id, session_path, files_touched FROM sessions WHERE id = ANY($1::uuid[])`,
			[ids],
		);
		return Promise.all(
			result.rows.map(async (row) => {
				let digest: string;
				try {
					const content = await readFile(row.session_path, "utf8");
					digest = extractFrontmatterAndDigest(content);
				} catch (error) {
					digest = `(failed to read ${row.session_path}: ${
						error instanceof Error ? error.message : String(error)
					})`;
				}
				return {
					id: row.id,
					sessionId: row.session_id,
					sessionPath: row.session_path,
					filesTouched: row.files_touched,
					digest,
				};
			}),
		);
	}
}
