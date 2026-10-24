import { Readability } from "@mozilla/readability";
import { Parser } from "htmlparser2";
import { parseHTML } from "linkedom";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { LimitExceededError, ValidationError, isAppError } from "@/lib/utils/errors";

import { noText, normalizeSeedText, type ParsedDocument } from "./text";

const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, td, th";

/** The deepest element nesting and the element count of a page's tree. */
export interface TreeShape {
  readonly depth: number;
  readonly elements: number;
}

/** The page bounds of ARCHITECTURE.md section 10.3. */
const PAGE_LIMITS: TreeShape = {
  depth: INGEST_LIMITS.maxHtmlDepth,
  elements: INGEST_LIMITS.maxHtmlElements,
};

/** The options linkedom gives htmlparser2 for HTML, so the tree counted is the tree it builds. */
const LINKEDOM_PARSER_OPTIONS = {
  lowerCaseAttributeNames: false,
  decodeEntities: true,
  xmlMode: false,
} as const;

const tooLarge = (): LimitExceededError =>
  new LimitExceededError(
    "The page is too large to use as a seed.",
    {
      reason: "response_too_large",
      limit: "HTML_PARSE_MAX_CHARS",
      max: INGEST_LIMITS.htmlParseMaxChars,
    },
    413,
  );
const tooComplex = (): ValidationError =>
  new ValidationError("This page is too complex to read.", { reason: "corrupt_file" });
const unreadable = (cause: unknown): ValidationError =>
  new ValidationError("This page could not be read.", { reason: "corrupt_file" }, { cause });

const exceeds = (shape: TreeShape, limits: TreeShape): boolean =>
  shape.depth > limits.depth || shape.elements > limits.elements;

/**
 * The shape of the tree linkedom builds from `html`, counted with linkedom's own parser (htmlparser2,
 * the same options and the same open and close events) before any tree exists: a deep tree makes
 * linkedom's parse quadratic and Readability recurse. Throws `corrupt_file` as soon as the depth or
 * the element count passes `limits`.
 */
export function htmlTreeShape(html: string, limits: TreeShape = PAGE_LIMITS): TreeShape {
  let depth = 0;
  let shape: TreeShape = { depth: 0, elements: 0 };
  const parser = new Parser(
    {
      onopentag() {
        depth += 1;
        shape = { depth: Math.max(shape.depth, depth), elements: shape.elements + 1 };
        if (exceeds(shape, limits)) throw tooComplex();
      },
      onclosetag() {
        depth -= 1;
      },
    },
    LINKEDOM_PARSER_OPTIONS,
  );
  parser.write(html);
  parser.end();
  return shape;
}

/** What the tree walk needs of a linkedom element (and of the document at its root). */
interface DomNode {
  readonly firstElementChild: DomNode | null;
  readonly nextElementSibling?: DomNode | null;
}

/**
 * The shape of a parsed document, walked with an explicit stack (no recursion); defence in depth
 * behind `htmlTreeShape`, before Readability. Throws `corrupt_file` once a bound is passed.
 */
export function domTreeShape(root: DomNode, limits: TreeShape = PAGE_LIMITS): TreeShape {
  const pending: (readonly [DomNode, number])[] = [];
  const pushChildren = (parent: DomNode, depth: number): void => {
    for (let child = parent.firstElementChild; child; child = child.nextElementSibling ?? null)
      pending.push([child, depth]);
  };
  let shape: TreeShape = { depth: 0, elements: 0 };
  pushChildren(root, 1);
  for (let next = pending.pop(); next; next = pending.pop()) {
    const [element, depth] = next;
    shape = { depth: Math.max(shape.depth, depth), elements: shape.elements + 1 };
    if (exceeds(shape, limits)) throw tooComplex();
    pushChildren(element, depth + 1);
  }
  return shape;
}

/** linkedom + Readability: one paragraph per block element, never markup, scripts or styles. */
function readArticle(html: string): ParsedDocument {
  const { document } = parseHTML(html);
  domTreeShape(document as unknown as DomNode);
  const pageTitle = document.querySelector("title")?.textContent?.trim() || null;
  const article = new Readability(document as unknown as Document, {
    maxElemsToParse: INGEST_LIMITS.maxHtmlElements,
  }).parse();
  const content = parseHTML(
    `<!doctype html><html><body>${article?.content ?? ""}</body></html>`,
  ).document;
  const blocks = [...content.querySelectorAll(BLOCKS)]
    .map((node) => node.textContent?.replace(/\s+/g, " ").trim() ?? "")
    .filter((line) => line.length > 0);
  const fallback = article?.textContent ?? document.body?.textContent ?? "";
  const text = normalizeSeedText(blocks.length > 0 ? blocks.join("\n\n") : fallback);
  if (text === "") throw noText();
  return { title: article?.title?.trim() || pageTitle, text, warnings: [] };
}

/**
 * HTML to main-article text (linkedom + Readability, ARCHITECTURE.md section 10.2 step 11), bounded
 * (section 10.3): at most 3 MB of markup, 100 levels and 100,000 elements, counted before linkedom
 * parses and checked again on its tree before Readability; any parser failure is an unreadable page.
 */
export function parseHtml(html: string): ParsedDocument {
  if (html.length > INGEST_LIMITS.htmlParseMaxChars) throw tooLarge();
  try {
    htmlTreeShape(html);
    return readArticle(html);
  } catch (error) {
    throw isAppError(error) ? error : unreadable(error);
  }
}
