import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { countLines, evaluate, isGuarded, MAX_LINES } from "./guard-size.mjs";
import { parseHookInput, toRepoRelative } from "./hook-io.mjs";
import { shouldProcess } from "./on-edit.mjs";
import { hasTsChanges, runWithTimeout } from "./stop-typecheck.mjs";

const HOOK_DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const WIN_ROOT = "C:\\Workspace\\pws";
const POSIX_ROOT = "/home/dev/pws";

function runScript(script: string, stdin: string, cwd?: string) {
  return spawnSync(process.execPath, [path.join(HOOK_DIR, script)], {
    input: stdin,
    encoding: "utf8",
    cwd: cwd ?? process.cwd(),
    timeout: 30_000,
  });
}

describe("parseHookInput", () => {
  it("returns the parsed object for valid JSON", () => {
    expect(parseHookInput('{"tool_name":"Write"}')).toEqual({ tool_name: "Write" });
  });

  it.each(["", "not json", "[1,2]", "null", '"str"', "{"])(
    "returns {} for malformed input %j",
    (text) => {
      expect(parseHookInput(text)).toEqual({});
    },
  );
});

describe("toRepoRelative", () => {
  it("normalises Windows absolute paths with backslashes", () => {
    expect(toRepoRelative("C:\\Workspace\\pws\\lib\\engine\\index.ts", WIN_ROOT)).toBe(
      "lib/engine/index.ts",
    );
  });

  it("is case-insensitive on the Windows drive and folders", () => {
    expect(toRepoRelative("c:\\workspace\\PWS\\app\\page.tsx", WIN_ROOT)).toBe("app/page.tsx");
  });

  it("accepts Windows paths written with forward slashes", () => {
    expect(toRepoRelative("C:/Workspace/pws/components/ui/button.tsx", WIN_ROOT)).toBe(
      "components/ui/button.tsx",
    );
  });

  it("resolves relative paths against the root", () => {
    expect(toRepoRelative("lib/a.ts", WIN_ROOT)).toBe("lib/a.ts");
    expect(toRepoRelative("lib/a.ts", POSIX_ROOT)).toBe("lib/a.ts");
  });

  it("handles POSIX absolute paths", () => {
    expect(toRepoRelative("/home/dev/pws/lib/a.ts", POSIX_ROOT)).toBe("lib/a.ts");
  });

  it("returns null for paths outside the repo, including sibling prefixes and traversal", () => {
    expect(toRepoRelative("C:\\Workspace\\pws-other\\a.ts", WIN_ROOT)).toBeNull();
    expect(toRepoRelative("C:\\Other\\a.ts", WIN_ROOT)).toBeNull();
    expect(toRepoRelative("../outside.ts", POSIX_ROOT)).toBeNull();
  });

  it.each([undefined, null, 42, ""])("returns null for non-path input %j", (value) => {
    expect(toRepoRelative(value as never, WIN_ROOT)).toBeNull();
  });
});

describe("shouldProcess (on-edit filter)", () => {
  it.each([
    "lib/a.ts",
    "components/x.tsx",
    "scripts/y.mjs",
    "app/globals.css",
    "docs/API.md",
    "CLAUDE.md",
  ])("processes %s", (rel) => expect(shouldProcess(rel)).toBe(true));

  it.each([
    "docs/plans/STATUS.md",
    "research_notes/a.md",
    "reports/final.md",
    ".claude/worktrees/agent-x/lib/a.ts",
    "node_modules/x/index.ts",
    "package.json",
    "image.png",
    "../escape.ts",
  ])("skips %s", (rel) => expect(shouldProcess(rel)).toBe(false));

  it("skips null", () => expect(shouldProcess(null as never)).toBe(false));
});

