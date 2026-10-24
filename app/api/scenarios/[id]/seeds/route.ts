import { addSeeds, assertCanAddSeeds } from "@/features/seeds/commands";
import { SEED_TITLE_MAX, TextSeedBody, UrlSeedBody } from "@/features/seeds/schemas";
import { API_LIMITS } from "@/lib/config/limits";
import type { SeedSource } from "@/lib/engine";
import { IdParams, parseJsonBytes, parseWith, readBodyCapped, withRoute } from "@/lib/utils/api";
import { ValidationError } from "@/lib/utils/errors";

export const maxDuration = 60;

function singleTitle(form: FormData, fileCount: number): string | undefined {
  const title = form.get("title");
  if (fileCount !== 1 || typeof title !== "string") return undefined;
  return title.trim().slice(0, SEED_TITLE_MAX) || undefined;
}

async function fileSources(form: FormData): Promise<readonly SeedSource[]> {
  const files = form.getAll("file").filter((part): part is File => part instanceof File);
  if (files.length === 0) {
    throw new ValidationError("Choose at least one file.", {
      issues: [{ path: "file", message: "Required", code: "missing" }],
    });
  }
  const title = singleTitle(form, files.length);
  return Promise.all(
    files.map(async (file) => ({
      kind: "file" as const,
      filename: file.name,
      declaredType: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
      title,
    })),
  );
}

function jsonSource(raw: unknown): SeedSource {
  if (typeof raw === "object" && raw !== null && "url" in raw) {
    return { kind: "url", url: parseWith(UrlSeedBody, raw).url };
  }
  const body = parseWith(TextSeedBody, raw);
  return { kind: "text", text: body.text, title: body.title };
}

async function parseForm(bytes: Uint8Array<ArrayBuffer>, type: string): Promise<FormData> {
  try {
    return await new Response(bytes, { headers: { "content-type": type } }).formData();
  } catch (error) {
    throw new ValidationError(
      "The upload could not be read.",
      { reason: "invalid_multipart" },
      { cause: error },
    );
  }
}

/**
 * Content-type dispatch; the 4.4 MB request cap is checked from content-length before reading and
 * again while streaming, so nothing larger is ever buffered (API.md §1.6, ARCHITECTURE §10.3).
 */
async function readSeedSources(request: Request): Promise<readonly SeedSource[]> {
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  const isMultipart = type.startsWith("multipart/form-data");
  if (!isMultipart && !type.startsWith("application/json")) {
    throw new ValidationError("Send a file upload, a URL or pasted text.", {
      reason: "unsupported_type",
    });
  }
  const max = isMultipart ? API_LIMITS.MAX_UPLOAD_REQUEST_BYTES : API_LIMITS.MAX_JSON_BODY_BYTES;
  const bytes = await readBodyCapped(
    request,
    max,
    isMultipart ? "upload_too_large" : "body_too_large",
  );
  if (isMultipart) return fileSources(await parseForm(bytes, type));
  return [jsonSource(parseJsonBytes(bytes))];
}

/** R6 — 404/409 are answered before the (up to 4.4 MB) body is read. */
export const POST = withRoute({
  params: IdParams,
  handler: async ({ params, request }) => {
    await assertCanAddSeeds(params.id);
    return { status: 201, data: await addSeeds(params.id, await readSeedSources(request)) };
  },
});
