/**
 * An encrypted PDF built in memory (T1.10): the Standard security handler, V1 / R2 (RC4, 40-bit key),
 * empty user password, as ISO 32000-1 section 7.6.3 specifies. pdf.js opens it without asking for a
 * password, which is why the ingest guard must refuse it before pdf.js decodes any stream.
 */
import { createHash } from "node:crypto";

import { assemblePdf, concat, textContent } from "./build";

const PASSWORD_PADDING = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);
/** /P -4: every permission the handler defines, as the 32-bit value written in little-endian. */
const PERMISSIONS_LE = Uint8Array.from([0xfc, 0xff, 0xff, 0xff]);
const DOCUMENT_ID = Uint8Array.from({ length: 16 }, (_, i) => i + 1);
const KEY_BYTES = 5;
const BYTE_VALUES = 256;

const md5 = (data: Uint8Array): Uint8Array =>
  new Uint8Array(createHash("md5").update(data).digest());

/** RC4 (symmetric: it encrypts and decrypts). */
function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const state = Uint8Array.from({ length: BYTE_VALUES }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < BYTE_VALUES; i += 1) {
    j = (j + (state[i] ?? 0) + (key[i % key.length] ?? 0)) % BYTE_VALUES;
    [state[i], state[j]] = [state[j] ?? 0, state[i] ?? 0];
  }
  const out = new Uint8Array(data.length);
  let a = 0;
  let b = 0;
  for (let n = 0; n < data.length; n += 1) {
    a = (a + 1) % BYTE_VALUES;
    b = (b + (state[a] ?? 0)) % BYTE_VALUES;
    [state[a], state[b]] = [state[b] ?? 0, state[a] ?? 0];
    out[n] = (data[n] ?? 0) ^ (state[((state[a] ?? 0) + (state[b] ?? 0)) % BYTE_VALUES] ?? 0);
  }
  return out;
}

const hex = (data: Uint8Array): string => Buffer.from(data).toString("hex");

/** The file key (algorithm 2) and the /O and /U entries (algorithms 3 and 4) for empty passwords. */
function standardHandler(): {
  readonly key: Uint8Array;
  readonly o: Uint8Array;
  readonly u: Uint8Array;
} {
  const ownerKey = md5(PASSWORD_PADDING).subarray(0, KEY_BYTES);
  const o = rc4(ownerKey, PASSWORD_PADDING);
  const key = md5(concat([PASSWORD_PADDING, o, PERMISSIONS_LE, DOCUMENT_ID])).subarray(
    0,
    KEY_BYTES,
  );
  return { key, o, u: rc4(key, PASSWORD_PADDING) };
}

/** A stream's data encrypted under its object's key (algorithm 1). */
function encryptStream(fileKey: Uint8Array, objectNumber: number, data: Uint8Array): Uint8Array {
  const suffix = Uint8Array.from([
    objectNumber & 0xff,
    (objectNumber >> 8) & 0xff,
    objectNumber >> 16,
    0,
    0,
  ]);
  return rc4(md5(concat([fileKey, suffix])).subarray(0, KEY_BYTES + suffix.length), data);
}

/**
 * A one-page encrypted PDF showing `lines`. `encryptKey` is how the trailer names its encryption
 * dictionary (`/Encrypt`, or an escaped spelling pdf.js decodes to the same name).
 */
export function encryptedPdf(lines: readonly string[], encryptKey = "/Encrypt"): Uint8Array {
  const { key, o, u } = standardHandler();
  const contentObject = 4;
  const content = encryptStream(key, contentObject, textContent(lines));
  return assemblePdf(
    [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      { dict: "", data: content },
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${hex(o)}> /U <${hex(u)}> >>`,
    ],
    ` ${encryptKey} 6 0 R /ID [<${hex(DOCUMENT_ID)}> <${hex(DOCUMENT_ID)}>]`,
  );
}
