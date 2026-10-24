/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5): deterministic posts and log lines for the run page.
 * Ids start with `fx-` (PD-16).
 */
import type { JobEventDto, PostDto, RoundWindowDto } from "./contract-stub";

const MINUTES_PER_DAY = 1440;
const NAMES = ["Dana Ruiz", "Lee Park", "Sam Okafor", "Priya Nair", "Marcus Bell", "Ines Costa", "Tomás Ito", "Hana Lindqvist", "Jo Reyes", "Wen Park"];
const SEGMENTS = ["club", "rec", "value", "pros"] as const;
const BODIES = [
  "Hit with the Kestrel Apex Foam for two hours. The pop is real, but $219 is a lot when my current paddle still works.",
  "Honestly the spin numbers look great on paper. Waiting for a proper review before I spend anything.",
  "Anyone else notice the edge guard feels thinner than the old model? Not sure it survives a season of tournaments.",
  "Our club ordered four for the ladder league. Early impressions from the group are positive, mostly about control.",
  "$219 puts it above everything else in my price range. I will stay with what I have until a deal shows up.",
  "Switched last week and my third-shot drops are way softer. Worth it if you play three or more times a week.",
  "The foam core is the story. Everything else is the same shape as last year.",
  "Tried a demo at the courts. Great pop, a little loud. Neutral on the price.",
];
const TITLES = ["Kestrel Apex Foam: worth $219?", "Foam core durability after a month", "Price vs. my current paddle"];
const COMMUNITIES = ["gear-talk", "club-life", "deals"];
const EVENT_ROUNDS = [3, 7, 12] as const;

const sentimentFor = (i: number): number => Math.round((((i * 37) % 21) - 8) * 5) / 100;
const hash = (n: number): number => (n * 2654435761) % 1000;

type Built = { posts: PostDto[]; nextSeq: number };

