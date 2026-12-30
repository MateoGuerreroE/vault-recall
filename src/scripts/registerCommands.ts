import { createInterface } from "node:readline/promises";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const TEMPLATES_DIR = path.join(REPO_ROOT, "templates", "commands");
const COMMAND_FILES = ["session-summary.md", "session-context.md", "session-migrate.md"];
const VAULT_PLACEHOLDER = "__VAULT_DIR__";
const DEFAULT_VAULT_DIR = path.join(
  os.homedir(),
  "Documents",
  "obsidian",
  "Claude",
);

function commandsDir(): string {
  const configDir = process.env.CLAUDE_CONFIG_DIR;
  return configDir
    ? path.join(configDir, "commands")
    : path.join(os.homedir(), ".claude", "commands");
}

async function promptYesNo(question: string, defaultNo = true): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const suffix = defaultNo ? "[y/N]" : "[Y/n]";
  const answer = await rl.question(`${question} ${suffix} `);
  rl.close();
  const trimmed = answer.trim();
  if (!trimmed) return !defaultNo;
  return /^y(es)?$/i.test(trimmed);
}

async function promptValue(question: string, defaultValue: string): Promise<string> {
  if (!process.stdin.isTTY) return defaultValue;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [${defaultValue}] `);
  rl.close();
  const trimmed = answer.trim();
  return trimmed || defaultValue;
}

async function main() {
  const wantsCommands = await promptYesNo(
    "Register commands? (/session-summary, /session-context and /session-migrate)",
  );
  if (!wantsCommands) {
    console.log("Skipping command registration.");
    return;
  }

  const vaultDir = await promptValue(
    "Where should session notes be stored?",
    DEFAULT_VAULT_DIR,
  );

  const targetDir = commandsDir();
  await mkdir(targetDir, { recursive: true });

  for (const file of COMMAND_FILES) {
    const templatePath = path.join(TEMPLATES_DIR, file);
    const destPath = path.join(targetDir, file);

    if (existsSync(destPath)) {
      const overwrite = await promptYesNo(`"${file}" already exists at ${destPath}. Overwrite?`);
      if (!overwrite) {
        console.log(`Skipping ${file}.`);
        continue;
      }
    }

    const template = await readFile(templatePath, "utf-8");
    const rendered = template
      .split(VAULT_PLACEHOLDER)
      .join(vaultDir)
      .split("__REPO_DIR__")
      .join(REPO_ROOT);
    await writeFile(destPath, rendered, "utf-8");
    console.log(`Wrote ${destPath}`);
  }
}

main();
