import { describe, expect, it } from "vitest";

import { latestDate, matchesEtag, notModified, payloadVersion, weakEtag } from "./etag";

const ifNoneMatch = (value: string) =>
  new Request("http://localhost/api/x", { headers: { "if-none-match": value } });

describe("weak ETags (API.md section 1.4)", () => {
  it('formats W/"<updatedAt ms>-<version>-<last log seq>"', () => {
    expect(weakEtag({ updatedAt: new Date(1_700_000_000_000), version: 7, lastSeq: 12 })).toBe(
      'W/"1700000000000-7-12"',
    );
    expect(weakEtag({ updatedAt: new Date(5), version: 1 })).toBe('W/"5-1-0"');
  });

  it("matches If-None-Match lists, weak and strong forms and *", () => {
    const tag = 'W/"1-2-3"';

    expect(matchesEtag(ifNoneMatch('W/"1-2-3"'), tag)).toBe(true);
    expect(matchesEtag(ifNoneMatch('"x", "1-2-3"'), tag)).toBe(true);
    expect(matchesEtag(ifNoneMatch(' W/"0-0-0" ,W/"1-2-3" '), tag)).toBe(true);
    expect(matchesEtag(ifNoneMatch("*"), tag)).toBe(true);
    expect(matchesEtag(ifNoneMatch('W/"1-2-4"'), tag)).toBe(false);
    expect(matchesEtag(new Request("http://localhost/api/x"), tag)).toBe(false);
  });

  it("builds a bodiless 304 carrying the tag", async () => {
    const response = notModified('W/"1-2-3"');

    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('W/"1-2-3"');
    expect(await response.text()).toBe("");
  });

  it("derives a stable payload version (PD-8)", () => {
    expect(payloadVersion({ a: [1, 2] })).toBe(payloadVersion({ a: [1, 2] }));
    expect(payloadVersion({ a: [1, 2] })).not.toBe(payloadVersion({ a: [2, 1] }));
    expect(Number.isInteger(payloadVersion(undefined))).toBe(true);
    expect(payloadVersion({ a: 1 })).toBeGreaterThanOrEqual(0);
  });

  it("returns the newest date, or the epoch for none", () => {
    expect(latestDate([new Date(3), new Date(9), new Date(1)]).getTime()).toBe(9);
    expect(latestDate([]).getTime()).toBe(0);
  });
});
