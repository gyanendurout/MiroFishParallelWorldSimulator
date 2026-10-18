import { describe, expect, it } from "vitest";
import { z } from "zod";

import { LLM_PURPOSES } from "./enums";
import { LLM_SCHEMAS } from "./llm";

/** JSON-schema keywords Anthropic structured outputs reject (ENGINE.md section 0.3). */
const FORBIDDEN = [
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "pattern",
  "format",
  "propertyNames",
];

type JsonNode = Record<string, unknown>;

function walk(node: unknown, visit: (n: JsonNode) => void): void {
  if (Array.isArray(node)) node.forEach((child) => walk(child, visit));
  else if (node && typeof node === "object") {
    visit(node as JsonNode);
    Object.values(node).forEach((child) => walk(child, visit));
  }
}

const isNullable = (n: JsonNode): boolean =>
  (Array.isArray(n.type) && n.type.includes("null")) ||
  (Array.isArray(n.anyOf) && n.anyOf.some((x) => (x as JsonNode).type === "null"));

describe.each(Object.entries(LLM_SCHEMAS))("wire schema for %s", (_purpose, schema) => {
  const json = z.toJSONSchema(schema);

  it("uses no numeric, length, count or pattern constraints", () => {
    const found: string[] = [];
    walk(json, (n) => FORBIDDEN.filter((key) => key in n).forEach((key) => found.push(key)));
    expect(found).toEqual([]);
  });

  it("requires every property and never uses records", () => {
    walk(json, (n) => {
      if (n.type !== "object") return;
      expect(Object.keys((n.properties as JsonNode | undefined) ?? {}).toSorted()).toEqual(
        [...((n.required as string[] | undefined) ?? [])].toSorted(),
      );
      expect(n.additionalProperties).toBe(false);
    });
  });

  it("has at most 16 nullable fields", () => {
    let nullable = 0;
    walk(json, (n) => {
      if (isNullable(n)) nullable += 1;
    });
    expect(nullable).toBeLessThanOrEqual(16);
  });
});

describe("LLM_SCHEMAS", () => {
  it("has a wire schema for every structured purpose (interview_chat is streamed text)", () => {
    expect(Object.keys(LLM_SCHEMAS).toSorted()).toEqual(
      LLM_PURPOSES.filter((purpose) => purpose !== "interview_chat").toSorted(),
    );
  });
});
