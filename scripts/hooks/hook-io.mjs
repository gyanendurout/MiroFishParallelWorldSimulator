// Shared helpers for the Claude Code hook scripts. Hooks must never break an edit: every helper is total.
import path from "node:path";

/** Parse hook JSON from stdin text; malformed or non-object input yields an empty object. */
export function parseHookInput(text) {
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** Read all of stdin as text (empty when stdin is closed or a TTY). */
export async function readStdin() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

/** Normalise any (Windows or POSIX) path to a repo-relative, forward-slash path; null if outside the repo. */
export function toRepoRelative(filePath, root) {
  if (typeof filePath !== "string" || filePath.length === 0) return null;
  if (typeof root !== "string" || root.length === 0) return null;
  const isWin = /^[A-Za-z]:[\\/]/.test(root) || root.includes("\\");
  const flavour = isWin ? path.win32 : path.posix;
  const flat = (value) => value.replace(/\\/g, "/");
  const base = flat(flavour.resolve(root));
  const full = flat(flavour.resolve(base, filePath));
  const prefix = base.endsWith("/") ? base : `${base}/`;
  const startsWithRoot = isWin
    ? full.toLowerCase().startsWith(prefix.toLowerCase())
    : full.startsWith(prefix);
  return startsWithRoot ? full.slice(prefix.length) : null;
}

/** Emit a hook JSON result on stdout. */
export function emit(result) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
