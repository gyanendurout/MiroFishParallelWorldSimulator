import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { LimitExceededError, ValidationError, isAppError } from "@/lib/utils/errors";

import { noText, normalizeSeedText, type ParsedDocument } from "./text";

const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, td, th";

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
const unreadable = (): ValidationError =>
  new ValidationError("This page could not be read.", { reason: "corrupt_file" });

/**
 * How htmlparser2 (linkedom's parser) builds the tree, reduced to what decides nesting: opening a tag
 * first closes the current element while it is in the tag's set; void elements never open; inside
 * <svg> and <math> a self-closing tag closes at once; raw-text elements hold no tags.
 */
const tags = (names: string): readonly string[] => names.split(" ");
const tagSet = (names: string): ReadonlySet<string> => new Set(tags(names));

const P_CLOSERS =
  "p h1 h2 h3 h4 h5 h6 address article aside blockquote details div dl fieldset figcaption " +
  "figure footer form header hr main nav ol pre section table ul";
const FORM_TAGS = "input option optgroup select button datalist textarea";
/** [tags that open, the elements their opening closes]. */
const CLOSED_BY: ReadonlyArray<readonly [string, string]> = [
  ["tr", "tr th td"],
  ["th", "th"],
  ["td", "thead th td"],
  ["body", "head link script"],
  ["li", "li"],
  [P_CLOSERS, "p"],
  ["select input output button datalist textarea", FORM_TAGS],
  ["option", "option"],
  ["optgroup", "optgroup option"],
  ["dd dt", "dd dt"],
  ["rt rp", "rt rp"],
  ["tbody tfoot", "thead tbody"],
];
const OPEN_IMPLIES_CLOSE: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  CLOSED_BY.flatMap(([openers, closed]) => tags(openers).map((tag) => [tag, tagSet(closed)])),
);
const VOID_ELEMENTS = tagSet(
  "area base basefont br col command embed frame hr img input isindex keygen link meta param " +
    "source track wbr",
);
const FOREIGN_ELEMENTS = tagSet("math svg");
const INTEGRATION_ELEMENTS = tagSet("mi mo mn ms mtext annotation-xml foreignobject desc title");
const RAW_TEXT_ELEMENTS = tagSet("script style title textarea xmp");

/** The open elements while scanning (innermost last) and how many elements were seen. */
interface ScanState {
  readonly stack: string[];
  /** Whether each open foreign or integration context honours self-closing tags. */
  readonly foreign: boolean[];
  elements: number;
}

interface Tag {
  readonly closing: boolean;
  readonly name: string;
  readonly selfClosing: boolean;
  /** Index just past the tag. */
  readonly end: number;
}

/** Index just past the `>` that ends a tag (a `>` inside a quoted attribute value does not). */
function tagEnd(
  html: string,
  from: number,
): { readonly end: number; readonly selfClosing: boolean } {
  let quote = "";
  let previous = "";
  for (let i = from; i < html.length; i += 1) {
    const ch = html[i] ?? "";
    if (quote) {
      if (ch === quote) quote = "";
    } else if ((ch === '"' || ch === "'") && previous === "=") {
      quote = ch;
    } else if (ch === ">") {
      return { end: i + 1, selfClosing: html[i - 1] === "/" };
    }
    if (!/\s/.test(ch)) previous = ch;
  }
  return { end: html.length, selfClosing: false };
}

/** Index just past a comment, declaration or processing instruction starting at `at`. */
function markupEnd(html: string, at: number): number {
  const [open, close] = html.startsWith("<!--", at)
    ? ["<!--", "-->"]
    : html.startsWith("<![cdata[", at)
      ? ["<![cdata[", "]]>"]
      : ["<", ">"];
  const end = html.indexOf(close, at + open.length);
  return end < 0 ? html.length : end + close.length;
}

/** The tag at `at` (a `<`), or the index to continue from when it is not a tag. */
function readTag(html: string, at: number): Tag | number {
  const next = html[at + 1] ?? "";
  if (next === "!" || next === "?") return markupEnd(html, at);
  const closing = next === "/";
  const name = /^[a-z][^\s/>]*/.exec(html.slice(at + (closing ? 2 : 1), at + 64))?.[0];
  if (name === undefined) return closing ? markupEnd(html, at) : at + 1;
  const { end, selfClosing } = tagEnd(html, at + name.length + (closing ? 2 : 1));
  return { closing, name, selfClosing, end };
}

function countElement(state: ScanState): void {
  state.elements += 1;
  if (state.elements > INGEST_LIMITS.maxHtmlElements) throw tooComplex();
}

function openElement(state: ScanState, tag: Tag): void {
  countElement(state);
  const closes = OPEN_IMPLIES_CLOSE.get(tag.name);
  while (closes?.has(state.stack.at(-1) ?? "")) state.stack.pop();
  if (VOID_ELEMENTS.has(tag.name) || (tag.selfClosing && state.foreign.at(-1))) return;
  state.stack.push(tag.name);
  if (FOREIGN_ELEMENTS.has(tag.name)) state.foreign.push(true);
  else if (INTEGRATION_ELEMENTS.has(tag.name)) state.foreign.push(false);
  if (state.stack.length > INGEST_LIMITS.maxHtmlDepth) throw tooComplex();
}

function closeElement(state: ScanState, tag: Tag): void {
  if (FOREIGN_ELEMENTS.has(tag.name) || INTEGRATION_ELEMENTS.has(tag.name)) state.foreign.pop();
  const open = VOID_ELEMENTS.has(tag.name) ? -1 : state.stack.lastIndexOf(tag.name);
  if (open >= 0) state.stack.splice(open);
  else if (tag.name === "p" || tag.name === "br") countElement(state); // implied <p></p> or <br>
}

/**
 * The page bounds (ARCHITECTURE.md section 10.3): one linear pass over the markup, before linkedom,
 * whose parse is quadratic in nesting depth, and Readability, which recurses, ever see the page.
 * Refuses more than 100 levels of nesting or more than 100,000 elements.
 */
function assertWithinBounds(html: string): void {
  const lower = html.toLowerCase();
  const state: ScanState = { stack: [], foreign: [false], elements: 0 };
  for (let at = lower.indexOf("<"); at >= 0;) {
    const tag = readTag(lower, at);
    if (typeof tag === "number") {
      at = lower.indexOf("<", tag);
      continue;
    }
    let next = tag.end;
    if (tag.closing) closeElement(state, tag);
    else openElement(state, tag);
    if (!tag.closing && !tag.selfClosing && RAW_TEXT_ELEMENTS.has(tag.name)) {
      const close = lower.indexOf(`</${tag.name}`, next);
      next = close < 0 ? lower.length : close;
    }
    at = lower.indexOf("<", next);
  }
}

/** linkedom + Readability: one paragraph per block element, never markup, scripts or styles. */
function readArticle(html: string): ParsedDocument {
  const { document } = parseHTML(html);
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
 * (section 10.3): at most 3 MB of markup, 100 levels and 100,000 elements, and any parser failure is
 * an unreadable page.
 */
export function parseHtml(html: string): ParsedDocument {
  if (html.length > INGEST_LIMITS.htmlParseMaxChars) throw tooLarge();
  assertWithinBounds(html);
  try {
    return readArticle(html);
  } catch (error) {
    throw isAppError(error) ? error : unreadable();
  }
}
