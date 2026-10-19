import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";

import { createRng, type Rng } from "@/lib/utils/rng";

import { domTreeShape, htmlTreeShape, type TreeShape } from "./html";

const UNLIMITED: TreeShape = {
  depth: Number.POSITIVE_INFINITY,
  elements: Number.POSITIVE_INFINITY,
};
const corrupt = { code: "VALIDATION", details: { reason: "corrupt_file" } };

/** Tag names whose parsing rules differ: implied ends, void, raw text, foreign and integration. */
const NAMES = [
  ...["div", "p", "li", "ul", "td", "tr", "table", "tbody", "dd", "dt", "b", "a", "h1", "form"],
  ...["option", "optgroup", "select", "button", "br", "img", "input", "hr", "html", "body"],
  ...["svg", "math", "desc", "title", "foreignObject", "mi", "g", "path"],
  ...["script", "style", "textarea", "xmp"],
];
/** HTML white space, and characters JavaScript calls white space that HTML does not. */
const SPACES = [" ", "\t", "\n", "\f", "\u00a0", "\u000b"];
const ATTRIBUTES = ["", " a=b", ' a="x>y"', " a='x>y'", " a=/", " a=b/", ' x==">', " x=='>"];
const MARKUP = [
  ...["<!---->", "<!-->", "<!--->", "<!-- x -->", "<![cdata[", "<![CDATA[x]]>", "-->", "]]>"],
  ...["<!doctype html>", "<?pi?>", "Kestrel", "a < b", "&amp;", "</>", "< p>", ' b=c= "x'],
];

function openTag(rng: Rng): string {
  const space = rng.bernoulli(0.25) ? rng.pick(SPACES) : "";
  const selfClosing = rng.bernoulli(0.25) ? "/" : "";
  return `<${rng.pick(NAMES)}${space}${rng.pick(ATTRIBUTES)}${selfClosing}>`;
}

function fragment(rng: Rng): string {
  const kind = rng.int(0, 3);
  if (kind <= 1) return openTag(rng);
  if (kind === 2) return `</${rng.pick(NAMES)}${rng.bernoulli(0.1) ? rng.pick(SPACES) : ""}>`;
  return rng.pick(MARKUP);
}

function page(rng: Rng): string {
  const parts = Array.from({ length: rng.int(10, 160) }, () => fragment(rng));
  return `<html><body>${parts.join("")}</body></html>`;
}

describe("HTML tree shape (T1.9, ARCHITECTURE.md section 10.3)", () => {
  it("counts the depth and elements linkedom builds, on 300 seeded generated pages", () => {
    const rng = createRng("t1.9:html-differential");

    const shapes = Array.from({ length: 300 }, (_, index) => {
      const html = page(rng);
      const counted = htmlTreeShape(html, UNLIMITED);
      const built = domTreeShape(parseHTML(html).document, UNLIMITED);
      return { index, counted, built };
    });

    const differing = shapes.filter(
      (s) => s.counted.depth !== s.built.depth || s.counted.elements !== s.built.elements,
    );
    expect(differing).toEqual([]);
    expect(Math.max(...shapes.map((s) => s.counted.depth))).toBeGreaterThan(20);
  });

  it("refuses a page past either bound while counting", () => {
    const limits = { depth: 5, elements: 8 };

    expect(() => htmlTreeShape("<div>".repeat(6), limits)).toThrow(
      expect.objectContaining(corrupt),
    );
    expect(() => htmlTreeShape("<p></p>".repeat(9), limits)).toThrow(
      expect.objectContaining(corrupt),
    );
    expect(htmlTreeShape("<p></p>".repeat(8), limits)).toEqual({ depth: 1, elements: 8 });
  });

  it("refuses a parsed document past either bound before Readability sees it", () => {
    const deep = parseHTML(`<html><body>${"<div>".repeat(150)}</body></html>`).document;
    const wide = parseHTML(`<html><body>${"<p></p>".repeat(20)}</body></html>`).document;

    expect(() => domTreeShape(deep)).toThrow(expect.objectContaining(corrupt));
    expect(() => domTreeShape(wide, { depth: 100, elements: 10 })).toThrow(
      expect.objectContaining(corrupt),
    );
    expect(domTreeShape(wide)).toEqual({ depth: 3, elements: 22 });
  });
});
