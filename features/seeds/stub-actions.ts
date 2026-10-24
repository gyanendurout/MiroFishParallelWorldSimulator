"use server";

/**
 * TEMPORARY stand-ins for `features/seeds/actions.ts` (Lane B T3.2; API.md §7.2, R6 JSON forms, R7). Text seeds are
 * stored in the shared in-memory stub store (features/scenarios/stub-db.ts owns the scenario half); link fetching
 * needs Lane B's SSRF-guarded fetcher, so the stub refuses it with a clear message instead of fetching anything.
 */
import { revalidatePath } from "next/cache";

import {
  ConflictError,
  InternalError,
  NotFoundError,
  ValidationError,
  type AppError,
} from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import type { AddSeedsResult, ApiResult, SeedDto } from "./contract-stub";
import { countWords, PASTE_MIN_CHARS } from "./seed-model";

type StoredSeed = { scenarioId: string; dto: SeedDto; hash: string };
type Store = { scenarios?: Map<string, { status: string }>; seeds?: Map<string, StoredSeed> };

const KEY = Symbol.for("pws.ui-stub-db");
const PREVIEW_CHARS = 500;
const DEFAULT_TITLE_CHARS = 60;
const MAX_TEXT_CHARS = 300_000;

function store(): Required<Store> {
  const holder = globalThis as { [KEY]?: Store };
  const db = (holder[KEY] ??= {});
  db.scenarios ??= new Map();
  db.seeds ??= new Map();
  return db as Required<Store>;
}

const fail = (error: AppError) => error.toEnvelope();

function textSeed(text: string, title: string | undefined): SeedDto {
  const now = new Date().toISOString();
  return {
    id: newId(),
    kind: "text",
    title: (title?.trim() || text.trim().slice(0, DEFAULT_TITLE_CHARS)).slice(0, 120),
    filename: null,
    sourceUrl: null,
    finalUrl: null,
    fetchedAt: null,
    byteSize: null,
    charCount: text.length,
    wordCount: countWords(text),
    parseWarnings: [],
    extractedAt: null,
    createdAt: now,
    preview: text.trim().slice(0, PREVIEW_CHARS),
  };
}

export async function addTextSeedAction(
  scenarioId: string,
  input: { text: string; title?: string },
): Promise<ApiResult<AddSeedsResult>> {
  const db = store();
  const scenario = db.scenarios.get(scenarioId);
  if (!scenario) return fail(new NotFoundError("Scenario"));
  if (scenario.status === "ingesting") {
    return fail(
      new ConflictError("Seeds can't change while the scenario is being read.", "ingesting"),
    );
  }
  const text = input.text.trim();
  if (text.length < PASTE_MIN_CHARS || text.length > MAX_TEXT_CHARS) {
    const issues = [{ path: "text", message: "Paste at least 50 characters.", code: "too_small" }];
    return fail(new ValidationError("Some fields need attention.", { issues }));
  }
  const duplicate = [...db.seeds.values()].some(
    (s) => s.scenarioId === scenarioId && s.hash === text,
  );
  if (duplicate) return fail(new ConflictError("This text is already a seed.", "duplicate_seed"));
  const dto = textSeed(text, input.title);
  db.seeds.set(dto.id, { scenarioId, dto, hash: text });
  revalidatePath("/");
  return { ok: true, data: { seeds: [dto], rejected: [] } };
}

export async function addUrlSeedAction(
  scenarioId: string,
  input: { url: string },
): Promise<ApiResult<AddSeedsResult>> {
  if (!store().scenarios.has(scenarioId)) return fail(new NotFoundError("Scenario"));
  if (!/^https?:\/\/\S+$/i.test(input.url.trim())) {
    const issues = [
      {
        path: "url",
        message: "Enter a web address starting with https://",
        code: "invalid_format",
      },
    ];
    return fail(new ValidationError("Some fields need attention.", { issues }));
  }
  return fail(
    new InternalError(
      "Fetching links isn't available yet. Paste the text instead.",
      undefined,
      503,
    ),
  );
}

export async function deleteSeedAction(
  seedId: string,
): Promise<ApiResult<{ deleted: string; knowledgeStale: boolean }>> {
  const db = store();
  if (!db.seeds.delete(seedId)) return fail(new NotFoundError("Seed"));
  revalidatePath("/");
  return { ok: true, data: { deleted: seedId, knowledgeStale: false } };
}
