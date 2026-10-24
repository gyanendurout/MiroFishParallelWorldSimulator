export type InterviewTab = "chat" | "panel";
export type InterviewParams = Readonly<{
  tab: InterviewTab;
  replica: number;
  agent: string | null;
  interview: string | null;
  panel: string | null;
}>;
type RawParams = Readonly<Record<string, string | string[] | undefined>>;

const MAX_REPLICA_INDEX = 6;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;
const idOf = (value: string | undefined): string | null =>
  value !== undefined && ID_PATTERN.test(value) ? value : null;

/** PD-24: URL as state. Unknown or out-of-range values fall back to the defaults (chat, replica 0). */
export function parseParams(raw: RawParams, replicaCount: number): InterviewParams {
  const replica = Number(first(raw.replica));
  const inRange = Number.isInteger(replica) && replica >= 0 && replica < Math.min(replicaCount, MAX_REPLICA_INDEX + 1);
  return {
    tab: first(raw.tab) === "panel" ? "panel" : "chat",
    replica: inRange ? replica : 0,
    agent: idOf(first(raw.agent)),
    interview: idOf(first(raw.interview)),
    panel: idOf(first(raw.panel)),
  };
}

/** The interview page URL for `params`; ids that are not set stay out of the query. */
export function interviewHref(groupId: string, params: InterviewParams): string {
  const query = new URLSearchParams({ tab: params.tab, replica: String(params.replica) });
  if (params.tab === "chat") {
    if (params.agent) query.set("agent", params.agent);
    if (params.interview) query.set("interview", params.interview);
  } else if (params.panel) {
    query.set("panel", params.panel);
  }
  return `/runs/${groupId}/interview?${query.toString()}`;
}
