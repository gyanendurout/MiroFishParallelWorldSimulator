<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Parallel World Simulator — agent instructions

This repository's working rules for any AI coding agent live in `CLAUDE.md` at the repo root (document map, commands, non-negotiable rules, lane ownership, commit rules, Definition of Done). Read it first, then the documents it points to under `docs/`. Specifications are the source of truth; update them before changing behaviour.

For enhancements use the project harness: `/enhance <requirement>` (see `docs/HARNESS.md`). Agents live in `.claude/agents/pws-*.md`, skills in `.claude/skills/`, architecture maps in `docs/CODEMAPS/`, durable notes in `docs/MEMORY.md`.
