import { describe, expect, it } from "vitest";

import { toCsv as browserCsv } from "@/components/shared/table-format";

import { UTF8_BOM, csvCell, toCsv } from "./csv";

describe("toCsv (RFC 4180, API.md R24)", () => {
  it("quotes and escapes, starts with a UTF-8 BOM and ends rows with CRLF", () => {
    expect(UTF8_BOM.charCodeAt(0)).toBe(0xfeff);
    expect(
      toCsv(
        ["a", "b"],
        [
          ["x,y", 'say "hi"'],
          [1.5, null],
        ],
      ),
    ).toBe(`${UTF8_BOM}a,b\r\n"x,y","say ""hi"""\r\n1.5,\r\n`);
  });

  it("neutralises spreadsheet formulas in text cells only", () => {
    expect([
      csvCell("=SUM(A1)"),
      csvCell("@cmd"),
      csvCell("-ok"),
      csvCell("-0.25"),
      csvCell(-0.25),
      csvCell(true),
      csvCell("\tTab"),
      csvCell(" =1+1"),
      csvCell(" -3"),
    ]).toEqual(["'=SUM(A1)", "'@cmd", "'-ok", "-0.25", "-0.25", "true", "'\tTab", "' =1+1", " -3"]);
  });

  it("agrees with the browser export guard on the same cells", () => {
    const cells = ["=1+1", "+cmd", "-x", "-3.5", "plain", 'a"b'];
    const server = toCsv(
      ["v"],
      cells.map((cell) => [cell]),
    );
    const browser = browserCsv(
      [{ key: "v", label: "v" }],
      cells.map((cell) => ({ v: cell })),
    );
    expect(server).toBe(browser);
  });
});
