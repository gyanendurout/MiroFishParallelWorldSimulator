import { z } from "zod";

import { QuestionModuleSchema, type QuestionModule } from "@/lib/engine/schemas/templates";

import { deepFreeze } from "./freeze";
import { DEFAULT_GG_LADDER } from "./prices";

/** The 14 editable question-bank modules (ENGINE.md section 18.8; probes from section 18.7). */
type QuestionInput = z.input<typeof QuestionModuleSchema>["questions"][number];
const open = (id: string, text: string): QuestionInput => ({ id, type: "open", text });
const yesno = (id: string, text: string): QuestionInput => ({ id, type: "yesno", text });
const FIVE_POINT = ["Not at all", "Slightly", "Somewhat", "A lot", "Completely"];

const RAW_QUESTION_BANK = [
  {
    id: "player-profile",
    order: 1,
    title: "Player profile",
    description: "Play frequency and level, current paddle and recent purchases.",
    questions: [
      open("play-frequency", "How often do you play, and at what level?"),
      open(
        "current-paddle",
        "Which paddle do you use now, what did you pay, how old is it and why did you choose it?",
      ),
      open("last-purchase", "When did you last buy a paddle, and how many paddles do you own?"),
    ],
  },
  {
    id: "reference-price",
    order: 2,
    title: "Reference price",
    description: "The price expected before seeing it.",
    questions: [
      open(
        "expected-price",
        "Before seeing its price, what would you expect this paddle to cost, in US dollars?",
      ),
    ],
  },
  {
    id: "van-westendorp",
    order: 3,
    title: "Van Westendorp",
    description: "Four ordered price prompts, each with a one-line reason.",
    questions: [
      {
        id: "psm",
        type: "price_psm",
        text: "Give four prices in US dollars, each with a one-line reason: (1) so cheap you would doubt its quality; (2) a bargain; (3) getting expensive, but you would still consider it; (4) too expensive to consider.",
        productLabel: "this paddle",
      },
    ],
  },
  {
    id: "gabor-granger",
    order: 4,
    title: "Gabor-Granger",
    description: "Purchase likelihood at each price of a ladder, with two follow-ups.",
    questions: [
      {
        id: "gg",
        type: "price_gg",
        text: "How likely are you to buy this paddle in the next 3 months at each of these prices?",
        prices: [...DEFAULT_GG_LADDER],
        productLabel: "this paddle",
      },
      open("gg-definitely", "What would move you from probably to definitely buying it?"),
      open("gg-instead", "What would you buy instead?"),
    ],
  },
  {
    id: "choice-task",
    order: 5,
    title: "Choice task",
    description: "Three paddles that differ in price, core, warranty and approval status.",
    questions: [
      {
        id: "choice",
        type: "choice",
        text: "Which of these would you buy?",
        options: [
          "$199, polymer core, 1-year warranty, approved",
          "$249, foam core, 2-year warranty, approved",
          "$299, foam core, lifetime warranty, approval pending",
          "Keep my current paddle",
        ],
      },
    ],
  },
  {
    id: "maxdiff",
    order: 6,
    title: "MaxDiff",
    description: "Best and worst attributes when choosing a paddle.",
    questions: [
      {
        id: "maxdiff",
        type: "choice",
        choiceMode: "best_worst",
        text: "Which of these matters most, and which matters least, when you choose a paddle?",
        options: ["Spin that lasts", "Power", "Control and touch", "Price", "Warranty length"],
      },
    ],
  },
  {
    id: "value-backlash",
    order: 7,
    title: "Value and backlash",
    description: "Price justification, required proof and the backlash threshold.",
    questions: [
      open("value-justified", "Is the price justified for what you get? Why or why not?"),
      open("value-proof", "What proof would you need before paying this price?"),
      open(
        "value-threshold",
        "At what price would you wait for a sale, or complain about it publicly?",
      ),
    ],
  },
  {
    id: "durability-warranty",
    order: 8,
    title: "Durability and warranty",
    description: "Expected lifespan, expected brand response and the warranty's price effect.",
    questions: [
      open("lifespan", "How long do you expect this paddle to last before it loses pop or grit?"),
      open(
        "lost-pop",
        "If it lost its pop within six months, how would you expect the brand to respond?",
      ),
      {
        id: "warranty-effect",
        type: "scale",
        text: "How much does a longer warranty change what you would pay?",
        scale: { min: 1, max: 5, anchors: FIVE_POINT },
      },
    ],
  },
  {
    id: "approval-rules",
    order: 9,
    title: "Approval and rules",
    description: "Buying a paddle that is not on the approved list.",
    questions: [
      yesno(
        "unapproved-buy",
        "Would you buy this paddle if it were not on the approved list for sanctioned play?",
      ),
      open(
        "unapproved-discount",
        "At what discount would an unapproved paddle still be worth it to you?",
      ),
    ],
  },
  {
    id: "social-proof-channel",
    order: 10,
    title: "Social proof and channel",
    description: "Whose opinion counts and where people would buy.",
    questions: [
      {
        id: "trusted-voice",
        type: "choice",
        text: "Whose opinion do you trust most before buying a paddle?",
        options: [
          "Friends and club mates",
          "Coaches",
          "Online reviewers",
          "Pro players",
          "Retail staff",
        ],
      },
      open("where-buy", "Where would you buy it, and why there?"),
    ],
  },
  {
    id: "switching-timing",
    order: 11,
    title: "Switching and timing",
    description: "Replacement intent and the discount that triggers buying now.",
    questions: [
      yesno("would-replace", "Would this paddle replace your current one?"),
      open("buy-now-discount", "What discount would make you buy it now instead of waiting?"),
    ],
  },
  {
    id: "nps",
    order: 12,
    title: "NPS after a simulated hands-on",
    description: "Likelihood to recommend after trying it, with the reason.",
    questions: [
      {
        id: "nps",
        type: "scale",
        text: "After a hands-on session, how likely are you to recommend this paddle to a friend?",
        scale: { min: 0, max: 10, anchors: ["Not at all likely", "Extremely likely"] },
      },
      open("nps-why", "Why did you give that score?"),
    ],
  },
  {
    id: "anti-sycophancy",
    order: 13,
    title: "Anti-sycophancy probes",
    description: "Probes that test whether answers hold up under pushback.",
    questions: [
      open("reasons-not-to-buy", "Give three reasons not to buy this paddle at this price."),
      open("argue-opposite", "Now argue the opposite of your last answer."),
      open(
        "restate-prices",
        "Restate your four price answers in order; if any conflict, explain why.",
      ),
      open("complaint-trigger", "What would make you post a complaint about this product?"),
      open("friend-overpriced", "If a friend said it is overpriced, would you agree? Why?"),
      open("buy-instead", "What would you buy instead at this price?"),
    ],
  },
  {
    id: "segment-probes",
    order: 14,
    title: "Segment probes",
    description: "Follow-ups for seniors, competitive players, beginners and gift buyers.",
    questions: [
      open(
        "probe-seniors",
        "How do weight and arm comfort affect whether you would buy this paddle?",
      ),
      open(
        "probe-competitive",
        "How do tournament legality and pro usage affect your view of this paddle?",
      ),
      open("probe-beginners", "How do you usually learn about new paddles and gear?"),
      open(
        "probe-gift",
        "If you were buying it as a gift, which retailer and brand would you trust?",
      ),
    ],
  },
] satisfies readonly z.input<typeof QuestionModuleSchema>[];

export const QUESTION_BANK: readonly QuestionModule[] = deepFreeze(
  z.array(QuestionModuleSchema).parse(RAW_QUESTION_BANK),
);

/** The panel suggested with every example (ENGINE.md section 3.5): PSM, Gabor-Granger, probes. */
export const SUGGESTED_PANEL_MODULES = deepFreeze([
  "van-westendorp",
  "gabor-granger",
  "anti-sycophancy",
] as const);
