import { expect, type APIRequestContext } from "@playwright/test";

import { QUESTION, SEED_TEXT } from "./flows";

/**
 * Black-box set-up through the public routes (API.md R1, R3, R6, R8, R10, R14, R22, R27, R28). Every call asserts
 * `ok: true` on the envelope. In mock mode a quick world and run group take seconds; `seedRunGroup` chains them.
 */
type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

async function data<T>(response: { json: () => Promise<unknown> }): Promise<T> {
  const body = (await response.json()) as Envelope<T>;
  expect(body.ok, JSON.stringify(body)).toBe(true);
  return (body as { ok: true; data: T }).data;
}

export async function createScenarioWithSeed(request: APIRequestContext): Promise<string> {
  const created = await data<{ scenario: { id: string } }>(
    await request.post("/api/scenarios", {
      data: { question: QUESTION, template: "launch_pricing" },
    }),
  );
  const id = created.scenario.id;
  await data(
    await request.post(`/api/scenarios/${id}/seeds`, {
      data: { text: SEED_TEXT, title: "Launch facts" },
    }),
  );
  return id;
}

export async function extract(request: APIRequestContext, scenarioId: string): Promise<void> {
  await data(await request.post(`/api/scenarios/${scenarioId}/extract`, { data: {} }));
}

/** Polls `url` (an envelope route) until `isDone(data)`, or fails after `timeoutMs`. */
export async function waitFor<T>(
  request: APIRequestContext,
  url: string,
  isDone: (value: T) => boolean,
  timeoutMs: number,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await data<T>(await request.get(url));
    if (isDone(value)) return value;
    expect(Date.now(), `timed out waiting for ${url}`).toBeLessThan(deadline);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}
