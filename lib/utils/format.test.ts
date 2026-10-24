import { describe, expect, it } from "vitest";

import {
  confidenceLevel,
  dayPart,
  formatCompactCount,
  formatCount,
  formatDate,
  formatDuration,
  formatEta,
  formatClockTime,
  formatLogClock,
  formatPercent,
  formatPercentRange,
  formatPointsDelta,
  formatPrice,
  formatRelativeTime,
  formatRoundLabel,
  formatRoundTicker,
  formatRoundTooltip,
  formatScoreDelta,
  formatSentiment,
  formatSentimentRange,
  formatSignedPercent,
  formatSimLabel,
  formatUsd,
  formatUsdPrecise,
  initialsOf,
  likelihoodOf,
  shortId,
} from "./format";

const MINUS = "−";
const DASH = "–";
const day = (d: number, hh: number, mm = 0): number => (d - 1) * 1440 + hh * 60 + mm;

describe("formatSimLabel (ENGINE.md section 6.1)", () => {
  it.each([
    [540, "Day 1 · 09:00"],
    [2 * 1440 + 9 * 60 + 40, "Day 3 · 09:40"],
    [day(3, 14, 20), "Day 3 · 14:20"],
    [1439, "Day 1 · 23:59"],
    [-60, "Day 0 · 23:00"],
    [-1, "Day 0 · 23:59"],
  ])("labels minute %i as %s", (minute, label) => {
    expect(formatSimLabel(minute)).toBe(label);
  });
});

describe("rounds on simulated time (UI §11.2)", () => {
  it.each([
    [day(1, 6), "morning"],
    [day(1, 11, 59), "morning"],
    [day(1, 12), "afternoon"],
    [day(1, 18), "evening"],
    [day(1, 22), "night"],
    [day(2, 3), "night"],
  ])("puts minute %i in the %s", (minute, expected) => {
    expect(dayPart(minute)).toBe(expected);
  });

  it.each([
    [day(1, 9), 6, "Day 1 · morning"],
    [day(1, 21), 6, "Day 1 · evening"],
    [day(2, 3), 6, "Day 2 · night"],
    [day(3, 9), 8, "Day 3 · morning"],
    [day(5, 9), 24, "Day 5"],
    [day(9, 9), 48, `Days 9${DASH}10`],
  ])("labels a round starting at %i lasting %i h as %s", (start, hours, expected) => {
    expect(formatRoundLabel(start, hours)).toBe(expected);
  });

  it("writes the round tooltip with its clock span", () => {
    expect(formatRoundTooltip(9, day(3, 17), 8)).toBe(
      `R09 · Day 3 · afternoon (17:00${DASH}01:00)`,
    );
  });

  it("pads the round ticker", () => {
    expect(formatRoundTicker(8, 16)).toBe("R08/16");
  });
});

describe("numbers (UI §8.3)", () => {
  it.each([
    [0.34, "34%"],
    [0.045, "4.5%"],
    [0.0996, "10%"],
    [0, "0%"],
    [1, "100%"],
  ])("formats share %f as %s", (share, expected) => {
    expect(formatPercent(share)).toBe(expected);
  });

  it("formats ranges with one percent sign", () => {
    expect(formatPercentRange(0.23, 0.31)).toBe(`23${DASH}31%`);
  });

  it("signs percentages with the same decimal rule", () => {
    expect(formatSignedPercent(-0.13)).toBe(`${MINUS}13%`);
    expect(formatSignedPercent(0.045)).toBe("+4.5%");
    expect(formatSignedPercent(0.0001)).toBe("0%");
  });

  it.each([
    [0.06, "▲ 6 pts"],
    [-0.04, "▼ 4 pts"],
    [0.001, "0 pts"],
  ])("formats a points delta of %f as %s", (delta, expected) => {
    expect(formatPointsDelta(delta)).toBe(expected);
  });

  it.each([
    [0.32, "+0.32"],
    [-0.18, `${MINUS}0.18`],
    [-0.004, "0.00"],
  ])("formats sentiment %f as %s", (value, expected) => {
    expect(formatSentiment(value)).toBe(expected);
  });

  it("formats sentiment changes and ranges", () => {
    expect(formatScoreDelta(-0.04)).toBe("▼ 0.04");
    expect(formatSentimentRange(0.09, 0.24)).toBe(`+0.09${DASH}0.24`);
    expect(formatSentimentRange(-0.05, 0.24)).toBe(`${MINUS}0.05${DASH}+0.24`);
  });

  it("formats counts, compacting only from 10,000", () => {
    expect(formatCount(1284)).toBe("1,284");
    expect(formatCompactCount(1284)).toBe("1,284");
    expect(formatCompactCount(12_900)).toBe("12.9K");
  });

  it("formats money", () => {
    expect(formatUsd(1.84)).toBe("$1.84");
    expect(formatUsd(0.004)).toBe("< $0.01");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsdPrecise(0.0042)).toBe("$0.0042");
    expect(formatPrice(219)).toBe("$219");
    expect(formatPrice(219.5)).toBe("$219.50");
  });

  it("formats durations and ETAs", () => {
    expect(formatDuration(252)).toBe("4 min 12 s");
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(7_190)).toBe("2 h");
    expect(formatEta(180)).toBe("~3 min left");
    expect(formatEta(40)).toBe("< 1 min left");
    expect(formatEta(null)).toBe("");
  });
});

