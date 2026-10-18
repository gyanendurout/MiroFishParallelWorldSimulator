import { extractText, getDocumentProxy } from "unpdf";

import { ValidationError } from "@/lib/utils/errors";

import { normalizeSeedText, type ParsedDocument } from "./text";

/** Text-layer PDFs only (unpdf, PDF.js serverless build); a scanned PDF gets the OCR hint. */
export async function parsePdf(bytes: Uint8Array): Promise<ParsedDocument> {
  let text: string;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    text = normalizeSeedText((await extractText(pdf, { mergePages: true })).text);
  } catch {
    throw new ValidationError("This PDF could not be read.", { reason: "corrupt_file" });
  }
  if (text === "") {
    throw new ValidationError(
      "This PDF has no text layer. Run OCR on it first, or paste the text.",
      { reason: "no_text" },
    );
  }
  return { title: null, text, warnings: [] };
}
