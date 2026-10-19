import { decodeUtf8, noText, normalizeSeedText, type ParsedDocument } from "./text";

const FRONT_MATTER = /^---\n[\s\S]*?\n---\n/;
/** `![alt](src)`; neither part may contain its own opening bracket, so a failed match ends early (ReDoS). */
const IMAGE = /!\[[^[\]]*\]\([^()]*\)/g;

/** Markdown stays Markdown (models read it well); front matter and images are dropped. */
export function parseMarkdown(bytes: Uint8Array): ParsedDocument {
  const body = decodeUtf8(bytes).replace(/\r\n?/g, "\n").replace(FRONT_MATTER, "");
  const withoutImages = body.replace(IMAGE, "");
  const title = /^#\s+(.+)$/m.exec(withoutImages)?.[1]?.trim() ?? null;
  const text = normalizeSeedText(withoutImages);
  if (text === "") throw noText();
  const warnings = withoutImages.length < body.length ? ["images ignored"] : [];
  return { title, text, warnings };
}
