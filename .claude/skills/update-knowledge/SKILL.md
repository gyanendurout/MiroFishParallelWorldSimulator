---
name: update-knowledge
description: Use when a change has merged, or on demand, in Parallel World Simulator to refresh the project's long-term knowledge - regenerate docs/CODEMAPS, run graphify --update, and refresh docs/MEMORY.md.
---

# update-knowledge

Run from the repo root on the branch being finished. Docs-only commits.

## 1. Codemaps

```bash
node scripts/codemaps.mjs            # rewrites docs/CODEMAPS/*.md (module lists, key exports, routes)
node scripts/codemaps.mjs --check    # every codemap exists and is <= 200 lines
```

The generator keeps the hand-written block between `MANUAL:START` and `MANUAL:END` in each file. After structural changes (new folder, new pipeline stage, new route family, renamed entry point) edit that block: entry points, data flow, gotchas, current-state caveats. Verify each path and name you write exists. Update the "generated from" SHA in `docs/CODEMAPS/README.md` (the generator stamps each file with date and `git rev-parse --short HEAD`).

## 2. graphify

```
/graphify --update
```

(the `graphify` skill; incremental refresh of `graphify-out/`). If `graphify-out/` does not exist, run `/graphify .` once. `graphify-out/` is never committed with a feature commit; `graphify-out/cache/` is gitignored.

## 3. docs/MEMORY.md

`docs/MEMORY.md` is the short, durable memory for future sessions (target under 150 lines). Update by editing, not appending forever:

- Decisions made (one line each with ADR or addendum link), conventions learned, gotchas that cost time (Windows paths, PGlite locks, Inngest vs inline differences), commands that matter.
- Remove entries that are no longer true. Cross-check against `docs/plans/STATUS.md`, the cross-lane addendum and `git log`.
- Never store secrets, API keys or personal data.

## 4. Commit

```bash
git -c user.name="PWS Build" -c user.email="build@parallel-world-simulator.local" commit -m "docs: refresh codemaps and memory" -- docs/CODEMAPS docs/MEMORY.md
```

Do not commit `graphify-out/`, `progress.md`, `task_plan.md`, `findings.md` or `docs/plans/`.
