import { env } from "@huggingface/transformers";
import { config } from "../config.js";
import { loadExtractor } from "../embeddings/model.js";

// The one place we intentionally allow network access — every other
// entrypoint (the worker) forbids it and expects the cache to already exist.
env.allowRemoteModels = true;

async function main() {
  console.log(`Downloading ${config.embeddingModel} into ${config.modelCacheDir} ...`);
  await loadExtractor();
  console.log("Done.");
}

main().catch((error) => {
  console.error("Failed to download model:", error);
  process.exitCode = 1;
});
