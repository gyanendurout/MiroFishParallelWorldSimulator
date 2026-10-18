import { z } from "zod";

import { ExampleScenarioSchema, type ExampleScenario } from "@/lib/engine/schemas/templates";

import { deepFreeze } from "../freeze";

import { APPROVAL_SHOCK } from "./approval-shock";
import { PREMIUM_PRICE_LADDER } from "./premium-price-ladder";
import { VALUE_CHALLENGER } from "./value-challenger";

/** The three built-in examples in display order; loading is idempotent by `key` (FR-EX-05). */
export const EXAMPLES: readonly ExampleScenario[] = deepFreeze(
  z.array(ExampleScenarioSchema).parse([PREMIUM_PRICE_LADDER, APPROVAL_SHOCK, VALUE_CHALLENGER]),
);

export function exampleByKey(key: string): ExampleScenario | undefined {
  return EXAMPLES.find((example) => example.key === key);
}