function simLabelOf(minute: number): string {
  const day = Math.floor(minute / MINUTES_PER_DAY) + 1;
  const ofDay = minute % MINUTES_PER_DAY;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Day ${day} · ${pad(Math.floor(ofDay / 60))}:${pad(ofDay % 60)}`;
}

function author(i: number): PostDto["author"] {
  const name = NAMES[i % NAMES.length] ?? "Dana Ruiz";
  const handle = name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 10) + i;
  return { agentId: `fx-agt-${i}`, name, handle, segmentId: SEGMENTS[i % SEGMENTS.length] ?? "club", actorRole: null, influenceTier: i % 7 === 0 ? "macro" : "nano" };
}

function basePost(seq: number, round: number, minute: number, runId: string): Omit<PostDto, "platform" | "kind" | "content" | "author"> {
  return {
    id: `fx-post-${runId}-${seq}`,
    seq,
    round,
    simMinute: minute,
    simLabel: simLabelOf(minute),
    communitySlug: null,
    title: null,
    parentPostId: null,
    rootPostId: null,
    quotedPostId: null,
    quoted: null,
    sentiment: sentimentFor(seq),
    topics: ["price", "foam core"],
    mentionsSubject: seq % 3 !== 0,
    brandMentions: [],
    counts: { likes: hash(seq) % 40, replies: seq % 5, reposts: seq % 4, quotes: seq % 3, exposures: 200 + hash(seq) },
    engagement: hash(seq) / 100,
    runEventId: null,
  };
}

function roundPosts(window: RoundWindowDto, startSeq: number, runId: string, eventTitles: ReadonlyMap<number, string>): Built {
  const posts: PostDto[] = [];
  let seq = startSeq;
  const at = (offset: number) => window.startMinute + Math.min(window.hours * 60 - 1, offset);
  const eventTitle = eventTitles.get(window.round);
  if (eventTitle) {
    posts.push({
      ...basePost(seq, window.round, at(5), runId),
      id: `fx-post-${runId}-${seq}`,
      platform: "feed",
      kind: "event",
      content: `${eventTitle}: the brand announces it and the first reactions start landing.`,
      author: { label: "Kestrel Sports" },
      runEventId: `fx-evt-${window.round}`,
      sentiment: 0.2,
    });
    seq += 1;
  }
  for (let k = 0; k < 4; k += 1) {
    const i = window.round * 5 + k;
    const content = BODIES[i % BODIES.length] ?? "";
    const quoted = k === 3 && seq > startSeq ? posts.at(-1) : undefined;
    posts.push({
      ...basePost(seq, window.round, at(20 + k * 45), runId),
      platform: "feed",
      kind: quoted ? "quote" : "post",
      content,
      author: author(i),
      quotedPostId: quoted?.id ?? null,
      quoted: quoted && "handle" in quoted.author ? { id: quoted.id, seq: quoted.seq, handle: quoted.author.handle, excerpt: quoted.content.slice(0, 120) } : null,
    });
    seq += 1;
  }
  const rootSeq = seq;
  const rootId = `fx-post-${runId}-${rootSeq}`;
  posts.push({
    ...basePost(rootSeq, window.round, at(90), runId),
    platform: "forum",
    kind: "post",
    communitySlug: COMMUNITIES[window.round % COMMUNITIES.length] ?? "gear-talk",
    title: TITLES[window.round % TITLES.length] ?? "Thread",
    content: `${BODIES[(window.round + 2) % BODIES.length] ?? ""} ${BODIES[(window.round + 5) % BODIES.length] ?? ""} More detail below: the paddle weighs a little over eight ounces and the foam core is the main change this season.`,
    author: author(window.round + 11),
  });
  seq += 1;
  let parent = rootId;
  for (let depth = 0; depth < 4; depth += 1) {
    const id = `fx-post-${runId}-${seq}`;
    posts.push({
      ...basePost(seq, window.round, at(100 + depth * 12), runId),
      platform: "forum",
      kind: "reply",
      communitySlug: COMMUNITIES[window.round % COMMUNITIES.length] ?? "gear-talk",
      content: BODIES[(window.round + depth) % BODIES.length] ?? "",
      author: author(window.round + 20 + depth),
      parentPostId: parent,
      rootPostId: rootId,
    });
    parent = id;
    seq += 1;
  }
  return { posts, nextSeq: seq };
}

/** Posts for rounds 1…`upTo`, newest last in generation order (callers sort by seq). */
export function fixturePosts(runId: string, rounds: readonly RoundWindowDto[], upTo: number, events: readonly { round: number; title: string }[]): PostDto[] {
  const titles = new Map(events.map((event) => [event.round, event.title]));
  const all: PostDto[] = [];
  let seq = 1;
  for (const window of rounds.filter((w) => w.round <= upTo)) {
    const built = roundPosts(window, seq, runId, titles);
    all.push(...built.posts);
    seq = built.nextSeq;
  }
  return all;
}

export const FIXTURE_EVENT_ROUNDS = EVENT_ROUNDS;

const LOG_CODES = ["step.completed", "round.started", "round.settled"] as const;

/** 40 log lines: info, 2 warnings, 1 error when `withError`. */
export function fixtureLogs(runId: string, atRound: number, withError: boolean): JobEventDto[] {
  return Array.from({ length: 40 }, (_, i) => {
    const seq = i + 1;
    const round = Math.max(1, Math.min(atRound, Math.floor(i / 3) + 1));
    const level: JobEventDto["level"] = i === 11 || i === 26 ? "warn" : withError && i === 39 ? "error" : "info";
    const message =
      level === "warn"
        ? "LLM answer repaired: clamped intent to the allowed range"
        : level === "error"
          ? "Agent step failed after 2 retries: upstream timeout"
          : `Round ${round} batch ${(i % 3) + 1} finished in ${900 + hash(i)} ms`;
    return {
      seq,
      at: `2026-10-18T14:${String(10 + Math.floor(i / 2)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}Z`,
      level,
      code: level === "info" ? (LOG_CODES[i % LOG_CODES.length] ?? "step.completed") : `${level}.${runId.slice(-2)}`,
      message,
      stepId: `round-${String(round).padStart(2, "0")}-batch-${String((i % 3) + 1).padStart(2, "0")}`,
      data: { runId, attempt: 1, ms: 900 + hash(i) },
    };
  });
}
