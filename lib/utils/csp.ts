import { randomBytes } from "node:crypto";

export type CspOptions = {
  readonly nonce: string;
  readonly development: boolean;
  readonly https: boolean;
};

const NONCE_BYTES = 16;

/** Per-request nonce CSP for documents (ARCHITECTURE §10.6). `upgrade-insecure-requests` only over HTTPS (PD-12). */
export function buildCsp(options: CspOptions): string {
  const script = [
    "'self'",
    `'nonce-${options.nonce}'`,
    "'strict-dynamic'",
    ...(options.development ? ["'unsafe-eval'"] : []),
  ];
  return [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(options.https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function createNonce(): string {
  return randomBytes(NONCE_BYTES).toString("base64");
}
