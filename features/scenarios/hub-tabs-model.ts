export const HUB_TABS = [
  "overview",
  "knowledge",
  "world",
  "runs",
  "reports",
  "interviews",
] as const;
export type HubTab = (typeof HUB_TABS)[number];

export const HUB_TAB_LABEL: Readonly<Record<HubTab, string>> = {
  overview: "Overview",
  knowledge: "Knowledge",
  world: "World",
  runs: "Runs",
  reports: "Reports",
  interviews: "Interviews",
};

/** `?tab=` value → a known tab; anything else is Overview. */
export function tabFromParam(value: string | string[] | undefined): HubTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return HUB_TABS.find((tab) => tab === raw) ?? "overview";
}
