import type { z } from "zod";

import type { ExampleScenarioSchema } from "@/lib/engine/schemas/templates";

import { deepFreeze } from "../freeze";
import { SUGGESTED_PANEL_MODULES } from "../question-bank";
import { EVENT_AUTHORS as A, eventAt } from "../scenario-templates";

import { GENERIC_COMPETITORS, KESTREL, MARKET_FACTS_SEED, dated } from "./shared";

/** Example 1 (ENGINE.md section 3.5): a $300+ flagship against value challengers. */
export const PREMIUM_PRICE_LADDER = deepFreeze({
  key: "ex1-premium-ladder",
  title: "Premium price ladder",
  question:
    "Is a $300+ price supportable for our new foam-core flagship against value challengers?",
  template: "launch_pricing",
  subject: {
    name: "Kestrel Apex Foam",
    kind: "product",
    aliases: ["Apex Foam", "Kestrel Apex"],
    isPublic: false,
    company: KESTREL,
  },
  competitors: [...GENERIC_COMPETITORS],
  segmentMix: { NEW: 10, REG: 20, IMP: 25, COMP: 18, ENTH: 10, SENIOR: 7, VALUE: 7, GIFT: 3 },
  preset: "standard",
  variants: [
    { label: "$199 (baseline)", variables: { price: 199 } },
    { label: "$249", variables: { price: 249 } },
    { label: "$299", variables: { price: 299 } },
    { label: "$333", variables: { price: 333 } },
  ],
  events: [
    eventAt(1, A.brand, {
      platform: "feed",
      title: "Launch",
      content: "The Kestrel Apex Foam is here: foam-core power and control at ${{price}}.",
      setsVariables: ["price"],
    }),
    eventAt(2, A.reviewer, {
      platform: "forum",
      communitySlug: "gear-talk",
      title: "Reviewer verdicts",
      content:
        "Hands-on verdicts on the Kestrel Apex Foam: strong pop and spin, but is ${{price}} justified?",
    }),
    eventAt(4, A.forumRegular, {
      platform: "forum",
      communitySlug: "gear-talk",
      title: "Durability complaints",
      content: "Several players say their Apex Foam lost its pop after a few weeks. Anyone else?",
    }),
    eventAt(5, A.competitor, {
      platform: "feed",
      title: "Competitor discount",
      content: "Our flagship is 20% off this week only.",
      aboutSubject: false,
    }),
    eventAt(6, A.customerService, {
      platform: "forum",
      communitySlug: "general-chat",
      title: "Warranty-claim friction",
      content:
        "We are reviewing Apex Foam warranty claims; replacements may take up to three weeks.",
    }),
  ],
  reportTemplate: "launch_pricing_memo",
  seeds: [
    MARKET_FACTS_SEED,
    {
      title: "Kestrel Apex Foam product brief",
      text: dated([
        "Kestrel Paddle Co. (fictional) is launching the Kestrel Apex Foam, a foam-core flagship paddle.",
        "The Apex Foam is certified under the PBCoR 0.43 power limit and the 2,100 RPM spin limit.",
        "Kestrel is considering launch prices of $199, $249, $299 and $333.",
        "The paddle ships with a two-year warranty against delamination and loss of pop.",
        "Kestrel seeded 40 hands-on units with reviewers and club coaches before launch.",
      ]),
    },
  ],
  suggestedPanel: [...SUGGESTED_PANEL_MODULES],
} satisfies z.input<typeof ExampleScenarioSchema>);
