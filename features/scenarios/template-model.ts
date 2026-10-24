import {
  AwardIcon,
  MegaphoneIcon,
  PencilRulerIcon,
  ScaleIcon,
  SirenIcon,
  SwordsIcon,
  TagIcon,
  type LucideIcon,
} from "lucide-react";

import type { ScenarioTemplateDef } from "@/lib/templates";

export type TemplateCardModel = Readonly<{
  id: string;
  label: string;
  questionShape: string;
  events: readonly string[];
}>;

export const TEMPLATE_ICONS: Readonly<Record<string, LucideIcon>> = {
  launch_pricing: TagIcon,
  message_test: MegaphoneIcon,
  pr_crisis: SirenIcon,
  competitor_move: SwordsIcon,
  policy_change: ScaleIcon,
  sponsorship: AwardIcon,
  custom: PencilRulerIcon,
};

export function eventChips(
  events: readonly { readonly day: number; readonly title: string }[],
): string[] {
  return events.map((event) => `D${event.day} ${event.title}`);
}

/** The only place that knows Lane A's template field names (C6). */
export function toTemplateCardModels(
  templates: readonly ScenarioTemplateDef[],
): TemplateCardModel[] {
  return templates.map((template) => ({
    id: template.id,
    label: template.label,
    questionShape: template.questionShape,
    events: eventChips(template.defaultEvents),
  }));
}

/** The template's display label, or its id when the template is unknown. */
export function templateLabel(templates: readonly TemplateCardModel[], id: string): string {
  return templates.find((template) => template.id === id)?.label ?? id;
}