describe("real time", () => {
  const now = Date.parse("2026-10-18T14:32:05.120Z");

  it("is relative under 24 hours, then a date", () => {
    expect(formatRelativeTime("2026-10-18T14:20:00Z", { now })).toBe("12 min ago");
    expect(formatRelativeTime("2026-10-16T14:32:00Z", { now, timeZone: "UTC" })).toBe(
      "Oct 16, 14:32",
    );
  });

  it("formats bylines and log clocks", () => {
    expect(formatDate("2026-10-18T14:32:05.120Z", "UTC")).toBe("Oct 18, 2026");
    expect(formatLogClock("2026-10-18T14:32:05.120Z", "UTC")).toBe("14:32:05.120");
    expect(formatClockTime("2026-10-18T09:05:59Z", "UTC")).toBe("09:05");
  });
});

describe("identity and likelihood", () => {
  it("shortens ids from the random tail (G3)", () => {
    expect(shortId("0192f1c4-8b2e-7c11-9a3f-5d2e8c1b3f2a")).toBe("3f2a");
  });

  it("makes initials", () => {
    expect(initialsOf("Dana Ruiz")).toBe("DR");
    expect(initialsOf("rallyqueen")).toBe("RA");
    expect(initialsOf("  ")).toBe("?");
  });

  it.each([
    [0.95, "Almost certain", 4],
    [0.72, "Likely", 3],
    [0.5, "Uncertain", 2],
    [0.2, "Unlikely", 1],
    [0.05, "Very unlikely", 0],
  ])("words likelihood %f as %s", (p, word, dots) => {
    expect(likelihoodOf(p)).toEqual({ word, dots });
  });

  it.each([
    [0.81, "High"],
    [0.62, "Moderate"],
    [0.41, "Low"],
  ])("levels confidence %f as %s", (value, level) => {
    expect(confidenceLevel(value)).toBe(level);
  });
});

describe("number edge cases", () => {
  it("rounds halves away from zero, the same on both sides of it", () => {
    expect(formatSentiment(0.005)).toBe("+0.01");
    expect(formatSentiment(-0.005)).toBe(`${MINUS}0.01`);
    expect(formatScoreDelta(0.015)).toBe("▲ 0.02");
    expect(formatScoreDelta(-0.015)).toBe("▼ 0.02");
  });

  it.each([
    ["formatPercent", formatPercent],
    ["formatSignedPercent", formatSignedPercent],
    ["formatSentiment", formatSentiment],
    ["formatScoreDelta", formatScoreDelta],
    ["formatPrice", formatPrice],
    ["formatUsd", formatUsd],
    ["formatCount", formatCount],
    ["formatCompactCount", formatCompactCount],
  ] as const)("%s shows a dash for a number that is not there", (_, format) => {
    expect(format(Number.NaN)).toBe("—");
    expect(format(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("never prints a negative zero price", () => {
    expect(formatPrice(-0)).toBe("$0");
  });

  it("keeps emoji whole in initials", () => {
    expect(initialsOf("😀 Smile")).toBe("😀S");
  });
});
