// Stop hook: run `pnpm typecheck` when TypeScript files changed, with a Node-implemented timeout (Windows-safe).
// Never blocks the stop: reports the result as a systemMessage and always exits 0.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { emit, parseHookInput, readStdin } from "./hook-io.mjs";

export const TYPECHECK_TIMEOUT_MS = 150_000;
const MAX_REPORT_CHARS = 1_500;
const MAX_BUFFER_CHARS = 20_000;

/** True when `git status --porcelain` output lists a changed .ts/.tsx file. */
export function hasTsChanges(porcelain) {
  return porcelain.split(/\r?\n/).some((line) => /\.(ts|tsx)"?$/i.test(line.trim()));
}

/** Kill a process tree: taskkill on Windows (shell children survive a plain kill), SIGKILL elsewhere. */
function killTree(child) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

/** Run a fixed command line with a hard timeout; resolves { code, output, timedOut }. */
export function runWithTimeout(commandLine, cwd, timeoutMs) {
  return new Promise((resolve) => {
    let output = "";
    let timedOut = false;
    const child = spawn(commandLine, {
      cwd,
      shell: true,
      windowsHide: true,
      detached: process.platform !== "win32",
    });
    const collect = (chunk) => {
      output = (output + chunk.toString("utf8")).slice(-MAX_BUFFER_CHARS);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 1, output: String(error.message), timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output, timedOut });
    });
  });
}

async function main() {
  const input = parseHookInput(await readStdin());
  const root =
    process.env.CLAUDE_PROJECT_DIR ||
    (typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd());
  const status = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
  if (status.status !== 0 || !hasTsChanges(status.stdout ?? "")) return;
  const result = await runWithTimeout("pnpm typecheck", root, TYPECHECK_TIMEOUT_MS);
  if (result.timedOut) {
    emit({
      systemMessage: `pnpm typecheck timed out after ${TYPECHECK_TIMEOUT_MS / 1000}s (skipped)`,
    });
  } else if (result.code !== 0) {
    emit({
      systemMessage: `pnpm typecheck FAILED:\n${result.output.trim().slice(-MAX_REPORT_CHARS)}`,
    });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .catch(() => {})
    .finally(() => process.exit(0));
}
