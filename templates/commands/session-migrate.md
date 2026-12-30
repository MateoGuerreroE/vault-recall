---
name: session-migrate
description: Bring existing session notes up to the current template (version 2) and index them in memory-mcp. Run manually; safe to re-run.
---

# Session Migrate

Upgrade and index notes that are unindexed or written with an older template.

## 1. Set up

- Ask for the vault folder if it wasn't given as an argument.
- Confirm `mcp__memory-mcp__index_session` is available. If not, stop.
- This rewrites notes. The vault must be a git repository with a clean status, or the user must confirm they have a copy. Otherwise stop.

## 2. List what is pending (costs no note reading)

```bash
pnpm --silent --dir "__REPO_DIR__" vault:status "<vault>" --limit <N>
```

Use N = 5 for the first run unless the user gave another number. Show the pending count and token estimate, and ask before going on. Reading these notes sends their content to the model under the current account.

## 3. For each listed note

Read it, then edit it (targeted edits, keep everything else):

1. **Version** — add `template: 2` to the frontmatter. Without frontmatter, add a `**Template:** 2` line under the title.
2. **Digest** — if there is no `## Digest`, add one above the first `##` section: 5-10 lines with current state, key decision and why, open problem, next step. Take it only from the note; don't invent.
3. **Links** — remove `related:`, `Continues:`, `Related:`, `## Related sessions` and `## See Also`. If the note says it directly continues or depends on another session, keep that as `**Follows:** [[slug]] — reason` (at most two).
4. **Text links** — Never write `[[...]]` links to other session notes anywhere in the note except `**Follows:**` lines; mention another session as inline code (`2026-01-31-some-session`) instead. Use `Follows` only when this note cannot be understood or continued without that one; a shared ticket, repo or topic is not enough, since the tree already groups those.

Then, after the edits, call `mcp__memory-mcp__index_session`:

- `sessionId`: the filename without `.md`
- `sessionPath`: the absolute path of the note
- `sessionDate`, `project`, `repository`, `branch`, `ticket`, `topics`: from the frontmatter or metadata lines
- `decisions`: short strings, one per decision
- `summary`: 1-3 sentences on what the session was about
- `filesTouched`: paths the note lists, or `[]`
- `tree`: `{ vaultDir: "<vault>", repo, subProject }` — `repo` is the repository name, `subProject` only for monorepos. Omit `tree` if the repo is unclear, and report the note. The server writes the `Parent` line and tree pages; don't edit those yourself.

If a note is a stub or not a session note, leave it unchanged and report it.

## 4. Report

Notes migrated, notes skipped with the reason, and how many are still pending (run step 2's command again). Ask before starting another batch.
