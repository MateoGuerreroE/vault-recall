import { createInterface } from "node:readline/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_NAME = "memory-mcp";
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SERVER_ENTRY = path.join(REPO_ROOT, "dist", "index.js");

const args = process.argv.slice(2);
const explicitGlobal = args.includes("--global");
const explicitLocal = args.includes("--local");

function run(command: string, cmdArgs: string[]) {
  return spawnSync(command, cmdArgs, { stdio: "pipe", encoding: "utf-8" });
}

function alreadyRegistered(): boolean {
  return run("claude", ["mcp", "get", SERVER_NAME]).status === 0;
}

async function promptYesNo(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

async function main() {
  if (alreadyRegistered()) {
    const reconfigure = explicitGlobal || explicitLocal
      ? true
      : await promptYesNo(`"${SERVER_NAME}" is already registered. Reconfigure it?`);
    if (!reconfigure) {
      console.log("Keeping existing registration.");
      return;
    }
    run("claude", ["mcp", "remove", SERVER_NAME]);
  }

  const scope = explicitGlobal
    ? "user"
    : explicitLocal
      ? "local"
      : (await promptYesNo(
          "Register the MCP server globally? (y = all projects, n = just this project)",
        ))
        ? "user"
        : "local";

  console.log(`Registering "${SERVER_NAME}" (scope: ${scope}) -> node ${SERVER_ENTRY}`);
  const result = spawnSync(
    "claude",
    ["mcp", "add", SERVER_NAME, "--scope", scope, "--", "node", SERVER_ENTRY],
    { stdio: "inherit" },
  );

  if (result.status !== 0) {
    console.error("Failed to register MCP server.");
    process.exitCode = 1;
  }
}

main();
