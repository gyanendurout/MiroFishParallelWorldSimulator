// PreToolUse hook (Write): block TS/TSX files over 800 lines under lib|app|components|features.
// Fails open: malformed input or an unknown path never blocks a write.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { emit, parseHookInput, readStdin, toRepoRelative } from "./hook-io.mjs";

export const MAX_LINES = 800;
const GUARDED_DIRS = ["lib", "app", "components", "features"];

/** Line count the way an editor shows it: a trailing newline does not add a line. */
export function countLines(content) {
  if (typeof content !== "string" || content.length === 0) return 0;
  const lines = content.split(/\r\n|\r|\n/);
  return lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
}

/** True when the repo-relative path is a guarded TypeScript source file. */
export function isGuarded(relPath) {
  if (!relPath || !/\.(ts|tsx)$/i.test(relPath)) return false;
  return GUARDED_DIRS.includes(relPath.split("/")[0]);
}

/** Decide on a hook input object; returns a deny reason or null. */
export function evaluate(input, root) {
  if (input?.tool_name && input.tool_name !== "Write") return null;
  const toolInput = input?.tool_input ?? {};
  const rel = toRepoRelative(toolInput.file_path, root);
  if (!isGuarded(rel)) return null;
  const lines = countLines(toolInput.content);
  if (lines <= MAX_LINES) return null;
  return `${rel} would have ${lines} lines (limit ${MAX_LINES}, CONVENTIONS.md). Split it into smaller modules by responsibility.`;
}

async function main() {
  const input = parseHookInput(await readStdin());
  const root =
    process.env.CLAUDE_PROJECT_DIR ||
    (typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd());
  const reason = evaluate(input, root);
  if (reason) {
    emit({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .catch(() => {})
    .finally(() => process.exit(0));
}
