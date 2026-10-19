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
});

describe("toMarkdownTable (UI §11.4 [Markdown] copy)", () => {
  it("escapes pipes and flattens newlines", () => {
    const md = toMarkdownTable(COLUMNS, [{ metric: "A | B", median: "1\n2" }]);

    expect(md).toBe("| Metric | Median |\n| --- | --- |\n| A \\| B | 1 2 |\n");
  });
});
