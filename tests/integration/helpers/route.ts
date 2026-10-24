import { expect } from "vitest";

export type RouteFn = (
  request: Request,
  context: { params: Promise<unknown> },
) => Promise<Response>;
export type CallInit = {
  readonly method?: string;
  readonly params?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string | number | boolean>>;
  readonly json?: unknown;
  readonly form?: FormData;
  readonly headers?: Readonly<Record<string, string>>;
};
export type ApiBody = {
  readonly ok: boolean;
  readonly data?: unknown;
  readonly error?: { readonly code: string; readonly message: string; readonly details?: unknown };
};
export type Called = {
  readonly status: number;
  readonly headers: Headers;
  readonly text: string;
  readonly body: ApiBody | null;
};

export const ORIGIN = "http://localhost";

/** Invokes a route handler directly (TESTING.md section 9): no server, same-origin by default. */
export async function call(route: RouteFn, path: string, init: CallInit = {}): Promise<Called> {
  const url = new URL(path, ORIGIN);
  for (const [key, value] of Object.entries(init.query ?? {})) {
    url.searchParams.set(key, String(value));
  }
  const headers = new Headers({ origin: ORIGIN, ...init.headers });
  if (init.json !== undefined) headers.set("content-type", "application/json");
  const body = init.form ?? (init.json === undefined ? undefined : JSON.stringify(init.json));
  const method = init.method ?? (body === undefined ? "GET" : "POST");
  const request = new Request(url, { method, headers, body });
  const response = await route(request, { params: Promise.resolve(init.params ?? {}) });
  const text = await response.text();
  const isJson = response.headers.get("content-type")?.includes("application/json") === true;
  return {
    status: response.status,
    headers: response.headers,
    text,
    body: isJson && text ? (JSON.parse(text) as ApiBody) : null,
  };
}

/** Asserts the success envelope and returns `data` with the caller's type. */
export function dataOf<T>(called: Called, status = 200): T {
  expect(called.status, called.text).toBe(status);
  expect(called.body?.ok).toBe(true);
  return called.body?.data as T;
}

/** Asserts the error envelope and returns its `error` object. */
export function errorOf(
  called: Called,
  status: number,
  code: string,
): NonNullable<ApiBody["error"]> {
  expect(called.status, called.text).toBe(status);
  expect(called.body).toMatchObject({ ok: false, error: { code } });
  return called.body?.error as NonNullable<ApiBody["error"]>;
}
