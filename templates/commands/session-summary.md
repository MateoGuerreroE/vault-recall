---
name: session-summary
description: Summarize the current Claude Code session into a structured vault note saved to __VAULT_DIR__/. The memory-mcp server links it into the repo → sub-project → ticket tree.
---

# Session Summary

Produce a structured session note from this conversation and save it to the vault.

## Steps

### 1. Gather context from the conversation

Read the full conversation carefully and extract:

- **Main topic:** The module, feature, bug, or investigation that occupied most of the session. Be specific — not "backend work" but "VenueTree NULLS_LAST sorting fix".
- **Subtitle:** The specific aspect or session type (e.g. "Startup Debug", "Relay Cursor Pagination", "Roadmap", "Refactor").
- **Date:** Today's date in `YYYY-MM-DD` format.
- **Git branch:** Run `git branch --show-current` in the working directory the user was operating in. If not determinable, omit.
- **Repo / working directory:** Identify which project this session was about (e.g. `trillium-surveyor`, `ext/etk`, etc.).
- **Work done:** A precise list of every problem addressed, feature built, or decision made. Prefer specific ("Added `nulls?: SortNulls` to `VenueRecordSorting`") over vague ("fixed sorting").
- **Files modified:** Every file path touched, with a one-line description of what changed. Collect from tool calls and conversation.
- **Key decisions:** Non-obvious choices made during the session — what was chosen, what was rejected, and why.
- **Problems and solutions:** Bugs hit, root causes found, approaches that were tried and failed before the fix.
- **Testing done:** What verification was performed, what commands/queries were run, what the expected vs. observed output was.
- **Open items:** Anything explicitly left unresolved, deferred, or flagged as "still pending".

### 2. Classify the session

The tree is repo → sub-project (monorepos only) → ticket (if any) → session note. The server builds it in step 5; do not create or edit the repo, project or ticket pages yourself.

- **repo** — basename of `git rev-parse --show-toplevel`. Outside a git repo, ask the user what to file it under.
- **subProject** — only for monorepos: the `projects/<name>` or `packages/<name>` this session worked in. Ask if unclear.
- **ticket** — id matching `[A-Z]{2,}-\d+` from the branch, `$ARGUMENTS` or the conversation. Ask if there are several. Tickets are optional.

### 3. Generate the filename

Format: `YYYY-MM-DD-kebab-case-slug.md`

The slug should capture the topic and session type in 3–6 words:
- `2026-05-27-venue-tree-nulls-last-and-range-ordering.md`
- `2026-05-15-adapter-refactor.md`
- `2026-05-19-venue-tree-resolver-debug.md`

Use the current date. If the user passed a specific slug or title, use that as the basis.

### 4. Write the vault note

Write the note to:
```
__VAULT_DIR__/<filename>.md
```

Follow the exact format below. Every section that has content must appear. Omit sections for which there is genuinely nothing to say (e.g. no open items → no `## Open Items`).

---

## Vault Document Format

```markdown
# [Module / Feature Name] — [Specific Aspect or Session Type]

**Template:** 2  
**Date:** YYYY-MM-DD  
**Branch:** `branch-name`  
**Repo:** project-name  
**Tags:** tag-one · tag-two · tag-three

## Digest

5-10 lines, enough to resume without reading further: current state, key decision and why, open problem, next step.

---

## Touched Topics

- One-line summary of each major thing worked on — precise and specific
- Use past tense; name the exact file, function, or behavior affected
- Bullet per logical unit of work, not per file

---

## [Problem / Feature Name 1]

### The problem

Describe the exact symptom or requirement. What was observed? What was expected? What error or mismatch triggered the investigation?

### Root cause / Approach

Explain why it happened or how the solution was designed. Include:
- What was tried before the fix (if relevant)
- Why the chosen approach is correct given the constraints

### Fix

Show the actual change. Use code blocks with language tags:

```ts
// Before
old code here

