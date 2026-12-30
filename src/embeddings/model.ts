import {
	env,
	type FeatureExtractionPipeline,
	pipeline,
} from "@huggingface/transformers";
import { config } from "../config.js";
import { resolveDtype } from "./dtype.js";

env.cacheDir = config.modelCacheDir;
env.localModelPath = config.modelCacheDir;

/** Caller decides `env.allowRemoteModels` before calling this — the worker forbids network access, the download script allows it. */
export function loadExtractor(): Promise<FeatureExtractionPipeline> {
	return pipeline("feature-extraction", config.embeddingModel, {
		dtype: resolveDtype(),
	});
}
