/**
 * Weak ETags for polled status endpoints (API.md section 1.4): W/"<updatedAt ms>-<version>-<last log
 * seq>", answered with a bodiless 304 when If-None-Match matches.
 */
export function weakEtag(parts: {
  readonly updatedAt: Date;
  readonly version: number;
  readonly lastSeq?: number;
}): string {
  return `W/"${parts.updatedAt.getTime()}-${parts.version}-${parts.lastSeq ?? 0}"`;
}

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a (32-bit) of the JSON payload: the version part for resources without `progress.version` (PD-8). */
export function payloadVersion(payload: unknown): number {
  const text = JSON.stringify(payload) ?? "";
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME) >>> 0;
  }
  return hash;
}

const opaqueTag = (tag: string): string => tag.trim().replace(/^W\//, "");

/** Weak comparison against If-None-Match (a comma-separated list of tags, or "*"). */
export function matchesEtag(request: Request, etag: string): boolean {
  const header = request.headers.get("if-none-match");
  if (!header) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((candidate) => opaqueTag(candidate) === opaqueTag(etag));
}

export function notModified(etag: string): Response {
  return new Response(null, { status: 304, headers: { etag } });
}

/** The newest of `dates`, or the epoch when there are none. */
export function latestDate(dates: readonly Date[]): Date {
  return new Date(dates.reduce((newest, date) => Math.max(newest, date.getTime()), 0));
}
