---
name: verify
description: Use when about to commit, merge or report done in Parallel World Simulator - runs all gates (lint, typecheck, tests with the 80 percent lib coverage gate, build, design-token check, e2e) and interprets failures including flaky tests.
---

# verify - all gates, in order, stop at first real failure

Run from the repo root (or your worktree). Install first if `node_modules` is missing: `pnpm install --frozen-lockfile`.

```bash
pnpm lint
pnpm typecheck                # next typegen && tsc --noEmit
pnpm test:coverage            # vitest, 80% gate on lib/**
pnpm check:tokens             # design tokens (UI work)
pnpm build                    # at group end and before merge
pnpm test:e2e                 # UI or API work; chromium, port 3100, mock mode
```

`pnpm check` = lint + typecheck + test:coverage + build. Before commit the minimum is `pnpm lint && pnpm typecheck && pnpm test:coverage`.

Harness changes also run: `pnpm exec vitest run scripts/` (hook tests, harness validation) and `node scripts/codemaps.mjs --check`.

## Reading results

- Report counts (files, tests passed), coverage per metric, and the first failing assertion. Do not say "green" without having run the command in this session.
- Coverage below 80 on any metric: dispatch `pws-test-engineer` with the coverage table; do not lower the threshold.
- e2e artefacts: `playwright-report/`, `test-results/` (screenshots, traces). Local e2e reuses a running server on 3100 (mock mode only); stop a stale one if results look wrong.

## Flaky tests

1. Re-run only the failing file 3 times: `pnpm exec vitest run <file>`. Fails sometimes = flaky; always = real.
2. Common causes: shared PGlite directories or ports between parallel files, wall-clock or random use outside the seeded streams, missing `await`, load-sensitive timeouts (full suite takes 3 to 4 minutes under load; `lib/db/client.test.ts` is slow by design with a 300 s timeout).
3. Fix the cause (isolation, deterministic waits). Quarantine only with an owner note in the test and a ROADMAP entry. Never loosen an assertion to pass.
4. e2e flake: Playwright retries twice in CI only; locally use `pnpm exec playwright test --project=chromium <spec> --repeat-each=3`.

## Windows notes

Git Bash works for all commands. "Filename too long" on worktree deletion: `node -e "require('fs').rmSync('<path>',{recursive:true,force:true})"` then `git worktree prune`.
