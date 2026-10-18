import { z } from "zod";

import type { ScenarioTemplate } from "@/lib/engine/schemas/enums";
import { ScenarioSettingsSchema, type ScenarioSettings } from "@/lib/engine/schemas/scenario";
import {
  ScenarioTemplateDefSchema,
  type DefaultRunEventInput,
  type ScenarioTemplateDef,
} from "@/lib/engine/schemas/templates";

import { deepFreeze } from "./freeze";

/**
 * The seven scenario templates (ENGINE.md section 3.3, REQUIREMENTS.md FR-SCN-02). Event times are on
 * the launch-week schedule. Content placeholders: `{{subject}}` (the population spec's subject name)
 * and the template's world variables (`{{price}}`, `{{message}}`, `{{response}}`, `{{athlete}}`).
 */
const community = (slug: string, name: string, description: string, topicTags: string[]) => ({
  slug,
  name,
  description,
  topicTags,
});

export const TEMPLATE_COMMUNITIES = deepFreeze({
  "general-chat": community(
    "general-chat",
    "General chat",
    "Everyday talk about the sport, clubs and play.",
    ["general", "rec-play"],
  ),
  "gear-talk": community("gear-talk", "Gear talk", "Paddles, specs, reviews and comparisons.", [
    "gear",
    "reviews",
    "tech-specs",
  ]),
  deals: community("deals", "Deals", "Discounts, price drops and where to buy.", [
    "deals",
    "value",
    "retail",
  ]),
  "brand-talk": community(
    "brand-talk",
    "Brand talk",
    "Opinions about brands and their campaigns.",
    ["brands", "marketing"],
  ),
  news: community("news", "News", "Industry news, coverage and announcements.", ["news", "media"]),
  complaints: community(
    "complaints",
    "Complaints",
    "Problems, returns, warranty claims and frustrations.",
    ["complaints", "warranty", "durability"],
  ),
  "rules-and-approvals": community(
    "rules-and-approvals",
    "Rules and approvals",
    "Equipment rules, approved lists and certification.",
    ["approval-rules", "tournaments"],
  ),
  "pro-scene": community("pro-scene", "Pro scene", "Pro players, sponsorships and tournaments.", [
    "pro-scene",
    "tournaments",
    "athletes",
  ]),
  "topic-talk": community("topic-talk", "Topic talk", "Discussion of the scenario's topic.", [
    "topic",
  ]),
  "off-topic": community("off-topic", "Off-topic", "Everything else.", ["off-topic"]),
} as const);
type CommunitySlug = keyof typeof TEMPLATE_COMMUNITIES;
const communities = (...slugs: CommunitySlug[]) => slugs.map((slug) => TEMPLATE_COMMUNITIES[slug]);

type EventAuthor = Pick<
  DefaultRunEventInput,
  "authorKind" | "authorRole" | "actorRole" | "authorLabel"
>;
type EventBody = Omit<DefaultRunEventInput, "day" | "time" | keyof EventAuthor>;

export const EVENT_AUTHORS = deepFreeze({
  brand: { authorKind: "brand", authorRole: "brand", actorRole: "brand", authorLabel: "Brand" },
  media: {
    authorKind: "media",
    authorRole: "narrator",
    actorRole: "media",
    authorLabel: "Courtside News",
  },
  competitor: {
    authorKind: "competitor",
    authorRole: "competitor",
    actorRole: "competitor",
    authorLabel: "A competitor",
  },
  governingBody: {
    authorKind: "named_actor",
    authorRole: "narrator",
    actorRole: "governing_body",
    authorLabel: "Governing body",
  },
  athlete: {
    authorKind: "named_actor",
    authorRole: "influencer",
    actorRole: "athlete",
    authorLabel: "Sponsored athlete",
  },
  reviewer: {
    authorKind: "named_actor",
    authorRole: "influencer",
    actorRole: "reviewer",
    authorLabel: "Paddle reviewer",
  },
  forumRegular: {
    authorKind: "named_actor",
    authorRole: "influencer",
    actorRole: "forum_regular",
    authorLabel: "Forum regular",
  },
  customerService: {
    authorKind: "named_actor",
    authorRole: "brand",
    actorRole: "customer_service",
    authorLabel: "Brand customer service",
  },
} as const satisfies Readonly<Record<string, EventAuthor>>);

