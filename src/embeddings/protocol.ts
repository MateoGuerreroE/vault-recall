export type EmbeddingKind = "query" | "document";

export interface EmbedRequest {
	id: string;
	texts: string[];
	kind: EmbeddingKind;
}

export type EmbedResponse =
	| { id: string; vectors: number[][] }
	| { id: string; error: string };
