import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  createServer as createTcpServer,
  type AddressInfo,
  type Server as TcpServer,
  type Socket,
} from "node:net";
import { gzipSync } from "node:zlib";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { timed } from "@/tests/fixtures/ingest/hostile";

import { isBlockedAddress } from "./ip-policy";
import {
  DEFAULT_FETCH_DEPS,
  fetchUrl,
  fetchUrlSafely,
  redirectTarget,
  type FetchDeps,
  type ResolvedAddress,
} from "./url-fetch";

const SIX_MB = 6 * 1024 * 1024;
type Route = (req: IncomingMessage, res: ServerResponse) => void;

const send =
  (status: number, headers: Record<string, string>, body: string | Buffer = ""): Route =>
  (_req, res) => {
    res.writeHead(status, headers);
    res.end(body);
  };

const ROUTES: Readonly<Record<string, Route>> = {
  "/article": send(200, { "content-type": "text/html; charset=utf-8" }, "<p>Apex costs $249</p>"),
  "/review": send(
    200,
    { "content-type": "application/xhtml+xml" },
    "<html><head><title>Apex review</title></head><body><nav>Home</nav><article><h1>Apex review</h1><p>The Apex costs $249 and the grip runs thin.</p><p>Fieldhouse stocks it from March.</p></article></body></html>",
  ),
  "/notes.md": send(200, { "content-type": "text/markdown" }, "# Apex"),
  "/image": send(200, { "content-type": "image/png" }, "png"),
  "/to-article": send(302, { location: "/article" }),
  "/to-internal": send(302, { location: "http://internal.test/admin" }),
  "/to-metadata": send(301, { location: "http://169.254.169.254/latest/meta-data/" }),
  "/loop": send(302, { location: "/loop" }),
  "/declared-big": send(200, { "content-type": "text/plain", "content-length": String(SIX_MB) }),
  "/gzip-bomb": send(
    200,
    { "content-type": "text/plain", "content-encoding": "gzip" },
    gzipSync(Buffer.alloc(SIX_MB, "a")),
  ),
  "/streamed-big": (_req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    const piece = "a".repeat(64 * 1024);
    for (let sent = 0; sent < SIX_MB; sent += piece.length) res.write(piece);
    res.end();
  },
  "/slow": () => undefined,
  "/gzip-stall": (_req, res) => {
    res.writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" });
    res.write(gzipSync(Buffer.from("Apex costs $249")).subarray(0, 10));
  },
  "/odd-charset": send(200, { "content-type": "text/plain; charset=x-not-a-charset" }, "Apex"),
  "/to-nowhere": send(302, {}),
  // Bodies that never end: a client that waits for them, or keeps them open, hangs.
  "/image-stall": stall(200, { "content-type": "image/png" }),
  "/redirect-stall": stall(302, { location: "/article" }),
  "/missing-stall": stall(404, { "content-type": "text/html" }),
};

/** Sockets of the stalled responses, by path, resolved once the client closes them. */
const stalledSockets = new Map<string, Promise<void>>();

function stall(status: number, headers: Record<string, string>): Route {
  return (req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    stalledSockets.set(path, new Promise((resolve) => req.socket.once("close", () => resolve())));
    res.writeHead(status, headers);
    res.write("x".repeat(1_024));
  };
}

/** Resolves true when the client closed the stalled response at `path` within `ms`. */
async function closedWithin(path: string, ms: number): Promise<boolean> {
  const closed = stalledSockets.get(path)?.then(() => true) ?? Promise.resolve(false);
  return Promise.race([closed, new Promise<boolean>((resolve) => setTimeout(resolve, ms, false))]);
}

/** The loopback test server stands in for a public host; every other address keeps the real policy. */
const HOSTS: Readonly<Record<string, string>> = {
  "public.test": "127.0.0.1",
  "internal.test": "10.0.0.5",
};
const testDeps: Partial<FetchDeps> = {
  resolve: async (host) => {
    const address = HOSTS[host];
    return address ? [{ address, family: 4 }] : [];
  },
  isBlocked: (address) => address !== "127.0.0.1" && isBlockedAddress(address),
  ports: "any",
};

