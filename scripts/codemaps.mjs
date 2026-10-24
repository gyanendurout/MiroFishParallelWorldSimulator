// Regenerates the mechanical part of docs/CODEMAPS/*.md (module list with key exports) from the current tree.
// The hand-written section between the MANUAL markers of each file is preserved across runs.
// Usage: node scripts/codemaps.mjs [--check]   (--check exits 1 if a codemap is missing or over its line budget)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_LINES = 200;
const MANUAL_START = "<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->";
const MANUAL_END = "<!-- MANUAL:END -->";
const SOURCE_EXT = /\.(ts|tsx)$/;
const TEST_FILE = /\.(test|spec)\.(ts|tsx)$/;

/** Areas: output file, title, source roots. */
export const AREAS = [
  { id: "engine", title: "Engine", roots: ["lib/engine"] },
  { id: "ai", title: "AI layer", roots: ["lib/ai"] },
  { id: "db", title: "Database", roots: ["lib/db"] },
  { id: "jobs", title: "Jobs", roots: ["lib/jobs"] },
  { id: "ingest", title: "Ingest", roots: ["lib/ingest"] },
  { id: "api", title: "API routes", roots: ["app/api"], routes: true },
  { id: "ui", title: "UI", roots: ["app", "components", "features"], skip: ["app/api"] },
  { id: "templates", title: "Templates", roots: ["lib/templates"] },
];

/** Names exported by a TypeScript source text (declarations and `export { a, b }` lists). */
export function extractExports(source) {
  const names = [];
  const declaration =
    /^export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  for (const match of source.matchAll(declaration)) names.push(match[1]);
  for (const match of source.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm)) {
    for (const part of match[1].split(",")) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.push(name);
    }
  }
  return [...new Set(names)];
}

/** HTTP methods exported by a route handler file. */
export function extractMethods(source) {
  const found = [];
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    const pattern = new RegExp(`^export\\s+(?:async\\s+function|const)\\s+${method}\\b`, "m");
    if (pattern.test(source)) found.push(method);
  }
  return found;
}

function walk(root, dir, skip, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir).sort()) {
    const full = path.join(dir, entry);
    const rel = path.relative(root, full).split(path.sep).join("/");
    if (skip.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`))) continue;
    if (statSync(full).isDirectory()) walk(root, full, skip, out);
    else if (SOURCE_EXT.test(entry) && !TEST_FILE.test(entry) && !entry.endsWith(".d.ts"))
      out.push(full);
  }
  return out;
}

function summarise(area, root, exportsPerFile) {
  const files = area.roots.flatMap((r) => walk(root, path.join(root, r), area.skip ?? [], []));
  const rel = files.map((f) => path.relative(root, f).split(path.sep).join("/"));
  const lines = [];
  for (const file of rel) {
    const source = readFileSync(path.join(root, file), "utf8");
    if (area.routes) {
      const methods = extractMethods(source);
      if (file.endsWith("route.ts")) {
        const url = `/${file
          .replace(/^app\//, "")
          .replace(/\/route\.ts$/, "")
          .replace(/\[(\w+)\]/g, ":$1")}`;
        lines.push(`- \`${url}\` ${methods.join(" ")} (\`${file}\`)`);
      }
      continue;
    }
    const names = extractExports(source);
    const shown = names.slice(0, exportsPerFile).join(", ");
    const more = names.length > exportsPerFile ? `, +${names.length - exportsPerFile}` : "";
    lines.push(`- \`${file}\`${names.length ? ` - ${shown}${more}` : ""}`);
  }
  return { lines, fileCount: rel.length };
}

function readManual(file) {
  if (!existsSync(file)) return "_Not written yet._";
  const text = readFileSync(file, "utf8");
  const start = text.indexOf(MANUAL_START);
  const end = text.indexOf(MANUAL_END);
  if (start < 0 || end < 0) return "_Not written yet._";
  return text.slice(start + MANUAL_START.length, end).trim();
}

/** Build one codemap text, shrinking exports per file until it fits the line budget. */
export function buildCodemap(area, root, meta, manual) {
  for (let perFile = 5; perFile >= 0; perFile -= 1) {
    const { lines, fileCount } = summarise(area, root, perFile);
    const text = [
      `# Codemap: ${area.title}`,
      "",
      `> Generated ${meta.date} from ${meta.sha} by \`node scripts/codemaps.mjs\`. Do not edit outside the MANUAL block.`,
      `> Roots: ${area.roots.map((r) => `\`${r}\``).join(", ")} - ${fileCount} source files (tests omitted).`,
      "",
      "## Data flow, entry points, gotchas",
      MANUAL_START,
      manual,
      MANUAL_END,
      "",
      area.routes ? "## Routes" : "## Modules and key exports",
      ...lines,
      "",
    ].join("\n");
    if (text.split("\n").length <= MAX_LINES) return text;
  }
  return buildGrouped(area, root, meta, manual);
}

/** Fallback for large areas: one line per directory listing file base names. */
function buildGrouped(area, root, meta, manual) {
  const { lines, fileCount } = summarise(area, root, 0);
  const groups = new Map();
  for (const line of lines) {
    const file = /^- `([^`]+)`/.exec(line)?.[1] ?? "";
    const dir = path.posix.dirname(file);
    const names = groups.get(dir) ?? [];
    names.push(path.posix.basename(file).replace(SOURCE_EXT, ""));
    groups.set(dir, names);
  }
  const body = [...groups].map(
    ([dir, names]) => `- \`${dir}/\` (${names.length}) - ${names.join(", ")}`,
  );
  return [
    `# Codemap: ${area.title}`,
    "",
    `> Generated ${meta.date} from ${meta.sha} by \`node scripts/codemaps.mjs\`. Do not edit outside the MANUAL block.`,
    `> Roots: ${area.roots.map((r) => `\`${r}\``).join(", ")} - ${fileCount} source files (tests omitted); grouped by directory.`,
    "",
    "## Data flow, entry points, gotchas",
    MANUAL_START,
    manual,
    MANUAL_END,
    "",
    "## Modules by directory",
    ...body,
    "",
  ].join("\n");
}

function gitMeta(root) {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    return { sha, date: new Date().toISOString().slice(0, 10) };
  } catch {
    return { sha: "unknown", date: new Date().toISOString().slice(0, 10) };
  }
}

function main() {
  const root = process.cwd();
  const outDir = path.join(root, "docs", "CODEMAPS");
  const check = process.argv.includes("--check");
  const meta = gitMeta(root);
  mkdirSync(outDir, { recursive: true });
  let failed = false;
  for (const area of AREAS) {
    const file = path.join(outDir, `${area.id}.md`);
    if (check) {
      const lineCount = existsSync(file) ? readFileSync(file, "utf8").split("\n").length : Infinity;
      if (lineCount > MAX_LINES) {
        process.stderr.write(`codemap ${area.id}: missing or over ${MAX_LINES} lines\n`);
        failed = true;
      }
      continue;
    }
    writeFileSync(file, buildCodemap(area, root, meta, readManual(file)));
    process.stdout.write(`wrote docs/CODEMAPS/${area.id}.md\n`);
  }
  if (failed) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
