import { Parser } from "htmlparser2";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { ValidationError } from "@/lib/utils/errors";

/** The deepest element nesting and the element count of a page's tree. */
export interface TreeShape {
  readonly depth: number;
  readonly elements: number;
}

/** What one pass of linkedom's own tokenizer learns about a page, before any tree exists. */
export interface HtmlScan {
  readonly shape: TreeShape;
  /** The sum of every element's depth (what Readability's cost follows, with the node count). */
  readonly depthSum: number;
  /** Elements, text runs and comments. */
  readonly nodes: number;
  /** The page's `<title>`, if it has one with text. */
  readonly title: string | null;
  /** The page's text in document order, one paragraph per block element, without scripts or styles. */
  readonly text: string;
}

/** The page bounds of ARCHITECTURE.md section 10.3. */
export const PAGE_LIMITS: TreeShape = {
  depth: INGEST_LIMITS.maxHtmlDepth,
  elements: INGEST_LIMITS.maxHtmlElements,
};

export const tooComplex = (): ValidationError =>
  new ValidationError("This page is too complex to read.", { reason: "corrupt_file" });

/** The options linkedom gives htmlparser2 for HTML, so the tree counted is the tree it builds. */
const LINKEDOM_PARSER_OPTIONS = {
  lowerCaseAttributeNames: false,
  decodeEntities: true,
  xmlMode: false,
} as const;

const SKIPPED = 1; // content that is not page text
const PARAGRAPH = 2; // starts and ends a paragraph of text
const TITLE = 4;
const TAG_FLAGS: ReadonlyMap<string, number> = new Map([
  ...["script", "style", "noscript", "template", "head"].map((name) => [name, SKIPPED] as const),
  ["title", SKIPPED | TITLE],
  ..."address article aside blockquote br dd div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table td th tr ul"
    .split(" ")
    .map((name) => [name, PARAGRAPH] as const),
]);
const PARAGRAPH_BREAK = "\n\n";

/**
 * One pass over `html` with htmlparser2, the tokenizer and tree builder linkedom uses (same options,
 * same open and close events): the tree's shape, its weight and the page text, all before linkedom
 * builds anything. A deep tree makes linkedom's parse quadratic and Readability recurse, so this
 * throws `corrupt_file` as soon as the depth or the element count passes `limits`, or the comments
 * pass `maxHtmlComments`. With `readText` false only the counting is done (the title and text come
 * back empty), which is all a page that goes to Readability needs.
 */
export function scanHtml(html: string, limits: TreeShape = PAGE_LIMITS, readText = true): HtmlScan {
  let depth = 0;
  let deepest = 0;
  let elements = 0;
  let depthSum = 0;
  let nodes = 0;
  let comments = 0;
  let skipped = 0; // open elements whose content is not page text
  let inTitle = false;
  let titleDone = false;
  let lineOpen = false;
  const title: string[] = [];
  const parts: string[] = [];
  const breakParagraph = (): void => {
    if (lineOpen) parts.push(PARAGRAPH_BREAK);
    lineOpen = false;
  };
  const parser = new Parser(
    {
      onopentag(name) {
        depth += 1;
        elements += 1;
        nodes += 1;
        depthSum += depth;
        deepest = Math.max(deepest, depth);
        if (deepest > limits.depth || elements > limits.elements) throw tooComplex();
        if (!readText) return;
        const flags = TAG_FLAGS.get(name) ?? 0;
        if (flags & SKIPPED) skipped += 1;
        if (flags & PARAGRAPH) breakParagraph();
        if (flags & TITLE && !titleDone) inTitle = true;
      },
      onclosetag(name) {
        depth -= 1;
        if (!readText) return;
        const flags = TAG_FLAGS.get(name) ?? 0;
        if (flags & SKIPPED) skipped -= 1;
        if (flags & PARAGRAPH) breakParagraph();
        if (flags & TITLE && inTitle) [inTitle, titleDone] = [false, true];
      },
      ontext(data) {
        nodes += 1;
        if (!readText) return;
        if (inTitle) title.push(data);
        if (skipped > 0 || inTitle) return;
        lineOpen ||= data.trim() !== "";
        parts.push(data);
      },
      oncomment() {
        nodes += 1;
        comments += 1;
        if (comments > INGEST_LIMITS.maxHtmlComments) throw tooComplex();
      },
    },
    LINKEDOM_PARSER_OPTIONS,
  );
  parser.write(html);
  parser.end();
  return {
    shape: { depth: deepest, elements },
    depthSum,
    nodes,
    title: title.join("").trim() || null,
    text: parts.join(""),
  };
}
