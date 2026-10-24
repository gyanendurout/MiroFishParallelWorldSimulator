import { Readability } from "@mozilla/readability";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HEAVY_BUDGET_MS, HOSTILE_BUDGET_MS, timed } from "@/tests/fixtures/ingest/hostile";

import { parseHtml } from "./html";

afterEach(() => {
  vi.restoreAllMocks();
});

/** Runs of each heavy case (the least CPU counts), so a neighbouring process on a busy machine cannot fail it. */
const RUNS = 3;
const page = (body: string): string => `<html><body>${body}</body></html>`;

// CPU budgets are asserted on a loaded machine: a starved run is retried, a super-linear parser fails every run.
const TIMING_RETRY = { retry: 2 } as const;

describe("accepted pages stay cheap: Readability is bypassed above its element ceiling (T1.10)", TIMING_RETRY, () => {
  it.each([
    ["11,990 text and <br> pairs", "t<br>".repeat(11_990)],
    ["33,000 <span><a> pairs", "<span><a>x</a></span>".repeat(33_000)],
    ["30,000 <li><a> pairs", `<ul>${"<li><a>x</a></li>".repeat(30_000)}</ul>`],
    [
      "1,000 stacks of 97 nested divs",
      `${"<div>".repeat(97)}x${"</div>".repeat(97)}`.repeat(1_000),
    ],
  ])("reads %s within 1,000 ms of CPU and returns text", async (_label, body) => {
    const { cpuMs, error, value } = await timed(() => parseHtml(page(`${body}Kestrel`)), RUNS);

    expect(error).toBeUndefined();
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
    expect(value?.text).toContain("Kestrel");
  });

  it("does not run Readability on a page above 12,000 elements, and keeps scripts out of the text", () => {
    const parse = vi.spyOn(Readability.prototype, "parse");
    const body = `<script>var secret = 1;</script><style>p { color: red }</style>${"<p>Apex</p>".repeat(12_000)}`;

    const result = parseHtml(`<html><head><title>Launch</title></head><body>${body}</body></html>`);

    expect(parse).not.toHaveBeenCalled();
    expect(result.title).toBe("Launch");
    expect(result.text).toContain("Apex");
    expect(result.text).not.toContain("secret");
    expect(result.text).not.toContain("color: red");
  });

  it("still runs Readability on a page at the ceiling", () => {
    const parse = vi.spyOn(Readability.prototype, "parse");

    parseHtml(page(`<article>${"<p>Apex</p>".repeat(1_500)}</article>`));

    expect(parse).toHaveBeenCalledOnce();
  });

  it.each([
    ["<span><a> pairs", "<span><a>x</a></span>".repeat(700)],
    ["text and <br> pairs", "t<br>".repeat(1_000)],
    ["<li><a> pairs", `<ul>${"<li><a>x</a></li>".repeat(700)}</ul>`],
    ["stacks of 97 nested divs", `${"<div>".repeat(97)}x${"</div>".repeat(97)}`.repeat(2)],
  ])("reads %s at half the Readability ceilings within 1,000 ms of CPU", async (_label, body) => {
    const { cpuMs, error, value } = await timed(() => parseHtml(page(`${body}Kestrel`)));

    expect(error).toBeUndefined();
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
    expect(value?.text.length).toBeGreaterThan(0); // Readability may drop the stray trailing text
  });

  it("bypasses Readability for a shallow page whose elements sit too deep in sum, not too many", () => {
    const parse = vi.spyOn(Readability.prototype, "parse");
    const stacks = `${"<div>".repeat(97)}x${"</div>".repeat(97)}`.repeat(12);

    parseHtml(page(stacks));

    expect(parse).not.toHaveBeenCalled();
  });

  it("bypasses Readability for a page of few elements but many text runs (nodes, not elements)", () => {
    const parse = vi.spyOn(Readability.prototype, "parse");

    parseHtml(page("t<br>".repeat(5_000)));

    expect(parse).not.toHaveBeenCalled();
  });

  it("refuses a flood of comments, which cost parse time and carry no text, quickly", async () => {
    const flood = page(`<p>a, b</p>${"<!-- c -->".repeat(300_000)}`);

    const { cpuMs, error } = await timed(() => parseHtml(flood), 3, HOSTILE_BUDGET_MS);

    expect(error).toMatchObject({
      code: "VALIDATION",
      message: "This page is too complex to read.",
      details: { reason: "corrupt_file" },
    });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });
});