let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    const route = ROUTES[new URL(req.url ?? "/", "http://x").pathname];
    if (route) route(req, res);
    else send(404, {})(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://public.test:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

/** The JSON lines the logger wrote (stdout and stderr), silenced. */
let logLines: () => Record<string, unknown>[] = () => [];

beforeEach(() => {
  const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  logLines = () =>
    [...stdout.mock.calls, ...stderr.mock.calls].map(
      ([line]) => JSON.parse(String(line)) as Record<string, unknown>,
    );
});

afterEach(() => {
  vi.restoreAllMocks();
});

const refused = (reason: string) => ({ code: "VALIDATION", details: { reason } });

describe("fetchUrl SSRF guard (FR-SEED-04, ARCHITECTURE.md section 10.2)", () => {
  it.each(["http://127.0.0.1/", "http://10.0.0.5/", "http://169.254.169.254/", "http://[::1]/"])(
    "refuses %s before connecting",
    async (url) => {
      await expect(fetchUrl(url)).rejects.toMatchObject(refused("blocked_address"));
    },
  );

  it("refuses a public URL that redirects to a blocked address", async () => {
    await expect(fetchUrl(`${base}/to-metadata`, testDeps)).rejects.toMatchObject(
      refused("blocked_address"),
    );
    await expect(fetchUrl(`${base}/to-internal`, testDeps)).rejects.toMatchObject(
      refused("blocked_address"),
    );
  });

  it.each([
    "ftp://example.com/file.txt",
    "file:///etc/passwd",
    "http://user:secret@example.com/",
    "http://example.com:22/",
    "http://localhost/",
    "http://metadata.google.internal/",
  ])("refuses %s by scheme, credentials, port or host name", async (url) => {
    await expect(fetchUrl(url)).rejects.toMatchObject(refused("blocked_address"));
  });

  it("never follows a redirect from https down to http", () => {
    const from = new URL("https://news.example.com/a");

    expect(() => redirectTarget(from, "http://news.example.com/b", { ports: "any" })).toThrow(
      "This address can't be fetched.",
    );
    expect(redirectTarget(from, "/b", { ports: "any" }).toString()).toBe(
      "https://news.example.com/b",
    );
  });
});

describe("fetchUrl transport limits", () => {
  it("uses the documented defaults: 10 s, 5 MB, 3 redirects, ports 80/443/8080/8443", () => {
    expect(DEFAULT_FETCH_DEPS).toMatchObject({
      timeoutMs: 10_000,
      maxBytes: 5_242_880,
      maxRedirects: 3,
      ports: [80, 443, 8080, 8443],
    });
  });

  it("follows a redirect and returns the final URL with the decoded text", async () => {
    const page = await fetchUrl(`${base}/to-article`, testDeps);

    expect(page).toMatchObject({
      finalUrl: `${base}/article`,
      contentType: "text/html",
      text: "<p>Apex costs $249</p>",
      redirects: 1,
    });
  });

  it("gives up after 3 redirects", async () => {
    await expect(fetchUrl(`${base}/loop`, testDeps)).rejects.toMatchObject(refused("fetch_failed"));
  });

  it("times out a server that never answers", async () => {
    await expect(fetchUrl(`${base}/slow`, { ...testDeps, timeoutMs: 300 })).rejects.toMatchObject(
      refused("fetch_timeout"),
    );
  });

  it("times out a compressed body that stops arriving", async () => {
    await expect(
      fetchUrl(`${base}/gzip-stall`, { ...testDeps, timeoutMs: 300 }),
    ).rejects.toMatchObject(refused("fetch_timeout"));
  });

  it.each(["/declared-big", "/streamed-big", "/gzip-bomb"])(
    "caps %s at 5 MB with 413 LIMIT_EXCEEDED",
    async (path) => {
      await expect(fetchUrl(`${base}${path}`, testDeps)).rejects.toMatchObject({
        code: "LIMIT_EXCEEDED",
        status: 413,
        details: { reason: "response_too_large", max: 5_242_880 },
      });
    },
  );

  it("returns readable article text for a URL seed", async () => {
    const seed = await fetchUrlSafely(`${base}/review`, testDeps);

    expect(seed).toMatchObject({ title: "Apex review", contentType: "application/xhtml+xml" });
    expect(seed.text).toContain("The Apex costs $249 and the grip runs thin.");
    expect(seed.text).not.toContain("Home");
    expect(seed.fetchedAt).toBeInstanceOf(Date);
  });

  it("accepts only HTML, XHTML, plain text and Markdown responses", async () => {
    await expect(fetchUrl(`${base}/image`, testDeps)).rejects.toMatchObject(
      refused("unsupported_content_type"),
    );
    await expect(fetchUrl(`${base}/notes.md`, testDeps)).resolves.toMatchObject({
      contentType: "text/markdown",
      text: "# Apex",
    });
  });

  it("decodes a response with an unknown charset as UTF-8", async () => {
    await expect(fetchUrl(`${base}/odd-charset`, testDeps)).resolves.toMatchObject({
      contentType: "text/plain",
      text: "Apex",
    });
  });

  it.each(["/missing", "/to-nowhere"])(
    "fails %s (an error status or a redirect without Location)",
    async (path) => {
      await expect(fetchUrl(`${base}${path}`, testDeps)).rejects.toMatchObject(
        refused("fetch_failed"),
      );
    },
  );

  it("asks for a full address when the text is not a URL", async () => {
    await expect(fetchUrl("example dot com")).rejects.toMatchObject({
      message: "Enter a full http:// or https:// address.",
      details: { reason: "fetch_failed" },
    });
  });

  it("resolves host names with the system resolver by default", async () => {
    const addresses = await DEFAULT_FETCH_DEPS.resolve("localhost");

    expect(addresses.length).toBeGreaterThan(0);
    expect(addresses.every((a) => a.family === 4 || a.family === 6)).toBe(true);
  });
});

describe("fetchUrl deadline, address fallback, unread bodies and logs (T1.8)", () => {
  /** A second loopback address at the test server's port (all of 127/8 is local on Linux, Windows). */
  const SIDE: ResolvedAddress = { address: "127.0.0.2", family: 4 };
  const SERVER: ResolvedAddress = { address: "127.0.0.1", family: 4 };
  const resolvingTo = (...addresses: ResolvedAddress[]): Partial<FetchDeps> => ({
    ...testDeps,
    resolve: async () => addresses,
    isBlocked: (address) =>
      ![SIDE.address, SERVER.address].includes(address) && isBlockedAddress(address),
  });

  /** A TCP server on SIDE at the test server's port, or null where SIDE cannot be bound (macOS). */
  async function sideServer(onConnection: (socket: Socket) => void): Promise<TcpServer | null> {
    const side = createTcpServer(onConnection);
    return new Promise((resolve) => {
      side.once("error", () => resolve(null));
      side.listen((server.address() as AddressInfo).port, SIDE.address, () => resolve(side));
    });
  }

  const closeSide = (side: TcpServer): Promise<void> =>
    new Promise((resolve) => side.close(() => resolve()));

  /**
   * SIDE refuses connections: bound and closed just now, so nothing listens there. Hermetic,
   * unlike an address that merely happens to be unused.
   */
  let refusing = false;
  beforeAll(async () => {
    const probe = await sideServer(() => undefined);
    if (probe) await closeSide(probe);
    refusing = probe !== null;
  });
  const UNREACHABLE = SIDE;

  it("keeps the DNS lookup under the fetch deadline", async () => {
    const silentDns: Partial<FetchDeps> = {
      ...testDeps,
      resolve: () => new Promise(() => undefined),
      timeoutMs: 300,
    };

    const { ms, error } = await timed(() => fetchUrl(`${base}/article`, silentDns), 1);

    expect(error).toMatchObject(refused("fetch_timeout"));
    expect(ms).toBeLessThan(2_000);
  }, 10_000);

  it("tries the next vetted address when one cannot be reached", async (ctx) => {
    if (!refusing) ctx.skip();

    await expect(
      fetchUrl(`${base}/article`, resolvingTo(UNREACHABLE, SERVER)),
    ).resolves.toMatchObject({ text: "<p>Apex costs $249</p>" });
  });

  it("gives an address that never answers only its slice of the deadline, then tries the next (T1.9)", async (ctx) => {
    const held = new Set<Socket>();
    const silent = await sideServer((socket) => void held.add(socket));
    if (!silent) return ctx.skip();
    try {
      const { ms, value, error } = await timed(
        () => fetchUrl(`${base}/article`, { ...resolvingTo(SIDE, SERVER), timeoutMs: 4_000 }),
        1,
      );

      expect(error).toBeUndefined();
      expect(value).toMatchObject({ text: "<p>Apex costs $249</p>" });
      // The silent address was tried first and given half of the 4 s (the 2 s floor), not all of it.
      expect(held.size).toBe(1);
      expect(ms).toBeGreaterThanOrEqual(1_900);
    } finally {
      for (const socket of held) socket.destroy();
      await closeSide(silent);
    }
  }, 10_000);

  it("opens a new connection per request, so no pooled socket serves an address it did not vet", async (ctx) => {
    if (!refusing) ctx.skip();
    await fetchUrl(`${base}/article`, testDeps);

    await expect(fetchUrl(`${base}/article`, resolvingTo(UNREACHABLE))).rejects.toMatchObject(
      refused("fetch_failed"),
    );
  });

  it("keeps the connection error as the cause of fetch_failed", async (ctx) => {
    if (!refusing) ctx.skip();

    const error = await fetchUrl(`${base}/article`, resolvingTo(UNREACHABLE)).catch(
      (failure: unknown) => failure,
    );

    expect(error).toMatchObject(refused("fetch_failed"));
    expect((error as Error).cause).toBeInstanceOf(Error);
  });

  it("refuses an unsupported content type from the headers and closes the unread body", async () => {
    const { ms, error } = await timed(
      () => fetchUrl(`${base}/image-stall`, { ...testDeps, timeoutMs: 5_000 }),
      1,
    );

    expect(error).toMatchObject(refused("unsupported_content_type"));
    expect(ms).toBeLessThan(2_000);
    expect(await closedWithin("/image-stall", 1_000)).toBe(true);
  }, 10_000);

  it.each(["/redirect-stall", "/missing-stall"])(
    "closes the unread body of %s instead of draining it",
    async (path) => {
      await fetchUrl(`${base}${path}`, testDeps).catch(() => undefined);

      expect(await closedWithin(path, 1_000)).toBe(true);
    },
    10_000,
  );

  it("logs the host and outcome of every fetch, never its query string", async () => {
    await fetchUrl(`${base}/article?token=secret-value`, testDeps);
    await fetchUrl("http://10.0.0.5/admin?token=secret-value").catch(() => undefined);

    const lines = logLines();
    expect(lines).toContainEqual(
      expect.objectContaining({ msg: "url fetch", host: "public.test", outcome: "ok" }),
    );
    expect(lines).toContainEqual(
      expect.objectContaining({ msg: "url fetch", host: "10.0.0.5", outcome: "blocked_address" }),
    );
    expect(JSON.stringify(lines)).not.toContain("secret-value");
  });
});
