import { z } from "zod";

import {
  ActivityTierEnum,
  InfluenceTierEnum,
  LibrarySharesSchema,
  UserSegmentsSchema,
} from "@/lib/engine/schemas";
import { LimitParam } from "@/lib/utils/pagination";

const SEED_MAX = 2 ** 31 - 1;
const MIN_WORLD_SIZE = 20;

/** `size` above MAX_AGENTS is 422 in the command (PD-6); `spec` is repaired by the engine, never pre-validated here (PD-18). */
export const CreateWorldBody = z.strictObject({
  requestId: z.uuid().optional(),
  size: z.int().min(MIN_WORLD_SIZE).optional(),
  preset: z.enum(["quick", "standard", "thorough"]).optional(),
  seed: z.int().min(0).max(SEED_MAX).optional(),
  segmentSource: z.enum(["seeds", "library", "user"]).optional(),
  libraryShares: LibrarySharesSchema.optional(),
  userSegments: UserSegmentsSchema.optional(),
  fromWorldId: z.uuid().optional(),
  reuseSpec: z.boolean().optional(),
  spec: z.unknown().optional(),
});
export type CreateWorldBody = z.infer<typeof CreateWorldBody>;

export const UpdateWorldSpecBody = z.strictObject({ spec: z.unknown() });

export const WorldQuery = z.object({
  segment: z.string().max(12).optional(),
  tier: z.union([ActivityTierEnum, InfluenceTierEnum]).optional(),
  q: z.string().trim().min(1).max(60).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: LimitParam,
  agent: z.uuid().optional(),
  includePrompt: z.enum(["0", "1"]).optional(),
});
export type WorldQuery = z.infer<typeof WorldQuery>;