/** A template event at `time` (default 09:00) on `day`, voiced by `author`. */
export const eventAt = (
  day: number,
  author: EventAuthor,
  body: EventBody,
  time = "09:00",
): DefaultRunEventInput => ({
  day,
  time,
  ...author,
  ...body,
});
const {
  brand: BRAND,
  media: MEDIA,
  competitor: COMPETITOR,
  governingBody: GOVERNING_BODY,
  athlete: ATHLETE,
} = EVENT_AUTHORS;
const at = (day: number, author: EventAuthor, body: EventBody) => eventAt(day, author, body);

const RAW_TEMPLATES = [
  {
    id: "launch_pricing",
    label: "Launch & pricing",
    questionShape: "How will X react to product P at price $Y?",
    description: "Launch a product and reveal its price; compare price points as variants.",
    defaultReportTemplate: "launch_pricing_memo",
    primaryMetric: "intentMean",
    reportEmphasis: ["intent", "price perception (PSM)", "objections"],
    defaultEvents: [
      at(1, BRAND, {
        platform: "feed",
        title: "Launch post",
        content: "Meet {{subject}}: available to order today.",
      }),
      at(3, BRAND, {
        platform: "feed",
        title: "Price reveal",
        content: "{{subject}} is available at ${{price}}.",
        setsVariables: ["price"],
      }),
      at(5, MEDIA, {
        platform: "forum",
        communitySlug: "gear-talk",
        title: "First reviews",
        content:
          "First hands-on reviews of {{subject}} are in. Early verdicts weigh performance against the ${{price}} price.",
      }),
    ],
    worldVariables: ["price"],
    defaultCommunities: communities("general-chat", "gear-talk", "deals"),
  },
  {
    id: "message_test",
    label: "Message / creative test",
    questionShape: "Which positioning lands better: A or B?",
    description: "Post one campaign message whose text differs per variant.",
    defaultReportTemplate: "concept_claims",
    primaryMetric: "sentimentMean",
    reportEmphasis: ["resonance by segment", "misreadings"],
    defaultEvents: [
      at(1, BRAND, {
        platform: "feed",
        title: "Campaign message",
        content: "{{message}}",
        setsVariables: ["message"],
      }),
    ],
    worldVariables: ["message"],
    defaultCommunities: communities("general-chat", "gear-talk", "brand-talk"),
  },
  {
    id: "pr_crisis",
    label: "PR / crisis response",
    questionShape: "If issue Z becomes public, how does sentiment evolve under response R?",
    description: "An issue becomes public; compare brand responses as variants.",
    defaultReportTemplate: "market_pulse",
    primaryMetric: "sentimentMean",
    reportEmphasis: ["sentiment trajectory", "trust recovery", "narratives"],
    defaultEvents: [
      at(1, MEDIA, {
        platform: "feed",
        title: "Leak / news",
        content:
          "Reports say {{subject}} is facing a problem that customers have started to notice.",
      }),
      at(2, BRAND, {
        platform: "feed",
        title: "Brand statement",
        content: "{{response}}",
        setsVariables: ["response"],
      }),
      at(3, MEDIA, {
        platform: "forum",
        communitySlug: "news",
        title: "Follow-up coverage",
        content:
          "Follow-up: how {{subject}} is handling the issue, and what customers are saying about the response.",
      }),
    ],
    worldVariables: ["response"],
    defaultCommunities: communities("general-chat", "news", "complaints"),
  },
  {
    id: "competitor_move",
    label: "Competitor move",
    questionShape: "What happens if competitor C launches or cuts price?",
    description: "A competitor acts first; compare our responses as variants.",
    defaultReportTemplate: "market_pulse",
    primaryMetric: "shareOfVoice.subject",
    reportEmphasis: ["share of voice", "switching intent"],
    defaultEvents: [
      at(1, COMPETITOR, {
        platform: "feed",
        title: "Competitor action",
        content: "A rival brand launched a new model and cut prices across its range this week.",
        aboutSubject: false,
      }),
      at(3, BRAND, {
        platform: "feed",
        title: "Our response",
        content: "{{response}}",
        setsVariables: ["response"],
      }),
    ],
    worldVariables: ["response"],
    defaultCommunities: communities("general-chat", "gear-talk", "deals"),
  },
  {
    id: "policy_change",
    label: "Policy / rule change",
    questionShape: "How does the community react to rule or approval change Q?",
    description: "A governing body announces and then clarifies a rule change.",
    defaultReportTemplate: "market_pulse",
    primaryMetric: "sentimentMean",
    reportEmphasis: ["compliance sentiment", "confusion risk"],
    defaultEvents: [
      at(1, GOVERNING_BODY, {
        platform: "forum",
        communitySlug: "rules-and-approvals",
        title: "Announcement",
        content: "Official announcement: {{subject}} takes effect for sanctioned play.",
      }),
      at(3, GOVERNING_BODY, {
        platform: "forum",
        communitySlug: "rules-and-approvals",
        title: "Clarification",
        content: "Clarification on {{subject}}: what changes, who it affects and from when.",
      }),
    ],
    worldVariables: [],
    defaultCommunities: communities("general-chat", "rules-and-approvals", "gear-talk"),
  },
  {
    id: "sponsorship",
    label: "Sponsorship / athlete",
    questionShape: "What is the impact of signing athlete A?",
    description: "Announce a sponsored athlete who then posts content.",
    defaultReportTemplate: "concept_claims",
    primaryMetric: "awarenessRate",
    reportEmphasis: ["awareness lift", "affinity by segment"],
    defaultEvents: [
      at(1, BRAND, {
        platform: "feed",
        title: "Announcement",
        content: "We are proud to welcome {{athlete}} to the {{subject}} team.",
        setsVariables: ["athlete"],
      }),
      at(2, ATHLETE, {
        platform: "feed",
        title: "Athlete content",
        content: "Training today with my new {{subject}} gear.",
      }),
      at(5, ATHLETE, {
        platform: "feed",
        title: "Athlete content",
        content: "Match day. Playing with {{subject}} again.",
      }),
    ],
    worldVariables: ["athlete"],
    defaultCommunities: communities("general-chat", "pro-scene", "gear-talk"),
  },
  {
    id: "custom",
    label: "Custom",
    questionShape: "Free-form question",
    description: "No default events; add your own.",
    defaultReportTemplate: "market_pulse",
    primaryMetric: "sentimentMean",
    reportEmphasis: ["general"],
    defaultEvents: [],
    worldVariables: [],
    defaultCommunities: communities("general-chat", "topic-talk", "off-topic"),
  },
] satisfies readonly z.input<typeof ScenarioTemplateDefSchema>[];

export const SCENARIO_TEMPLATES: readonly ScenarioTemplateDef[] = deepFreeze(
  z.array(ScenarioTemplateDefSchema).parse(RAW_TEMPLATES),
);

export function scenarioTemplate(id: ScenarioTemplate): ScenarioTemplateDef {
  const template = SCENARIO_TEMPLATES.find((t) => t.id === id);
  if (!template) throw new Error(`Unknown scenario template ${id}`);
  return template;
}

/** `scenarios.settings` defaults for a template (FR-SCN-02): its report template, 80 agents, standard preset. */
export function scenarioTemplateDefaults(id: ScenarioTemplate): ScenarioSettings {
  return ScenarioSettingsSchema.parse({
    defaultReportTemplate: scenarioTemplate(id).defaultReportTemplate,
  });
}
