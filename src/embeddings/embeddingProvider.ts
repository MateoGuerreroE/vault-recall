import type { EmbeddingKind } from "./protocol.js";

export type { EmbeddingKind };

/**
 * Seam for the embedding model. Batches by design — a single item is just a
 * one-element array — so bulk indexing/re-embedding doesn't need a second
 * code path. Retrieval models are often asymmetric (queries vs. documents
 * need different handling), so callers must say which one they're embedding.
 */
export interface EmbeddingProvider {
  embed(texts: string[], kind: EmbeddingKind): Promise<number[][]>;
  dispose(): Promise<void>;
}