describe("guard-size", () => {
  const big = `${"const a = 1;\n".repeat(MAX_LINES + 1)}`;
  const ok = `${"const a = 1;\n".repeat(MAX_LINES)}`;

  it("counts lines like an editor", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("a\nb\n")).toBe(2);
    expect(countLines("a\r\nb")).toBe(2);
    expect(countLines(undefined as never)).toBe(0);
  });

  it("guards ts/tsx under lib, app, components and features only", () => {
    expect(isGuarded("lib/x.ts")).toBe(true);
    expect(isGuarded("features/a/b.tsx")).toBe(true);
    expect(isGuarded("scripts/x.ts")).toBe(false);
    expect(isGuarded("lib/x.mjs")).toBe(false);
    expect(isGuarded("tests/lib/x.ts")).toBe(false);
  });

  it("denies a Write over the limit with a Windows path", () => {
    const reason = evaluate(
      {
        tool_name: "Write",
        tool_input: { file_path: "C:\\Workspace\\pws\\lib\\engine\\big.ts", content: big },
      },
      WIN_ROOT,
    );
    expect(reason).toContain("lib/engine/big.ts");
    expect(reason).toContain(String(MAX_LINES + 1));
  });

  it("allows exactly the limit, other paths, other tools, and garbage input", () => {
    const input = (file: string, content: string, tool = "Write") => ({
      tool_name: tool,
      tool_input: { file_path: file, content },
    });
    expect(evaluate(input("lib/a.ts", ok), POSIX_ROOT)).toBeNull();
    expect(evaluate(input("scripts/a.ts", big), POSIX_ROOT)).toBeNull();
    expect(evaluate(input("lib/a.ts", big, "Edit"), POSIX_ROOT)).toBeNull();
    expect(evaluate({}, POSIX_ROOT)).toBeNull();
    expect(evaluate(null, POSIX_ROOT)).toBeNull();
  });
});

describe("stop-typecheck helpers", () => {
  it("detects changed ts/tsx files in porcelain output", () => {
    expect(hasTsChanges(" M lib/a.ts\n?? docs/x.md\n")).toBe(true);
    expect(hasTsChanges("?? components/b.tsx\r\n")).toBe(true);
    expect(hasTsChanges(" M docs/x.md\n M package.json\n")).toBe(false);
    expect(hasTsChanges("")).toBe(false);
  });

  it("kills a hung command after the timeout (Node-implemented)", async () => {
    const started = Date.now();
    const result = await runWithTimeout(
      `"${process.execPath}" -e "setTimeout(()=>{}, 60000)"`,
      process.cwd(),
      700,
    );
    expect(result.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it("reports exit code and output of a finished command", async () => {
    const result = await runWithTimeout(
      `"${process.execPath}" -e "console.log('hi');process.exit(3)"`,
      process.cwd(),
      20_000,
    );
    expect(result).toMatchObject({ code: 3, timedOut: false });
    expect(result.output).toContain("hi");
  });
});

describe("hook scripts as processes never fail or hang", () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "pws-hooks-"));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  for (const script of ["on-edit.mjs", "guard-size.mjs"]) {
    it(`${script} exits 0 silently on malformed stdin`, () => {
      const result = runScript(script, "{{{ not json", scratch);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe("");
    });

    it(`${script} exits 0 on empty stdin`, () => {
      expect(runScript(script, "", scratch).status).toBe(0);
    });
  }

  it("on-edit.mjs ignores files outside the repo root", () => {
    const payload = JSON.stringify({
      cwd: scratch,
      tool_input: { file_path: "C:\\elsewhere\\a.ts" },
    });
    const result = runScript("on-edit.mjs", payload, scratch);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
  });

  it("on-edit.mjs reports a missing toolchain instead of failing", () => {
    const file = path.join(scratch, "lib", "missing-toolchain.ts");
    const payload = JSON.stringify({ cwd: scratch, tool_input: { file_path: file } });
    expect(runScript("on-edit.mjs", payload, scratch).status).toBe(0);
  });

  it("guard-size.mjs prints a deny decision for an oversized write and still exits 0", () => {
    const content = "x\n".repeat(MAX_LINES + 5);
    const payload = JSON.stringify({
      cwd: scratch,
      tool_name: "Write",
      tool_input: { file_path: path.join(scratch, "app", "big.tsx"), content },
    });
    const result = runScript("guard-size.mjs", payload, scratch);
    expect(result.status).toBe(0);
    const out = JSON.parse(result.stdout);
    expect(out.hookSpecificOutput.permissionDecision).toBe("deny");
  });

  it("stop-typecheck.mjs exits 0 outside a git repository", () => {
    const result = runScript("stop-typecheck.mjs", "{}", scratch);
    expect(result.status).toBe(0);
  });
});
