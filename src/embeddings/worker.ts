import { env } from "@huggingface/transformers";
import { loadExtractor } from "./model.js";
import type { EmbedRequest, EmbedResponse } from "./protocol.js";

// Local-first guarantee: once weights are cached, never silently fall back
// to a network fetch. `scripts/downloadModel.ts` is the one place that
// intentionally allows remote access.
env.allowRemoteModels = false;

// bge models are asymmetric: queries get this instruction prefix, documents don't.
const QUERY_PREFIX =
	"Represent this sentence for searching relevant passages: ";

const extractorPromise = loadExtractor();

process.on("message", async (request: EmbedRequest) => {
	try {
		const extractor = await extractorPromise;
		const inputs =
			request.kind === "query"
				? request.texts.map((text) => `${QUERY_PREFIX}${text}`)
				: request.texts;
		const output = await extractor(inputs, {
			pooling: "mean",
			normalize: true,
		});
		const vectors = output.tolist() as number[][];
		process.send?.({ id: request.id, vectors } satisfies EmbedResponse);
	} catch (error) {
		process.send?.({
			id: request.id,
			error: error instanceof Error ? error.message : String(error),
		} satisfies EmbedResponse);
	}
});
