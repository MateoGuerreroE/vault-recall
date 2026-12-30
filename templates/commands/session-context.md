---
name: session-context
description: Retrieve context from prior session summaries in the vault to answer the user's question. Companion to `/session-summary`. Looks sessions up by identifier or meaning, then reads only the relevant ones.
---

# Session Context

Use prior session summaries stored in `__VAULT_DIR__/` to answer whatever the user asked with `/session-context <query>`. The vault is written by `/session-summary`; every note is a structured record of a past working session, and links up to one parent page in a repo → sub-project → ticket tree. Parent pages do not list their children.

## Input

Everything the user typed after `/session-context` is the query — a question, a topic, or a keyword. It can be freeform:

- `/session-context what did we decide about the WorkOS invite flow?`
- `/session-context VenueTree sorting`
- `/session-context show me what's still open on SEP-99`

If the query is empty, list the 10 most recent notes (by filename date prefix, descending) and ask the user what they want to look into.

## Steps

### 1. Pick out identifiers

Note any ticket id, project, branch, file path or exact string in the query. These go to `find_sessions` in step 2.

### 2. Search

Try memory-mcp first. Grep needs the user's permission.

**2a. Semantic search via memory-mcp (preferred)**

If the query names a ticket id, branch, file path or exact string and `mcp__memory-mcp__find_sessions` is available, call it first. Otherwise, or if it finds nothing, use `mcp__memory-mcp__search_sessions`:

1. Call it with the user's query (pass the raw query, not just keywords — it's a natural-language semantic search). Set `limit` generously (e.g. 20) since results are unranked beyond vector similarity. If the query names a repo/project unambiguously, pass it as `project` to cut cross-project noise.
2. The results are bare metadata only (project, ticket, branch, topics, decisions, summary) — no file content. Read the metadata and decide *yourself* which sessions are actually relevant to the query; do not assume the top vector match is the right one.
3. For only the sessions you judge relevant, call `mcp__memory-mcp__get_context` with their ids (at most 5). It returns each note's Digest, or the whole note if it has none.
4. If the Digest answers the question, stop there. Otherwise `Read` that note's `sessionPath`.

If the memory-mcp tools are unavailable, error, or return nothing usable, do not report "no results" and do not grep yet. Tell the user which of these happened and ask permission to search the vault with grep, noting that it costs more tokens. Run 2b only if they agree.

**2b. Grep-based fallback (only with the user's permission)**

List filenames only and keep at most 20 per command (append `| head -20`).

Vault directory: `__VAULT_DIR__/`

Search in this order and gather candidate filenames:

1. **Filename match** — filename slugs encode the topic. Match the query keywords against filenames.
   ```bash
   ls __VAULT_DIR__/ | grep -i -E '<keyword1>|<keyword2>'
   ```

2. **Tag match** — every note has a `**Tags:** ...` line in the metadata block.
   ```bash
   grep -l -i -E '\*\*Tags:\*\*.*(<keyword1>|<keyword2>)' __VAULT_DIR__/*.md
   ```

3. **Content grep** — full-text as a fallback when filename/tag search comes up empty or thin.
   ```bash
   grep -l -i -E '<keyword1>|<keyword2>' __VAULT_DIR__/*.md
   ```

Deduplicate and rank: filename matches beat tag matches beat content-only matches. Newer notes (date prefix in filename) beat older ones when tied.

### 3. Read the top matches

Read the full content of the top candidates — usually 1–3 notes is enough, up to 5 if the query is broad. Reading is what gives you the answer; do not answer from filenames alone.

Follow a `**Follows:**` link only if its stated reason matters to the question. For sibling sessions, call `find_sessions` with the ticket or project.

Do not read the whole vault. Stop as soon as you have enough to answer.

### 4. Answer the query

Reply directly to the user's question using what the notes say. Guidelines:

- **Ground every claim in a specific note.** Cite the note by its slug in `[[...]]` form so the user can jump to it (their editor renders wiki-links).
- **Quote or paraphrase precisely.** Prefer paraphrase + one anchoring quote for anything specific (a decision, an open item, a file path, a command).
- **Do not invent.** If the notes do not answer the question, say so plainly and list what the closest notes *do* cover, so the user can redirect.
- **Match the query's shape.** A "what did we decide" question wants decisions; a "what's still open" question wants open items; a "how did we fix X" question wants the Root cause / Fix sections.
- **Stay terse.** The user is asking to be reminded, not lectured. A few sentences plus citations usually suffices.

### 5. Footer

End the response with a compact list of the notes you consulted, one per line, 

```
Consulted:
- [[2026-07-15-sep-99-iam-handler-implementations-magic-auth-migration]]
- [[2026-07-14-sep-99-iam-trimmed-contract-orval-client-verify-email]]
```

Only include notes you actually read. If you read nothing (no matches), omit the footer and say so in the body.

## Notes

- The vault is read-only from this skill's perspective — do not modify or create notes here. Use `/session-summary` for writing.
- If the user's query implies they want more than a lookup (e.g. "and now update the code accordingly"), do the lookup first, report what you found, and then proceed with the follow-up work.
- Vault notes are snapshots in time. If the query is about *current* code state ("does this function still exist?"), verify against the live codebase after reading the note — do not rely on the summary alone.