// After
new code here
```

If multiple files changed for this one problem, group them here.

---

## [Problem / Feature Name 2]

(Repeat the same structure for each major chunk of work)

---

## Testing

For each verification step performed:

- What command, query, or action was taken
- What the expected output was
- What was actually observed

Include exact GraphQL queries, shell commands, or test assertions where available.

---

## Files Modified

| File | Change |
|------|--------|
| `path/to/file.ts` | What changed and why |
| `path/to/other.ts` | What changed and why |

---

## Key Decisions

**Why [choice made]?**  
Explain what alternatives existed and why this one was chosen. Focus on constraints and trade-offs, not descriptions of what the code does.

**Why [another choice]?**  
One bold heading per decision. Keep each explanation to 2–5 sentences.

---

## Open Items

- Anything explicitly deferred, flagged as pending, or left unresolved
- Include enough context to pick it back up cold

(Omit this section entirely if nothing is open)
```

---

## Format rules

- **Title format:** `# [Noun phrase] — [Noun phrase]`. Use an em dash (—), not a hyphen.
- **Metadata block:** Each field on its own line with two trailing spaces to force a line break in Markdown. Do not write a `Parent:` line; the server adds it.
- **Tags:** 3–6 lowercase kebab-case keywords. Choose terms that will help future search (semantic search and grep), not cross-linking — linking is handled by the tree, not tags.
- **Wiki links:** Do not link to other session notes, with one exception: this session directly continues or depends on one. Then add at most two lines of the form `**Follows:** [[slug]] — reason`. A shared topic is not enough. Never write `[[...]]` links to other session notes anywhere in the note except `**Follows:**` lines; mention another session as inline code (`2026-01-31-some-session`) instead. Use `Follows` only when this note cannot be understood or continued without that one; a shared ticket, repo or topic is not enough, since the tree already groups those.
- **Code blocks:** Always include the language tag (`ts`, `sql`, `graphql`, `bash`, etc.).
- **Tables:** Use `| File | Change |` for files modified. Keep Change column to one line.
- **Key Decisions:** Use bold `**Why X?**` headings, not bullet points. Only include decisions that were non-obvious or that involved trade-offs worth remembering.
- **No filler:** Do not write "This session covered…" or "In summary…" leads. Every sentence must carry specific, non-redundant information.
- **Tense:** Past tense throughout, except in Open Items (future-looking).
- **Section separators:** Use `---` between major problem sections to improve scanability.

---

## Enhancements applied beyond the baseline format

1. **`Repo:`** field — disambiguates which codebase the note is about when multiple projects are in play.
2. **`Parent:`** field — the note's link into the tree, written by the server (see Step 5).
3. **`Tags:`** field — enables keyword-based lookup without reading every note.
4. **`## Open Items`** section — captures deferred work explicitly rather than burying it in prose, so future sessions can pick up cleanly.
5. **Section `---` separators** — improves navigation in long notes without changing the visual hierarchy.

---

### 5. Index the session in memory-mcp

If the `mcp__memory-mcp__index_session` tool is available, call it after the vault note is written:

- `sessionId`: the filename slug without `.md` (e.g. `2026-05-27-venue-tree-nulls-last-and-range-ordering`)
- `project`: the repo/project name identified in Step 2
- `ticket`: the ticket id if one was resolved (e.g. `SEP-99`), otherwise omit
- `branch`: the git branch from Step 1, if determinable
- `repository`: same as `Repo:` in the metadata block
- `sessionDate`: today's date, `YYYY-MM-DD`
- `topics`: the `Tags:` list from the metadata block
- `decisions`: the bold `**Why X?**` headings from Key Decisions, as short strings
- `summary`: 2-4 sentences covering the main topic and outcome — this is what semantic search returns, so make it descriptive and specific, not generic
- `sessionPath`: the full path to the vault note just written
- `filesTouched`: every path from the Files Modified table
- `tree`: `{ vaultDir: "__VAULT_DIR__", repo, subProject }` from step 2 (omit `subProject` if not a monorepo)

If the tool is unavailable or the call fails, keep the note and tell the user it was saved but neither indexed nor linked into the tree.

### 6. Report to the user

After writing the file, output:

```
Saved: __VAULT_DIR__/<filename>.md
Parent: [[<parent returned by index_session>]]   ← only if indexed
Open items: N                                ← only if the Open Items section is non-empty
```

Nothing else. Do not summarize the summary.
