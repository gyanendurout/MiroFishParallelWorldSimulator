/**
 * Shared parts of the three example scenarios (ENGINE.md section 3.5): the subject brand is fictional
 * (Kestrel Paddle Co.) and competitors are described generically. Seeds are pasted-text documents of
 * dated facts.
 */
import { deepFreeze } from "../freeze";

export const AS_OF = "As of 2026-10-18:";

export const dated = (facts: readonly string[]): string =>
  facts.map((fact) => `${AS_OF} ${fact}`).join("\n");

export const MARKET_FACTS_SEED = deepFreeze({
  title: "Pickleball paddle market facts",
  text: dated([
    "US pickleball participation reached 24.3 million players in 2025, of whom 7.48 million are core players.",
    "Paddle price bands are entry (under $100), mid ($100-199), premium ($200-299) and elite ($300 and up).",
    "Flagship paddles cluster between $250 and $333.",
    "The governing body's power limit is PBCoR 0.43, in force since 2025-11-01.",
    "New paddle certifications from 2026-10-01 must stay under a spin limit of 2,100 RPM.",
    "Recurring sentiment drivers are power versus control, foam-core durability, grit wear, warranty service and price-value backlash.",
    "Competitors include a market-leading $300 flagship, a raw-carbon specialist brand and a value challenger brand.",
  ]),
} as const);

export const GENERIC_COMPETITORS = deepFreeze([
  { key: "leader-flagship", description: "a market-leading $300 flagship" },
  { key: "carbon-specialist", description: "a raw-carbon specialist brand" },
  { key: "value-challenger", description: "a value challenger brand" },
] as const);

export const KESTREL = "Kestrel Paddle Co.";
