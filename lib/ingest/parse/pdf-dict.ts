/**
 * A structural reader for the dictionary in front of a PDF `stream` keyword (ARCHITECTURE.md section
 * 10.3). The guard must see the dictionary pdf.js sees, so it is located by its own `N G obj` header
 * and read token by token: literal strings (with escapes and nesting), hex strings, comments, nested
 * dictionaries and arrays, and `#xx` escapes in names, the way pdf.js's lexer reads them.
 */

/** A value of a dictionary entry, as far as the guard cares. */
export type PdfValue =
  | { readonly type: "name"; readonly name: string }
  | { readonly type: "array"; readonly items: readonly PdfValue[] }
  | { readonly type: "dict" }
  | { readonly type: "ref" }
  | { readonly type: "other" };

/** Every value given for each key (a repeated key keeps all its values: any may be the one used). */
export type PdfDict = ReadonlyMap<string, readonly PdfValue[]>;

/** How far back from its `stream` keyword a stream's dictionary may start. */
export const DICT_WINDOW_BYTES = 4_096;
/** Object headers tried, nearest first; more than this inside the window is refused. */
const MAX_HEADER_CANDIDATES = 8;
const MAX_NESTING = 32;
const WS = "\\0\\t\\n\\f\\r ";
const DELIMS = "()<>\\[\\]{}/%";
const OTHER: PdfValue = { type: "other" };

const HEADER = new RegExp(
  `(?<![^${WS}${DELIMS}])\\d{1,10}[${WS}]+\\d{1,5}[${WS}]+obj(?![^${WS}${DELIMS}])`,
  "g",
);
const REFERENCE = new RegExp(`[${WS}]+\\d+[${WS}]+R(?![^${WS}${DELIMS}])`, "y");
const NAME_ESCAPE = /#([0-9a-fA-F]{2})/g;
const isWhite = (c: string | undefined): boolean => c !== undefined && "\0\t\n\f\r ".includes(c);
const isDelim = (c: string | undefined): boolean => c !== undefined && "()<>[]{}/%".includes(c);

/** Thrown inside the reader on anything it cannot read; `locateStreamDict` turns it into a miss. */
class Unreadable extends Error {}

class DictReader {
  private i: number;
  constructor(
    private readonly s: string,
    start: number,
  ) {
    this.i = start;
  }

  get position(): number {
    return this.i;
  }

  skipBlanks(): void {
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (isWhite(c)) this.i += 1;
      else if (c === "%") this.skipComment();
      else return;
    }
  }

  private skipComment(): void {
    while (this.i < this.s.length && this.s[this.i] !== "\n" && this.s[this.i] !== "\r")
      this.i += 1;
  }

  private literalString(): void {
    let open = 0;
    for (; this.i < this.s.length; this.i += 1) {
      const c = this.s[this.i];
      if (c === "\\") this.i += 1;
      else if (c === "(") open += 1;
      else if (c === ")" && --open === 0) {
        this.i += 1;
        return;
      }
    }
    throw new Unreadable();
  }

  private name(): PdfValue {
    const from = (this.i += 1);
    while (this.i < this.s.length && !isWhite(this.s[this.i]) && !isDelim(this.s[this.i]))
      this.i += 1;
    const raw = this.s.slice(from, this.i);
    return {
      type: "name",
      name: raw.replace(NAME_ESCAPE, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))),
    };
  }

  private token(): PdfValue {
    const from = this.i;
    while (this.i < this.s.length && !isWhite(this.s[this.i]) && !isDelim(this.s[this.i]))
      this.i += 1;
    if (this.i === from) this.i += 1; // a stray delimiter such as ')' or '}'
    if (!/^\d+$/.test(this.s.slice(from, this.i))) return OTHER;
    REFERENCE.lastIndex = this.i;
    const reference = REFERENCE.exec(this.s);
    if (reference === null) return OTHER;
    this.i = REFERENCE.lastIndex;
    return { type: "ref" };
  }

  private array(depth: number): PdfValue {
    this.i += 1;
    const items: PdfValue[] = [];
    for (this.skipBlanks(); this.s[this.i] !== "]"; this.skipBlanks()) {
      if (this.i >= this.s.length) throw new Unreadable();
      items.push(this.value(depth + 1));
    }
    this.i += 1;
    return { type: "array", items };
  }

  value(depth: number): PdfValue {
    if (depth > MAX_NESTING) throw new Unreadable();
    const c = this.s[this.i];
    if (c === "/") return this.name();
    if (c === "[") return this.array(depth);
    if (c === "(") return (this.literalString(), OTHER);
    if (c === "<" && this.s[this.i + 1] === "<") return (this.dict(depth + 1), { type: "dict" });
    if (c === "<") return this.hexString();
    return this.token();
  }

  private hexString(): PdfValue {
    const end = this.s.indexOf(">", this.i);
    if (end < 0) throw new Unreadable();
    this.i = end + 1;
    return OTHER;
  }

  /** Reads `<< … >>` from the current `<<`. */
  dict(depth: number): PdfDict {
    if (depth > MAX_NESTING) throw new Unreadable();
    this.i += 2;
    const entries = new Map<string, PdfValue[]>();
    for (this.skipBlanks(); !this.s.startsWith(">>", this.i); this.skipBlanks()) {
      if (this.s[this.i] !== "/") throw new Unreadable();
      const key = this.name();
      this.skipBlanks();
      const value = this.s.startsWith(">>", this.i) ? OTHER : this.value(depth);
      if (key.type === "name") entries.set(key.name, [...(entries.get(key.name) ?? []), value]);
    }
    this.i += 2;
    return entries;
  }
}

/** The dictionary that starts after `obj` at `from`, if it ends exactly at the end of `text`. */
function dictEndingAtEnd(text: string, from: number): PdfDict | null {
  try {
    const reader = new DictReader(text, from);
    reader.skipBlanks();
    if (!text.startsWith("<<", reader.position)) return null;
    const dict = reader.dict(1);
    reader.skipBlanks();
    return reader.position === text.length ? dict : null;
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

/**
 * The dictionary of the stream whose keyword is at `at`: the one that follows an `N G obj` header
 * within the window behind it and ends right at the keyword. Headers are tried nearest first (a
 * header inside a string of the real dictionary simply fails to end at the keyword); more than one
 * reading, no reading, or a dictionary longer than the window is `null`: the guard cannot vouch for it.
 */
export function locateStreamDict(buffer: Buffer, at: number): PdfDict | null {
  const from = Math.max(0, at - DICT_WINDOW_BYTES);
  const window = buffer.toString("latin1", from, at);
  const headers = [...window.matchAll(HEADER)].slice(-MAX_HEADER_CANDIDATES).reverse();
  const readings = headers
    .map((header) => dictEndingAtEnd(window, header.index + header[0].length))
    .filter((dict): dict is PdfDict => dict !== null);
  return readings.length === 1 ? (readings[0] ?? null) : null;
}

/**
 * Whether a keyword with no readable dictionary behind it could still be a stream to pdf.js: the
 * dictionary must end with `>>` just before it (blanks between), or a comment may hide the `>>`.
 */
export function mayFollowDictionary(buffer: Buffer, at: number): boolean {
  let i = at - 1;
  while (i >= 0 && isWhite(String.fromCharCode(buffer[i] ?? 0))) i -= 1;
  if (buffer[i] === 0x3e) return true;
  const from = Math.max(0, at - DICT_WINDOW_BYTES);
  return buffer.subarray(from, at).includes(0x25);
}

/** The top-level values of `key`. */
export const valuesOf = (dict: PdfDict, key: string): readonly PdfValue[] => dict.get(key) ?? [];
