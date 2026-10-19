export type TableColumn = Readonly<{ key: string; label: string; numeric?: boolean }>;
export type TableRow = Readonly<Record<string, string | number>>;

/** Byte-order mark: spreadsheet apps then read the CSV as UTF-8 (API R24). */
const BOM = String.fromCharCode(0xfeff);

const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** RFC 4180 CSV: quoted cells where needed, CRLF row ends, UTF-8 BOM. */
export function toCsv(columns: readonly TableColumn[], rows: readonly TableRow[]): string {
  const lines = [
    columns.map((column) => csvCell(column.label)),
    ...rows.map((row) => columns.map((column) => csvCell(row[column.key] ?? ""))),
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
    (row) => `| ${columns.map((column) => mdCell(row[column.key] ?? "")).join(" | ")} |`,
  );
  return `${[header, divider, ...body].join("\n")}\n`;
}
