// lib/engine/rounds/schedule.test.ts
import { describe, expect, it } from "vitest";

import { ValidationError } from "@/lib/utils/errors";

import {
  eventMinute,
  roundForMinute,
  roundWindows,
  scheduleDays,
  scheduleHours,
  simDay,
  simLabel,
} from "./schedule";

describe("round schedules (ENGINE §6.1)", () => {
  it("launch-week = 16 rounds / 192 h starting Day 1 09:00", () => {
    const w = roundWindows({ kind: "preset", preset: "launch-week" });
    expect(w).toHaveLength(16);
    expect(w.reduce((s, x) => s + x.hours, 0)).toBe(192);
    expect(w[0]).toEqual({ round: 1, startMinute: 540, endMinute: 900, hours: 6 });
    expect(scheduleDays(w)).toBe(8);
  });

  it("launch-week-extended = 20 rounds / 288 h", () => {
    const w = roundWindows({ kind: "preset", preset: "launch-week-extended" });
    expect([w.length, w.reduce((s, x) => s + x.hours, 0), scheduleDays(w)]).toEqual([20, 288, 12]);
  });

  it("matches the launch-week windows listed in ENGINE §6.1 (r8 D3 09–17, r16 D8 09–D9 09)", () => {
    const w = roundWindows({ kind: "preset", preset: "launch-week" });
    expect([simLabel(w[7]?.startMinute ?? 0), simLabel(w[7]?.endMinute ?? 0)]).toEqual([
      "Day 3 · 09:00",
      "Day 3 · 17:00",
    ]);
    expect([simLabel(w[15]?.startMinute ?? 0), simLabel(w[15]?.endMinute ?? 0)]).toEqual([
      "Day 8 · 09:00",
      "Day 9 · 09:00",
    ]);
  });

  it("places Day 3 09:00 in round 8 and Day 5 09:00 in round 13", () => {
    const w = roundWindows({ kind: "preset", preset: "launch-week" });
    expect(roundForMinute(w, eventMinute(3, "09:00"))).toBe(8);
    expect(roundForMinute(w, eventMinute(5, "09:00"))).toBe(13);
    expect(roundForMinute(w, eventMinute(1, "08:59"))).toBeNull();
    expect(roundForMinute(w, eventMinute(9, "09:00"))).toBeNull();
  });

  it("truncates presets, appends 24 h rounds to launch-week and repeats 12 h for uniform-12h", () => {
    expect(scheduleHours({ kind: "preset", preset: "launch-week", rounds: 3 })).toEqual([6, 6, 6]);
    expect(scheduleHours({ kind: "preset", preset: "launch-week", rounds: 18 }).slice(-3)).toEqual([
      24, 24, 24,
    ]);
    expect(scheduleHours({ kind: "preset", preset: "uniform-12h" })).toHaveLength(14);
    expect(scheduleHours({ kind: "preset", preset: "uniform-12h", rounds: 16 }).at(-1)).toBe(12);
    expect(
      roundWindows({ kind: "preset", preset: "uniform-12h", rounds: 3 }).map((x) => x.endMinute),
    ).toEqual([1260, 1980, 2700]);
  });

  it("validates custom schedules (1–30 rounds of 1–48 whole hours)", () => {
    expect(scheduleHours({ kind: "custom", hours: [1, 48] })).toEqual([1, 48]);
    expect(() => scheduleHours({ kind: "custom", hours: [] })).toThrow(ValidationError);
    expect(() =>
      scheduleHours({ kind: "custom", hours: Array.from({ length: 31 }, () => 1) }),
    ).toThrow(ValidationError);
    expect(() => scheduleHours({ kind: "custom", hours: [49] })).toThrow(ValidationError);
    expect(() => scheduleHours({ kind: "custom", hours: [1.5] })).toThrow(ValidationError);
  });

  it("labels simulated minutes, with negative minutes on Day 0", () => {
    expect(simLabel(540)).toBe("Day 1 · 09:00");
    expect(simLabel(3420)).toBe("Day 3 · 09:00");
    expect(simLabel(-1)).toBe("Day 0 · 23:59");
    expect(simLabel(-1440)).toBe("Day 0 · 00:00");
    expect(simDay(1439)).toBe(1);
    expect(simDay(1440)).toBe(2);
  });
});
