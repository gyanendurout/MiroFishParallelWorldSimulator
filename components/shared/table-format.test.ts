import { describe, expect, it } from "vitest";

import { toCsv, toMarkdownTable, type TableColumn } from "./table-format";

const COLUMNS: readonly TableColumn[] = [
  { key: "metric", label: "Metric" },
  { key: "median", label: "Median" },
];

describe("toCsv (RFC 4180 + BOM for spreadsheet apps, API R24)", () => {
  it("quotes commas, quotes and line breaks and ends rows with CRLF", () => {
    const csv = toCsv(COLUMNS, [
      { metric: 'Intent, "club"', median: "27%" },
      { metric: "Line\nbreak", median: 0.12 },
    ]);

    expect(csv).toBe('\uFEFFMetric,Median\r\n"Intent, ""club""",27%\r\n"Line\nbreak",0.12\r\n');
  });

  it("neutralises cells a spreadsheet would run as a formula (OWASP CSV injection)", () => {
    const csv = toCsv(
      [{ key: "name", label: "Name" }],
      [
        { name: "=1+1" },
        { name: "@SUM(A1)" },
        { name: "+cmd|' /C calc'!A0" },
        { name: "-2+3" },
        { name: "\t=1" },
        { name: '=HYPERLINK("https://evil.example","x")' },
      ],
    );

    expect(csv.split("\r\n").slice(1, -1)).toEqual([
      "'=1+1",
      "'@SUM(A1)",
      "'+cmd|' /C calc'!A0",
      "'-2+3",
      "'\t=1",
      `"'=HYPERLINK(""https://evil.example"",""x"")"`,
    ]);
  });

  it("keeps signed numbers, percentages and numeric cells as they are", () => {
    const csv = toCsv(
      [{ key: "value", label: "Value" }],
      [
        { value: "+0.18" },
        { value: "-5" },
        { value: "+12%" },
        { value: -0.04 },
        { value: "\u22120.04" },
      ],
    );

    expect(csv.split("\r\n").slice(1, -1)).toEqual(["+0.18", "-5", "+12%", "-0.04", "\u22120.04"]);
  });
});

describe("toMarkdownTable (UI §11.4 [Markdown] copy)", () => {
  it("escapes pipes and flattens newlines", () => {
    const md = toMarkdownTable(COLUMNS, [{ metric: "A | B", median: "1\n2" }]);

    expect(md).toBe("| Metric | Median |\n| --- | --- |\n| A \\| B | 1 2 |\n");
  });
});

describe("raw numbers in exports (display strings stay on screen)", () => {
  const columns: readonly TableColumn[] = [
    { key: "segment", label: "Segment", sortKey: "segment__sort" },
    { key: "share", label: "Share", numeric: true, sortKey: "share__sort" },
    { key: "n", label: "n", numeric: true },
  ];
  const rows = [{ segment: "Club", segment__sort: "club", share: "27%", share__sort: 0.27, n: 20 }];

  it("writes the raw value of numeric columns to CSV", () => {
    expect(toCsv(columns, rows)).toBe("﻿Segment,Share,n\r\nClub,0.27,20\r\n");
  });

  it("writes the raw value of numeric columns to Markdown", () => {
    expect(toMarkdownTable(columns, rows)).toBe(
      "| Segment | Share | n |\n| --- | --- | --- |\n| Club | 0.27 | 20 |\n",
    );
  });

  it("keeps the display text when a numeric column has no raw number", () => {
    expect(toCsv(columns, [{ segment: "All", share: "—", n: 3 }])).toBe(
      "﻿Segment,Share,n\r\nAll,—,3\r\n",
    );
  });
});
