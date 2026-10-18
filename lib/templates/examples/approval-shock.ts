import type { z } from "zod";

import type { ExampleScenarioSchema } from "@/lib/engine/schemas/templates";

import { deepFreeze } from "../freeze";
import { SUGGESTED_PANEL_MODULES } from "../question-bank";
import { EVENT_AUTHORS as A, eventAt } from "../scenario-templates";

import { GENERIC_COMPETITORS, KESTREL, MARKET_FACTS_SEED, dated } from "./shared";

/** Example 2 (ENGINE.md section 3.5): the best-seller is investigated, then delisted for sanctioned play. */
export const APPROVAL_SHOCK = deepFreeze({
  key: "ex2-delisting-shock",
  title: "Approval shock",
  question:
    "How do sentiment, replacement intent and switching respond if our best-seller is put under investigation and then delisted for sanctioned play?",
  template: "pr_crisis",
  subject: {
    name: "Kestrel Strike 14",
    kind: "product",
    aliases: ["Strike 14"],
    isPublic: true,
    company: KESTREL,
  },
  competitors: [...GENERIC_COMPETITORS],
  segmentMix: { COMP: 25, IMP: 25, REG: 25, NEW: 10, ENTH: 10, SENIOR: 5 },
  /** Legality-sensitive players react first to a delisting. */
  skeptic: { segmentId: "COMP", baselineSentiment: -0.1 },
  preset: "standard",
  variants: [
    {
      label: "Exchange programme",
      variables: {
        response: "We will exchange every Strike 14 for an approved Kestrel paddle at no cost.",
      },
    },
    {
      label: "Statement only",
      variables: {
        response: "We are working with the governing body and will share updates soon.",
      },
    },
  ],
  events: [
    eventAt(1, A.governingBody, {
      platform: "forum",
      communitySlug: "news",
      title: "Under investigation",
      content:
        "The Kestrel Strike 14 is under investigation for exceeding the PBCoR 0.43 power limit.",
    }),
    eventAt(2, A.governingBody, {
      platform: "forum",
      communitySlug: "news",
      title: "Delisting",
      content:
        "The Kestrel Strike 14 is removed from the approved list for sanctioned play, effective immediately.",
    }),
    eventAt(
      2,
      A.brand,
      {
        platform: "feed",
        title: "Brand response",
        content: "{{response}}",
        setsVariables: ["response"],
      },
      "15:00",
    ),
    eventAt(3, A.media, {
      platform: "feed",
      title: "Refund and class-action chatter",
      content:
        "Strike 14 owners are asking about refunds, and some are talking about a class action.",
    }),
    eventAt(4, A.forumRegular, {
      platform: "forum",
      communitySlug: "complaints",
      title: "Resale price drop",
      content: "Used Strike 14 paddles are now listed at half their old price.",
    }),
    eventAt(5, A.reviewer, {
      platform: "feed",
      title: "Replacement choices",
      content: "Need a Strike 14 replacement? These are the approved alternatives I would buy.",
    }),
  ],
  reportTemplate: "market_pulse",
  seeds: [
    MARKET_FACTS_SEED,
    {
      title: "Kestrel Strike 14 status notes",
      text: dated([
        "The Kestrel Strike 14 is Kestrel Paddle Co.'s best-selling paddle among competitive players.",
        "Some retail Strike 14 units have been reported to test above the PBCoR 0.43 power limit after break-in.",
        "The governing body can place a paddle under investigation and remove it from the approved list.",
        "Kestrel is weighing two responses: an exchange programme for affected paddles, or a statement only.",
      ]),
    },
  ],
  suggestedPanel: [...SUGGESTED_PANEL_MODULES],
} satisfies z.input<typeof ExampleScenarioSchema>);
