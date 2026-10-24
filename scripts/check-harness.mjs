// Validates the Claude Code harness files: agent and skill frontmatter, settings.json hook schema and safety.
// Usage: node scripts/check-harness.mjs   (exit 1 with a list of problems)
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_AGENTS = [
  "pws-planner",
  "pws-engine-engineer",
  "pws-api-engineer",
  "pws-ui-engineer",
  "pws-test-engineer",
  "pws-reviewer",
  "pws-security-reviewer",
  "pws-docs-keeper",
  "pws-release-manager",
];
export const EXPECTED_SKILLS = [
  "enhance",
  "run-local",
  "verify",
  "deploy-vercel",
  "new-scenario-template",
  "update-knowledge",
];
/** CLAUDE.md model routing: Opus only for planning, engine core, security review. */
export const EXPECTED_MODELS = {
  "pws-planner": "opus",
  "pws-engine-engineer": "opus",
  "pws-security-reviewer": "opus",
  "pws-api-engineer": "sonnet",
  "pws-ui-engineer": "sonnet",
  "pws-test-engineer": "sonnet",
  "pws-reviewer": "sonnet",
  "pws-docs-keeper": "sonnet",
  "pws-release-manager": "sonnet",
};
const KNOWN_TOOLS = new Set([
  "Read",
  "Grep",
  "Glob",
  "Write",
  "Edit",
  "Bash",
  "Skill",
  "WebFetch",
  "WebSearch",
]);
const READ_ONLY_AGENTS = ["pws-reviewer", "pws-security-reviewer"];
const HOOK_EVENTS = new Set([
  "PreToolUse",
  "PostToolUse",
  "Stop",
  "SessionStart",
  "UserPromptSubmit",
]);
const FORBIDDEN_COMMAND =
  /\b(curl|wget|npx|dlx|iex|Invoke-WebRequest|timeout\s+\d)\b|\|\s*(sh|bash)\b/;
const FORBIDDEN_ALLOW =
  /git push|git reset|git clean|rm -rf|curl|wget|npx|dlx|WebFetch|Bash\(\*\)|^Bash$/;

/** Parse a `---` YAML frontmatter block of flat `key: value` lines. Returns { data, body } or null. */
export function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return { data, body: match[2] };
}

export function checkAgent(file, text) {
  const problems = [];
  const name = path.basename(file, ".md");
  const fm = parseFrontmatter(text);
  if (!fm) return [`${file}: missing frontmatter`];
  const { data, body } = fm;
  if (data.name !== name) problems.push(`${file}: name "${data.name}" must equal file name`);
  if (!data.description || data.description.length < 40)
    problems.push(`${file}: description too short`);
  if (!/\b(use|used)\b/i.test(data.description ?? ""))
    problems.push(`${file}: description must say when to use`);
  if (!["opus", "sonnet", "haiku"].includes(data.model))
    problems.push(`${file}: bad model "${data.model}"`);
  if (EXPECTED_MODELS[name] && data.model !== EXPECTED_MODELS[name]) {
    problems.push(
      `${file}: model ${data.model} violates CLAUDE.md routing (expected ${EXPECTED_MODELS[name]})`,
    );
  }
  const tools = (data.tools ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tools.length === 0) problems.push(`${file}: tools missing`);
  for (const tool of tools)
    if (!KNOWN_TOOLS.has(tool)) problems.push(`${file}: unknown tool ${tool}`);
  if (READ_ONLY_AGENTS.includes(name) && tools.some((t) => t === "Write" || t === "Edit")) {
    problems.push(`${file}: reviewer must be read-only`);
  }
  const statesCommitRule = /pathspec/i.test(body) && /git add -A/.test(body);
  if (!READ_ONLY_AGENTS.includes(name) && name !== "pws-planner" && !statesCommitRule) {
    problems.push(`${file}: body must state the pathspec-commit / no git add -A rule`);
  }
  if (!/Prompt defense baseline/i.test(body))
    problems.push(`${file}: body needs the Prompt defense baseline section`);
  if (!/Output format/i.test(body)) problems.push(`${file}: body needs an Output format section`);
  return problems;
}

