# memory-mcp

memory-mcp turns an Obsidian vault into long-term memory for Claude. Each work session is saved as a markdown note and linked into a repo → sub-project → ticket tree. Claude finds past work by exact identifiers or by meaning, then loads only a short digest of the notes that matter, so recall stays cheap as the vault grows.

Storage and indexing are local: Postgres/pgvector in Docker and a small embedding model that is unloaded after 10 idle minutes. The server makes no external API calls. Notes that Claude reads or summarizes are still sent to the model you use, like anything else in a session. A plain markdown folder works too; Obsidian adds the graph view.

## How it works

| Tool | Purpose |
|---|---|
| `index_session` | Embed a session's metadata (summary, topics, decisions, ticket) and upsert it, keyed by `sessionId`. The note body is not stored, only its path. With `tree`, it also links the note into the vault. |
| `find_sessions` | Exact lookup by ticket, project, branch, file path or literal text in the indexed metadata. No embedding. |
| `search_sessions` | Search by meaning. Returns short metadata with a distance score; hits beyond the cutoff (0.42 by default) are left out. |
| `get_context` | Return the frontmatter and `## Digest` of chosen notes, or the whole note if it has no Digest. |
| `get_session_files` | Return the `sessionPath` and `filesTouched` of chosen sessions. |

The intended flow: `find_sessions` or `search_sessions` → the agent picks what matters → `get_context` for those → read a full note only if the digest isn't enough.

### Architecture

- `src/server.ts` — registers the MCP tools against a `MemoryStore`, transport-agnostic.
- `src/core/memoryStore.ts` — SQL and embedding calls.
- `src/core/vaultTree.ts` — creates the tree pages and writes parent links.
- `src/core/digestExtractor.ts` — cuts a note down to its digest.
- `src/transport/stdio.ts` — stdio transport (the only one today).
- `src/embeddings/` — runs the model (`Xenova/bge-small-en-v1.5` by default) in a child process, started on first use.
- `src/db/` — Postgres client and `schema.sql`.
- `src/scripts/` — model download, registration and vault upkeep.

## Setup

Prerequisites: Node >= 20, pnpm, Docker.

```bash
pnpm run setup   # "run" matters: `pnpm setup` is a built-in pnpm command
```

Or step by step:

```bash
pnpm install
pnpm db:up              # start Postgres
pnpm model:download     # required: the server never downloads the model itself
pnpm build              # compile into dist/
pnpm mcp:register       # register with the Claude CLI (--global or --local)
pnpm commands:register  # install the slash commands
```

## Commands

`templates/commands/` ships three Claude Code slash commands:

| Command | Does |
|---|---|
| `/session-summary` | Writes a note about the current session, with a digest, and indexes it. |
| `/session-context <query>` | Answers from past sessions. Asks before falling back to grep. |
| `/session-migrate <vault>` | Upgrades unindexed or older notes to the current template and indexes them in small batches. Rewrites notes, so commit or copy the vault first. |

`pnpm commands:register` asks for the vault folder (default `~/Documents/obsidian/Claude`), fills it into the templates and writes them to `$CLAUDE_CONFIG_DIR/commands/`, or `~/.claude/commands/`. It asks before overwriting.

## Vault tree and upkeep

Pass `tree` to `index_session` and the server links the note to a ticket, sub-project or repo page, creating pages as needed. Tickets and sub-projects are optional. Links only point upward, so parent pages stay small. Notes link to each other only through a `**Follows:**` line, when one directly continues another.

- `pnpm vault:status <vaultDir>` lists notes that are unindexed or on an older template, without using model tokens.
- `pnpm vault:sync <vaultDir>` lists entries for moved or deleted notes; add `--apply` to fix them. Edited notes need indexing again.

## Configuration

Set these as environment variables on the MCP registration (the server does not read a `.env` file):

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | `postgres://memory:memory@localhost:5433/memory` | `5433` matches `docker-compose.yml`. |
| `EMBEDDING_DIM` | `384` | Must match the model and the `VECTOR(384)` column in `schema.sql`. |
| `EMBEDDING_MODEL` | `Xenova/bge-small-en-v1.5` | Any `@huggingface/transformers` feature-extraction model. |
| `EMBEDDING_DTYPE` | `q8` | `q8` is smaller and faster; `fp32` is full precision. |
| `MODEL_CACHE_DIR` | `.models/` | Where `pnpm model:download` puts the model. |

The schema is applied on server startup.

### Separate databases

To keep two setups apart (say work and personal), create a second database and point one registration at it:

```bash
docker compose exec postgres createdb -U memory memory_work
claude mcp add memory-mcp --scope user \
  -e DATABASE_URL=postgres://memory:memory@localhost:5433/memory_work \
  -- node /absolute/path/to/dist/index.js
```

Set the same `DATABASE_URL` when running `vault:status` or `vault:sync` for that setup.

## Development

```bash
pnpm build       # compile; run this to try changes
pnpm typecheck   # tsc --noEmit
pnpm db:logs     # docker compose logs -f postgres
pnpm db:down     # docker compose down
```

The server speaks MCP over stdio, so try changes through an MCP client registered to `dist/index.js`.
