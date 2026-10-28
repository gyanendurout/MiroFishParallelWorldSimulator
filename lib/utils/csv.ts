export type CsvCell = string | number | boolean | null | undefined;

/** Byte-order mark so spreadsheet apps read the file as UTF-8 (built from its code point: no invisible character in source). */
export const UTF8_BOM = String.fromCharCode(0xfeff);

// The guard of components/shared/table-format.ts (OWASP CSV injection), so a browser export and a server export agree.
const FORMULA_START = /^[=+\-@\t\r]/;
const SIGNED_NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?$/;

const neutralise = (text: string): string => {
  const lead = text.replace(/^ +/, "");
  return FORMULA_START.test(lead) && !SIGNED_NUMBER.test(lead) ? `'${text}` : text;
};

/** One RFC 4180 cell; text a spreadsheet would run as a formula gets a leading apostrophe, numbers stay raw. */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "string" ? neutralise(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** BOM, header row, CRLF line ends. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
}
