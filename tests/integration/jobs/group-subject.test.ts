// tests/integration/jobs/group-subject.test.ts — a run group as a job subject (plan decision D45, T2.1c)
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { createProgressReporter } from "@/lib/jobs/progress";

import { makeRunFixture } from "../helpers/factories";

describe("run_group job subject (D45)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("logs job events for a run_group subject without a progress write", async () => {
    const { group } = await makeRunFixture(t.db);
    const progress = createProgressReporter({
      getDb: async () => t.db,
      subject: { kind: "run_group", id: group.id },
      logLevel: "info",
    });
    await progress.update({ phase: "dispatch" });
    await progress.log("info", "step.completed", "Step dispatch completed");
    expect(
      (await repos.jobEvents.list({ refType: "run_group", refId: group.id, limit: 10 })).map(
        (e) => e.code,
      ),
    ).toEqual(["step.completed"]);
  });
});
