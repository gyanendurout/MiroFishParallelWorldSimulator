"use client";

import { useState } from "react";

import type { AddSeedsResult, ApiResult } from "./contract-stub";

const UPLOAD_FAILED = "Couldn’t upload the files. Try again, or paste the text instead.";
// Contract stub (T4.7.5): R6 is Lane B T3.2 and not on main yet, so its route answers a plain 404. Drop this branch
// with the other stubs once the route exists; a real 404 then carries the JSON envelope (NOT_FOUND).
const UPLOAD_UNAVAILABLE = "Uploading files isn’t available yet. Paste the text instead.";
const HTTP_NOT_FOUND = 404;

function isEnvelope(body: unknown): body is ApiResult<AddSeedsResult> {
  return typeof body === "object" && body !== null && "ok" in body;
}

/** POSTs files to R6 as multipart (API.md §7.1: files never go through a server action); parses only the envelope. */
export async function uploadSeedFiles(
  scenarioId: string,
  files: readonly File[],
  fetchImpl: typeof fetch = fetch,
): Promise<ApiResult<AddSeedsResult>> {
  const form = new FormData();
  for (const file of files) form.append("file", file);
  try {
    const response = await fetchImpl(`/api/scenarios/${scenarioId}/seeds`, {
      method: "POST",
      body: form,
    });
    const body: unknown = await response.json().catch(() => null);
    if (isEnvelope(body)) return body;
    const message = response.status === HTTP_NOT_FOUND ? UPLOAD_UNAVAILABLE : UPLOAD_FAILED;
    return { ok: false, error: { code: "INTERNAL", message } };
  } catch {
    // Network failure: the request never reached the server, so there is nothing more to report.
    return { ok: false, error: { code: "INTERNAL", message: UPLOAD_FAILED } };
  }
}

/** Upload state for the dropzone: the names being read while R6 parses them. */
export function useUploadSeeds(scenarioId: string) {
  const [uploading, setUploading] = useState<readonly string[]>([]);
  const upload = async (files: readonly File[]) => {
    setUploading(files.map((file) => file.name));
    try {
      return await uploadSeedFiles(scenarioId, files);
    } finally {
      setUploading([]);
    }
  };
  return { upload, uploading };
}
