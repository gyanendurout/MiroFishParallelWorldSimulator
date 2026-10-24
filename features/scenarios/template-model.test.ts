import { describe, expect, it } from "vitest";

import { SCENARIO_TEMPLATES } from "@/lib/templates";

import { eventChips, TEMPLATE_ICONS, toTemplateCardModels } from "./template-model";

describe("template cards", () => {
  it("writes default events as readout chips", () => {
    expect(
      eventChips([
        { day: 1, title: "Launch post" },
        { day: 3, title: "Price reveal" },
      ]),
    ).toEqual(["D1 Launch post", "D3 Price reveal"]);
  });

  it("has an icon for each of the seven templates", () => {
    expect(Object.keys(TEMPLATE_ICONS).sort()).toEqual([
      "competitor_move",
      "custom",
      "launch_pricing",
      "message_test",
      "policy_change",
      "pr_crisis",
      "sponsorship",
    ]);
  });

  it("maps Lane A's seven templates with label, question shape and event chips", () => {
    const models = toTemplateCardModels(SCENARIO_TEMPLATES);
    const launch = models.find((model) => model.id === "launch_pricing");

    expect(models).toHaveLength(7);
    expect(models.every((model) => model.id in TEMPLATE_ICONS)).toBe(true);
    expect(launch?.label).toBeTruthy();
    expect(launch?.events.every((chip) => /^D\d+ /.test(chip))).toBe(true);
  });
});
