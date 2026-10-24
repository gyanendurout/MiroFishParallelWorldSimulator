import { z } from "zod";

import { API_LIMITS } from "@/lib/config/limits";
import { EntityTypeEnum } from "@/lib/engine/schemas";

const TYPES_PARAM_MAX = 200;

/** R9 query: `types` is a comma list of entity types; `limit` ≤ GRAPH_NODE_LIMIT (default too). */
export const GraphQuery = z.object({
  types: z
    .string()
    .max(TYPES_PARAM_MAX)
    .optional()
    .transform((value) =>
      value
        ?.split(",")
        .map((type) => type.trim())
        .filter(Boolean),
    )
    .pipe(z.array(EntityTypeEnum).optional()),
  minSalience: z.coerce.number().min(0).max(1).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(API_LIMITS.GRAPH_NODE_LIMIT)
    .default(API_LIMITS.GRAPH_NODE_LIMIT),
});
export type GraphQuery = z.output<typeof GraphQuery>;
