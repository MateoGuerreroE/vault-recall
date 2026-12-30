import { MemoryStore } from "./core/memoryStore.js";
import { closeDb, ensureSchema, pool } from "./db/client.js";
import { WorkerEmbeddingProvider } from "./embeddings/workerEmbeddingProvider.js";
import { createServer } from "./server.js";
import { startStdioTransport } from "./transport/stdio.js";

async function main() {
	await ensureSchema();

	const embeddingProvider = new WorkerEmbeddingProvider();
	const memoryStore = new MemoryStore(pool, embeddingProvider);
	const server = createServer(memoryStore);

	await startStdioTransport(server);

	process.on("SIGINT", async () => {
		await embeddingProvider.dispose();
		await closeDb();
		process.exit(0);
	});
}

main().catch((error) => {
	console.error("Fatal error starting memory-mcp:", error);
	process.exitCode = 1;
});
