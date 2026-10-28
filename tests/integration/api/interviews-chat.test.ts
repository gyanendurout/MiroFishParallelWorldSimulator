import { count, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { GET as getInterview } from "@/app/api/interviews/[id]/route";
import { POST } from "@/app/api/interviews/route";
import { POST as createRunGroupRoute } from "@/app/api/run-groups/route";
import { GET as getWorld } from "@/app/api/worlds/[id]/route";
import type { WorldPageDto } from "@/features/worlds/queries";
import { getDb } from "@/lib/db/client";
import { getRepositories } from "@/lib/db/repositories";
import { agentStates, posts } from "@/lib/db/schema";
import type { ChatInterviewDto } from "@/lib/engine/schemas/dto";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { TINY_RUN, finishedRunGroup } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";
import { sseParts, streamedText } from "../helpers/sse";

const seen = vi.hoisted(() => ({ signals: [] as (AbortSignal | undefined)[] }));
vi.mock("@/lib/engine", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/engine")>();
  return {
    ...original,
    answerInterview: (...args: Parameters<typeof original.answerInterview>) => {
      seen.signals.push(args[1].signal);
      return original.answerInterview(...args);
    },
  };
});

setupApiDatabase("all");
let fixture: Awaited<ReturnType<typeof finishedRunGroup>>;
let agentIds: readonly string[] = [];
beforeAll(async () => {
  fixture = await finishedRunGroup();
  const world = await call(getWorld, "", {
    params: { id: fixture.worldId },
    query: { limit: 2 },
  });
  agentIds = dataOf<WorldPageDto>(world).agents.items.map((agent) => agent.id);
});
const ask = (json: Record<string, unknown>) =>
  call(POST, "/api/interviews", {
    json: { runGroupId: fixture.runGroupId, agentId: agentIds[0], ...json },
  });
const interviewIdOf = (res: { headers: Headers }) => res.headers.get("x-pws-interview-id") ?? "";

async function runRowCounts(runId: string): Promise<readonly number[]> {
  const db = await getDb();
  const [states] = await db
    .select({ n: count() })
    .from(agentStates)
    .where(eq(agentStates.runId, runId));
  const [rows] = await db.select({ n: count() }).from(posts).where(eq(posts.runId, runId));
  return [states?.n ?? 0, rows?.n ?? 0];
}

describe("POST /api/interviews (R26)", () => {
  it("streams the answer as a UI message stream and stores both turns without touching run tables (FR-INT isolation)", async () => {
    const before = await runRowCounts(fixture.runId);
    const res = await ask({ message: "What do you think of the $219 price?" });
    expect([
      res.status,
      res.headers.get("content-type")?.includes("text/event-stream"),
      res.headers.get("cache-control"),
    ]).toEqual([200, true, "no-store"]);
    expect(interviewIdOf(res)).toMatch(/^[0-9a-f-]{36}$/);
    const parts = sseParts(res.text);
    expect(parts.map((part) => part.type)).toEqual(
      expect.arrayContaining(["text-start", "text-delta", "text-end"]),
    );
    expect(res.text.trimEnd().endsWith("data: [DONE]")).toBe(true);
    const { interview } = dataOf<{ interview: ChatInterviewDto }>(
      await call(getInterview, "", { params: { id: interviewIdOf(res) } }),
    );
    expect(interview).toMatchObject({ kind: "chat", status: "active", agent: { id: agentIds[0] } });
    expect(interview.transcript.map((turn) => turn.role)).toEqual(["user", "agent"]);
    expect(interview.transcript[1]?.text).toBe(streamedText(parts));
    expect(await runRowCounts(fixture.runId)).toEqual(before);
  });

  it("passes the request's abort signal to the engine", async () => {
    seen.signals.length = 0;
    await ask({ message: "Signal check" });
    expect(seen.signals).toHaveLength(1);
    expect(seen.signals[0]).toBeInstanceOf(AbortSignal);
  });

  it("continues a chat; mismatches, unknown agents and empty messages fail before streaming", async () => {
    const interviewId = interviewIdOf(await ask({ message: "Would you buy it?" }));
    expect((await ask({ interviewId, message: "Why?" })).status).toBe(200);
    expect(
      errorOf(await ask({ interviewId, agentId: agentIds[1], message: "Hi" }), 409, "CONFLICT")
        .details,
    ).toMatchObject({ reason: "interview_mismatch" });
    errorOf(
      await ask({ agentId: "0192f1c4-0000-7000-8000-000000000999", message: "Hi" }),
      404,
      "NOT_FOUND",
    );
    errorOf(await ask({ message: "   " }), 400, "VALIDATION");
  });

  it("caps a chat at 40 questions and opens only after the first settled round", async () => {
    const interviewId = interviewIdOf(await ask({ message: "First question" }));
    const repos = await getRepositories();
    const filler = Array.from({ length: 40 }, (_, index) => ({
      id: `t${index}`,
      role: "user" as const,
      text: "q",
      at: new Date().toISOString(),
    }));
    await repos.interviews.appendTurns(interviewId, filler);
    expect(
      errorOf(await ask({ interviewId, message: "One more" }), 422, "LIMIT_EXCEEDED").details,
    ).toMatchObject({ limit: "MAX_CHAT_TURNS", max: 40 });
    holdJobs();
    const queued = dataOf<{ runGroup: { id: string } }>(
      await call(createRunGroupRoute, "/api/run-groups", {
        json: { worldId: fixture.worldId, ...TINY_RUN },
      }),
      201,
    ).runGroup.id;
    expect(
      errorOf(await ask({ runGroupId: queued, message: "Hi" }), 409, "CONFLICT").details,
    ).toMatchObject({ reason: "run_not_started" });
  });
});
