# Codemap: Ingest

> Generated 2026-10-24 from 13bd11c by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `lib/ingest` - 13 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Entry points**: `upload.ts` `validateUpload` (4 MB cap, magic bytes via `detect.ts`, filename sanitising) -> `parse/index.ts` `parseDocument` (text, markdown, html, docx, pdf) -> `chunk.ts` `chunkText`. URL seeds: `url-fetch.ts` (SSRF-guarded fetch with injectable `FetchDeps`) -> parse.
- **Security guards**: `ip-policy.ts` blocks private, loopback, link-local, NAT64/SIIT-embedded and mapped addresses (re-checked per redirect and per resolved address); HTML depth/element/Readability budgets (`parse/html-scan.ts`, `PAGE_LIMITS`); DOCX read through a counted zip stream with EOCD sanity checks; PDF stream dictionaries located structurally (`pdf-dict.ts`), encrypted PDFs and LZW/RunLength on non-image streams refused; hostile input fails as `ValidationError` with a `reason` such as `corrupt_file`.
- **Gotchas**: seed text is data, never instructions (wrapped later by `lib/ai/prompts/shared.ts`); chunker obeys a half-window rule before whitespace cuts; limits live in `INGEST_LIMITS` (`lib/config/limits.ts`).
<!-- MANUAL:END -->

## Modules and key exports
- `lib/ingest/chunk.ts` - TextChunk, ChunkOptions, DEFAULT_CHUNK_OPTIONS, chunkText, chunkDocuments
- `lib/ingest/detect.ts` - DetectedKind, DetectedFile, MIME_TYPES, hasPdfMagic, isDocxArchive, +1
- `lib/ingest/ip-policy.ts` - embeddedIPv4, isBlockedAddress, isBlockedHostname
- `lib/ingest/parse/docx.ts` - ZipEntry, listZipEntries, parseDocx
- `lib/ingest/parse/html-scan.ts` - TreeShape, HtmlScan, PAGE_LIMITS, tooComplex, scanHtml
- `lib/ingest/parse/html.ts` - htmlTreeShape, domTreeShape, parseHtml, TreeShape
- `lib/ingest/parse/index.ts` - ParseInput, parseDocument, ParsedDocument, normalizeSeedText
- `lib/ingest/parse/markdown.ts` - parseMarkdown
- `lib/ingest/parse/pdf-dict.ts` - PdfValue, PdfDict, DICT_WINDOW_BYTES, locateStreamDict, mayFollowDictionary, +1
- `lib/ingest/parse/pdf.ts` - parsePdf
- `lib/ingest/parse/text.ts` - ParsedDocument, normalizeSeedText, decodeUtf8, noText, tooMuchText, +1
- `lib/ingest/upload.ts` - ValidatedUpload, sanitizeFilename, validateUpload
- `lib/ingest/url-fetch.ts` - ResolvedAddress, FetchDeps, FetchedPage, FetchedSeed, DEFAULT_FETCH_DEPS, +4
