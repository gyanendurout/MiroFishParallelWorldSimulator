import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { AREAS, buildCodemap, extractExports, extractMethods } from "./codemaps.mjs";
import {
  checkAgent,
  checkHarness,
  checkSettings,
  checkSkill,
  EXPECTED_AGENTS,
  parseFrontmatter,
} from "./check-harness.mjs";

const ROOT = process.cwd();

describe("harness files", () => {
  it("has no problems (agents, skills, settings.json)", () => {
    expect(checkHarness(ROOT)).toEqual([]);
  });

  it("settings.json is valid JSON with PostToolUse, PreToolUse and Stop hooks", () => {
    const settings = JSON.parse(readFileSync(path.join(ROOT, ".claude", "settings.json"), "utf8"));
    expect(Object.keys(settings.hooks).sort()).toEqual(["PostToolUse", "PreToolUse", "Stop"]);
    expect(settings.hooks.PostToolUse[0].matcher).toBe("Write|Edit");
    expect(settings.hooks.PreToolUse[0].matcher).toBe("Write");
  });

  it("expects nine agents", () => {
    expect(EXPECTED_AGENTS).toHaveLength(9);
  });
});

describe("parseFrontmatter", () => {
  it("parses flat keys and the body", () => {
    const fm = parseFrontmatter("---\nname: a\ndescription: Use when x\n---\nbody");
    expect(fm?.data).toEqual({ name: "a", description: "Use when x" });
    expect(fm?.body).toBe("body");
  });

  it("returns null without frontmatter", () => {
    expect(parseFrontmatter("# no")).toBeNull();
  });
});

describe("validators reject bad input", () => {
  it("agent: wrong model for routing, writer reviewer, unknown tool", () => {
    const text =
      "---\nname: pws-reviewer\ndescription: Use when reviewing code carefully in the repo\ntools: Read, Write, Fly\nmodel: opus\n---\nbody";
    const problems = checkAgent("pws-reviewer.md", text).join("\n");
    expect(problems).toContain("routing");
    expect(problems).toContain("read-only");
    expect(problems).toContain("unknown tool Fly");
  });

  it("skill: name mismatch and missing Use when", () => {
    const problems = checkSkill(
      path.join("x", "foo", "SKILL.md"),
      "---\nname: bar\ndescription: Does things\n---\n",
    ).join("\n");
    expect(problems).toContain("must equal folder name");
    expect(problems).toContain("Use when");
  });

  it("settings: remote execution, shell timeout, missing deny, dangerous allow", () => {
    const settings = {
      hooks: {
        PostToolUse: [
          { hooks: [{ type: "command", command: "npx prettier --write x", timeout: 5 }] },
        ],
      },
      permissions: { allow: ["Bash(git push*)"], deny: [] },
    };
    const problems = checkSettings(settings, ROOT).join("\n");
    expect(problems).toContain("remote execution");
    expect(problems).toContain("dangerous allow");
    expect(problems).toContain("deny list missing");
  });
});

describe("codemaps generator", () => {
  it("extracts declarations and export lists", () => {
    const source =
      "export function a() {}\nexport const B = 1;\nexport type C = string;\nexport { d, e as f };\nconst z = 1;";
    expect(extractExports(source)).toEqual(["a", "B", "C", "d", "f"]);
  });

  it("extracts route methods", () => {
    expect(extractMethods("export async function GET() {}\nexport const POST = () => {}")).toEqual([
      "GET",
      "POST",
    ]);
  });

  it("keeps every generated codemap within 200 lines", () => {
    for (const area of AREAS) {
      const text = buildCodemap(area, ROOT, { sha: "test", date: "2000-01-01" }, "manual");
      expect(text.split("\n").length, area.id).toBeLessThanOrEqual(200);
      expect(text).toContain("Generated 2000-01-01 from test");
    }
  });
});
