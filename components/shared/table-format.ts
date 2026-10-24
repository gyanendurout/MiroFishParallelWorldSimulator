export type TableColumn = Readonly<{
  key: string;
  label: string;
  numeric?: boolean;
  /** Row field holding the raw value this column sorts by (cells hold display text); never shown or exported. */
  sortKey?: string;
}>;
export type TableRow = Readonly<Record<string, string | number>>;

/** Byte-order mark: spreadsheet apps then read the CSV as UTF-8 (API R24). */
const BOM = String.fromCharCode(0xfeff);

// OWASP CSV injection: spreadsheet apps run a cell that starts with one of these as a formula, quoted or not.
const FORMULA_START = /^[=+\-@\t\r]/;
const SIGNED_NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?$/;

/** Text cells that would run as a formula get a leading apostrophe, which spreadsheets read as "this is text". */
const neutralise = (text: string): string =>
  FORMULA_START.test(text) && !SIGNED_NUMBER.test(text) ? `'${text}` : text;

const csvCell = (value: string | number): string => {
  const text = typeof value === "number" ? String(value) : neutralise(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/**
 * The exported value of a cell: numeric columns export their raw number (the `sortKey` field) so spreadsheets get
 * 0.27, not "27%"; display text stays on screen. Without a raw number the display text is exported.
 */
export function exportValue(column: TableColumn, row: TableRow): string | number {
  const raw = column.numeric && column.sortKey ? row[column.sortKey] : undefined;
  return typeof raw === "number" ? raw : (row[column.key] ?? "");
}

/** RFC 4180 CSV: quoted cells where needed, CRLF row ends, UTF-8 BOM, formula-like text neutralised. */
export function toCsv(columns: readonly TableColumn[], rows: readonly TableRow[]): string {
  const lines = [
    columns.map((column) => csvCell(column.label)),
    ...rows.map((row) => columns.map((column) => csvCell(exportValue(column, row)))),
  ];
  return `${BOM}${lines.map((cells) => cells.join(",")).join("\r\n")}\r\n`;
}

const mdCell = (value: string | number): string =>
  String(value)
    .replaceAll("|", "\\|")
    .replace(/\s*\n\s*/g, " ");

/** GitHub-flavoured Markdown table (UI §11.4 [Markdown] copy): pipes escaped, line breaks flattened. */
export function toMarkdownTable(
  columns: readonly TableColumn[],
  rows: readonly TableRow[],
): string {
  const header = `| ${columns.map((column) => mdCell(column.label)).join(" | ")} |`;
  const divider = `| ${columns.map(() => "---").join(" | ")} |`;
  const body = rows.map(
    (row) => `| ${columns.map((column) => mdCell(exportValue(column, row))).join(" | ")} |`,
  );
  return `${[header, divider, ...body].join("\n")}\n`;
}
