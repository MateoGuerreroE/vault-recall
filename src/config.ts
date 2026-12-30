import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);

export const config = {
	databaseUrl:
		process.env.DATABASE_URL ??
		"postgres://memory:memory@localhost:5433/memory",
	// Dimension of the embedding vector column. Must match the embedding model below.
	embeddingDim: Number(process.env.EMBEDDING_DIM ?? 384),
	embeddingModel: process.env.EMBEDDING_MODEL ?? "Xenova/bge-small-en-v1.5",
	// "q8" (default) trades a small amount of accuracy for ~4x smaller weights
	// and faster CPU inference. Set to "fp32" for full precision.
	embeddingDtype: process.env.EMBEDDING_DTYPE ?? "q8",
	// Where the embedding model's weights get cached locally. `pnpm model:download`
	// populates this ahead of time; otherwise it's fetched lazily on first use.
	// Resolved from the repo root, not the caller's cwd — see REPO_ROOT above.
	modelCacheDir: process.env.MODEL_CACHE_DIR ?? path.join(REPO_ROOT, ".models"),
};
