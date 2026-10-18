import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

import { noText, normalizeSeedText, type ParsedDocument } from "./text";

const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, td, th";

/**
 * HTML to main-article text (linkedom + Readability, ARCHITECTURE.md section 10.2 step 11). Only
 * text content is kept: one paragraph per block element, never markup, scripts or styles.
 */
export function parseHtml(html: string): ParsedDocument {
  const { document } = parseHTML(html);
  const pageTitle = document.querySelector("title")?.textContent?.trim() || null;
  const article = new Readability(document as unknown as Document).parse();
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
