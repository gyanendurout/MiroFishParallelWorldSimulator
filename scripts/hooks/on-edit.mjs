// PostToolUse hook (Write|Edit): prettier then eslint on the edited file, repo-local binaries only.
// Never fails the edit: always exits 0; lint findings are reported as context for the model.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { emit, parseHookInput, readStdin, toRepoRelative } from "./hook-io.mjs";

const EXTENSIONS = [".ts", ".tsx", ".mjs", ".css", ".md"];
const SKIP_PREFIXES = [
  "docs/plans/",
  "research_notes/",
  "reports/",
  ".claude/worktrees/",
  "node_modules/",
  ".next/",
];
const TOOL_TIMEOUT_MS = 60_000;
const MAX_REPORT_CHARS = 2_000;
const LINTABLE = [".ts", ".tsx", ".mjs"];
const PRETTIER_BIN = "node_modules/prettier/bin/prettier.cjs";
const ESLINT_BIN = "node_modules/eslint/bin/eslint.js";

/** True when the repo-relative path should be formatted and linted. */
export function shouldProcess(relPath) {
  if (!relPath) return false;
  if (relPath.split("/").includes("..")) return false;
  if (SKIP_PREFIXES.some((prefix) => relPath.startsWith(prefix))) return false;
  const lower = relPath.toLowerCase();
  return EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function runNode(root, bin, args) {
  return spawnSync(process.execPath, [path.join(root, bin), ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: TOOL_TIMEOUT_MS,
    windowsHide: true,
  });
}

/** Format then lint one file; returns a message when something needs attention, else null. */
export function processFile(root, relPath) {
  if (!existsSync(path.join(root, relPath))) return null;
  if (!existsSync(path.join(root, PRETTIER_BIN)) || !existsSync(path.join(root, ESLINT_BIN))) {
    return "harness: prettier/eslint not installed; run pnpm install";
  }
  runNode(root, PRETTIER_BIN, ["--write", "--ignore-unknown", relPath]);
  if (!LINTABLE.some((ext) => relPath.toLowerCase().endsWith(ext))) return null;
  const lint = runNode(root, ESLINT_BIN, ["--no-warn-ignored", relPath]);
  if (lint.error) return `harness: eslint did not finish (${lint.error.message})`;
  if (lint.status === 0) return null;
  const report = `${lint.stdout ?? ""}${lint.stderr ?? ""}`.trim().slice(0, MAX_REPORT_CHARS);
  return `eslint reported problems in ${relPath}; fix them:\n${report}`;
}

async function main() {
  const input = parseHookInput(await readStdin());
  const root =
    process.env.CLAUDE_PROJECT_DIR ||
    (typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd());
  const toolInput = input.tool_input ?? {};
  const rel = toRepoRelative(toolInput.file_path ?? input.tool_response?.filePath, root);
  if (!shouldProcess(rel)) return;
  const message = processFile(root, rel);
  if (message) {
    emit({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .catch((error) => {
      emit({ systemMessage: `on-edit hook error (ignored): ${error?.message ?? error}` });
    })
    .finally(() => process.exit(0));
}
