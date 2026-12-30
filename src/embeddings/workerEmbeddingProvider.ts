import { type ChildProcess, fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { EmbeddingKind, EmbeddingProvider } from "./embeddingProvider.js";
import type { EmbedRequest, EmbedResponse } from "./protocol.js";

const WORKER_PATH = fileURLToPath(new URL("./worker.js", import.meta.url));

// This tool is called a handful of times per work session and then left
// idle — sometimes for days, if an editor window is left open and
// forgotten. Optimize for not holding memory during that idle time, not for
// avoiding an occasional cold start.
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

interface PendingRequest {
	resolve: (vectors: number[][]) => void;
	reject: (error: Error) => void;
}

/**
 * Runs the embedding model in a separate child process, spawned lazily on
 * first use and killed after IDLE_TIMEOUT_MS of inactivity. Keeps the model
 * (and its RAM) out of the main MCP process for as long as it isn't needed.
 */
export class WorkerEmbeddingProvider implements EmbeddingProvider {
	private worker: ChildProcess | null = null;
	private idleTimer: NodeJS.Timeout | null = null;
	private readonly pending = new Map<string, PendingRequest>();

	async embed(texts: string[], kind: EmbeddingKind): Promise<number[][]> {
		const worker = this.ensureWorker();
		const id = randomUUID();

		const vectors = await new Promise<number[][]>((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			const request: EmbedRequest = { id, texts, kind };
			worker.send(request);
		});

		this.scheduleShutdown();
		return vectors;
	}

	async dispose(): Promise<void> {
		if (this.idleTimer) clearTimeout(this.idleTimer);
		this.worker?.kill();
		this.worker = null;
	}

	private ensureWorker(): ChildProcess {
		if (this.worker) return this.worker;

		// The parent's own stdout/stdin are the MCP stdio transport — a stray
		// write there from the worker would corrupt the protocol stream. Keep
		// the worker's stdio isolated and forward it to the parent's stderr.
		const worker = fork(WORKER_PATH, {
			stdio: ["ignore", "pipe", "pipe", "ipc"],
		});
		worker.stdout?.pipe(process.stderr);
		worker.stderr?.pipe(process.stderr);

		worker.on("message", (response: EmbedResponse) => {
			const pending = this.pending.get(response.id);
			if (!pending) return;
			this.pending.delete(response.id);
			if ("error" in response) pending.reject(new Error(response.error));
			else pending.resolve(response.vectors);
		});

		worker.on("exit", () => {
			this.worker = null;
			for (const pending of this.pending.values()) {
				pending.reject(new Error("Embedding worker exited unexpectedly"));
			}
			this.pending.clear();
		});

		this.worker = worker;
		return worker;
	}

	private scheduleShutdown(): void {
		if (this.idleTimer) clearTimeout(this.idleTimer);
		this.idleTimer = setTimeout(() => {
			this.worker?.kill();
			this.worker = null;
		}, IDLE_TIMEOUT_MS);
	}
}
