import type { z } from "zod";

import type { ExampleScenarioSchema } from "@/lib/engine/schemas/templates";

import { deepFreeze } from "../freeze";
import { SUGGESTED_PANEL_MODULES } from "../question-bank";
import { EVENT_AUTHORS as A, eventAt } from "../scenario-templates";

import { GENERIC_COMPETITORS, KESTREL, MARKET_FACTS_SEED, dated } from "./shared";

/** Example 3 (ENGINE.md section 3.5): a $99-$179 direct-to-consumer paddle while incumbents discount. */
export const VALUE_CHALLENGER = deepFreeze({
  key: "ex3-value-challenger",
  title: "Value challenger",
  question:
    "Does a $99-$179 direct-to-consumer paddle with a strong warranty win share while incumbents discount, and where are the price cliffs?",
  template: "launch_pricing",
  subject: {
    name: "Kestrel Value V4",
    kind: "product",
    aliases: ["Value V4", "V4"],
    isPublic: false,
    company: KESTREL,
  },
  competitors: [...GENERIC_COMPETITORS],
  segmentMix: { NEW: 18, REG: 30, IMP: 20, COMP: 6, ENTH: 8, SENIOR: 6, VALUE: 10, GIFT: 2 },
  preset: "standard",
  variants: [
    { label: "$99 (baseline)", variables: { price: 99 } },
    { label: "$129", variables: { price: 129 } },
    { label: "$159", variables: { price: 159 } },
    { label: "$179", variables: { price: 179 } },
  ],
  events: [
    eventAt(1, A.brand, {
      platform: "feed",
      title: "Launch",
      content: "Kestrel Value V4: a lifetime warranty, sold direct to you at ${{price}}.",
      setsVariables: ["price"],
    }),
    eventAt(2, A.competitor, {
      platform: "feed",
      title: "Incumbent promotion",
      content: "Our best-selling paddle is now $40 off for a limited time.",
      aboutSubject: false,
    }),
    eventAt(3, A.reviewer, {
      platform: "forum",
      communitySlug: "gear-talk",
      title: "Best-value roundup",
      content: "My best-value paddle roundup: where the Kestrel Value V4 lands at ${{price}}.",
    }),
    eventAt(5, A.forumRegular, {
      platform: "forum",
      communitySlug: "general-chat",
      title: "Customer-service incident",
      content: "Kestrel support took ten days to answer my V4 warranty question.",
    }),
    eventAt(6, A.forumRegular, {
      platform: "forum",
      communitySlug: "deals",
      title: "Counterfeit question",
      content:
        "Is there a way to verify a V4 serial number? I am seeing suspiciously cheap listings.",
    }),
  ],
  reportTemplate: "launch_pricing_memo",
  seeds: [
    MARKET_FACTS_SEED,
    {
      title: "Kestrel Value V4 launch brief",
      text: dated([
        "Kestrel Value V4 is a direct-to-consumer paddle from Kestrel Paddle Co. (fictional), priced between $99 and $179.",
        "The V4 carries a lifetime warranty with online serial-number verification.",
        "Incumbent brands usually answer new value entrants with time-limited discounts.",
        "Kestrel is testing prices of $99, $129, $159 and $179.",
      ]),
    },
  ],
  suggestedPanel: [...SUGGESTED_PANEL_MODULES],
} satisfies z.input<typeof ExampleScenarioSchema>);