export function checkSkill(file, text) {
  const problems = [];
  const name = path.basename(path.dirname(file));
  const fm = parseFrontmatter(text);
  if (!fm) return [`${file}: missing frontmatter`];
  if (fm.data.name !== name)
    problems.push(`${file}: name "${fm.data.name}" must equal folder name`);
  if (!/^[a-z0-9-]+$/.test(fm.data.name ?? "")) problems.push(`${file}: invalid name`);
  if (!fm.data.description || !/^Use when/i.test(fm.data.description)) {
    problems.push(`${file}: description must start with "Use when"`);
  }
  if (text.length > 9000)
    problems.push(`${file}: too long (${text.length} chars); keep skills concise`);
  return problems;
}

export function checkSettings(settings, root) {
  const problems = [];
  const hooks = settings.hooks ?? {};
  for (const [event, entries] of Object.entries(hooks)) {
    if (!HOOK_EVENTS.has(event)) problems.push(`settings: unknown hook event ${event}`);
    if (!Array.isArray(entries)) {
      problems.push(`settings: ${event} must be an array`);
      continue;
    }
    for (const entry of entries) {
      if (!Array.isArray(entry.hooks) || entry.hooks.length === 0)
        problems.push(`settings: ${event} entry without hooks[]`);
      for (const hook of entry.hooks ?? []) {
        if (hook.type !== "command" || typeof hook.command !== "string")
          problems.push(`settings: ${event} hook must be a command`);
        if (FORBIDDEN_COMMAND.test(hook.command ?? ""))
          problems.push(
            `settings: ${event} command uses remote execution or shell timeout: ${hook.command}`,
          );
        const script = /scripts\/hooks\/[\w-]+\.mjs/.exec(hook.command ?? "")?.[0];
        if (script && !existsSync(path.join(root, script)))
          problems.push(`settings: missing script ${script}`);
        if (!(hook.timeout > 0)) problems.push(`settings: ${event} hook needs a timeout`);
      }
    }
  }
  for (const rule of settings.permissions?.allow ?? []) {
    if (FORBIDDEN_ALLOW.test(rule)) problems.push(`settings: dangerous allow rule ${rule}`);
  }
  for (const needle of ["Bash(git push*)", "Bash(git add -A*)"]) {
    if (!(settings.permissions?.deny ?? []).includes(needle))
      problems.push(`settings: deny list missing ${needle}`);
  }
  return problems;
}

export function checkHarness(root) {
  const problems = [];
  for (const agent of EXPECTED_AGENTS) {
    const file = path.join(root, ".claude", "agents", `${agent}.md`);
    if (!existsSync(file)) problems.push(`missing agent ${agent}`);
    else problems.push(...checkAgent(file, readFileSync(file, "utf8")));
  }
  for (const skill of EXPECTED_SKILLS) {
    const file = path.join(root, ".claude", "skills", skill, "SKILL.md");
    if (!existsSync(file)) problems.push(`missing skill ${skill}`);
    else problems.push(...checkSkill(file, readFileSync(file, "utf8")));
  }
  const settingsFile = path.join(root, ".claude", "settings.json");
  if (!existsSync(settingsFile)) problems.push("missing .claude/settings.json");
  else {
    try {
      problems.push(...checkSettings(JSON.parse(readFileSync(settingsFile, "utf8")), root));
    } catch (error) {
      problems.push(`settings.json is not valid JSON: ${error.message}`);
    }
  }
  const extra = existsSync(path.join(root, ".claude", "agents"))
    ? readdirSync(path.join(root, ".claude", "agents")).filter(
        (f) => f.endsWith(".md") && !EXPECTED_AGENTS.includes(f.slice(0, -3)),
      )
    : [];
  for (const file of extra) problems.push(`unexpected agent file ${file}`);
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkHarness(process.cwd());
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exit(1);
  }
  process.stdout.write("harness ok\n");
}
