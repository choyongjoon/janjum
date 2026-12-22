import { describe, expect, it, vi } from "vitest";
import {
  CACHE_PURGE_PATH,
  createEdgeWorker,
  type EdgeContext,
  HSTS_HEADER_VALUE,
  parsePurgeRequest,
  secretsMatch,
  stripUnusedQueryParams,
} from "./edgeWorker";

const SECRET = "test-purge-secret";

const makeContext = (success = true) => {
  const purge = vi.fn(() => Promise.resolve({ success }));
  const ctx: EdgeContext = { cache: { purge }, waitUntil: vi.fn() };
  return { ctx, purge };
};

const app = {
  fetch: vi.fn(() =>
    Promise.resolve(new Response("page", { headers: { "X-App": "1" } }))
  ),
};
const worker = createEdgeWorker(app);
const env = { CACHE_PURGE_SECRET: SECRET };

const purgeRequest = (body: unknown, token = SECRET) =>
  new Request(`https://janjum.com${CACHE_PURGE_PATH}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

describe("secretsMatch", () => {
  it("accepts only the exact secret", () => {
    expect(secretsMatch(SECRET, SECRET)).toBe(true);
    expect(secretsMatch(`${SECRET}x`, SECRET)).toBe(false);
    expect(secretsMatch(SECRET.slice(1), SECRET)).toBe(false);
    expect(secretsMatch("", SECRET)).toBe(false);
  });
});

describe("parsePurgeRequest", () => {
  it("reads tags or purge-everything", () => {
    expect(parsePurgeRequest({ tags: ["cafe-mega"] })).toEqual({
      tags: ["cafe-mega"],
    });
    expect(parsePurgeRequest({ all: true })).toEqual({
      purgeEverything: true,
    });
  });

  it("rejects anything else", () => {
    expect(parsePurgeRequest(null)).toBeNull();
    expect(parsePurgeRequest({ tags: [] })).toBeNull();
    expect(parsePurgeRequest({ tags: [1] })).toBeNull();
    expect(parsePurgeRequest({ all: "yes" })).toBeNull();
  });
});

describe("createEdgeWorker", () => {
  it("passes pages through with HSTS", async () => {
    const { ctx } = makeContext();
    const response = await worker.fetch(
      new Request("https://janjum.com/cafe/mega"),
      env,
      ctx
    );
    expect(await response.text()).toBe("page");
    expect(response.headers.get("X-App")).toBe("1");
    expect(response.headers.get("Strict-Transport-Security")).toBe(
      HSTS_HEADER_VALUE
    );
  });

  it("redirects www to the bare domain", async () => {
    const { ctx } = makeContext();
    const response = await worker.fetch(
      new Request("https://www.janjum.com/cafe/mega?x=1"),
      env,
      ctx
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe(
      "https://janjum.com/cafe/mega?x=1"
    );
    // The cache key has no host: a cached www redirect would loop on the apex.
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("purges the requested tags", async () => {
    const { ctx, purge } = makeContext();
    const response = await worker.fetch(
      purgeRequest({ tags: ["cafe-mega", "cross-cafe"] }),
      env,
      ctx
    );
    expect(response.status).toBe(200);
    expect(purge).toHaveBeenCalledWith({ tags: ["cafe-mega", "cross-cafe"] });
  });

  it("refuses a wrong secret", async () => {
    const { ctx, purge } = makeContext();
    const response = await worker.fetch(
      purgeRequest({ all: true }, "wrong"),
      env,
      ctx
    );
    expect(response.status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });

  it("refuses to purge when no secret is configured", async () => {
    const { ctx, purge } = makeContext();
    const response = await worker.fetch(purgeRequest({ all: true }), {}, ctx);
    expect(response.status).toBe(503);
    expect(purge).not.toHaveBeenCalled();
  });

  it("reports a failed purge", async () => {
    const { ctx } = makeContext(false);
    const response = await worker.fetch(purgeRequest({ all: true }), env, ctx);
    expect(response.status).toBe(502);
  });

  it("only accepts POST on the purge path", async () => {
    const { ctx } = makeContext();
    const response = await worker.fetch(
      new Request(`https://janjum.com${CACHE_PURGE_PATH}`),
      env,
      ctx
    );
    expect(response.status).toBe(405);
  });
});

describe("stripUnusedQueryParams", () => {
  const strip = (url: string, method = "GET") =>
    stripUnusedQueryParams(new Request(url, { method }));

  it("drops parameters no page reads", () => {
    expect(strip("https://janjum.com/cafe/mega?fbclid=abc")).toBe(
      "https://janjum.com/cafe/mega"
    );
    expect(strip("https://janjum.com/?x=1&utm_source=kakao")).toBe(
      "https://janjum.com/?utm_source=kakao"
    );
    expect(strip("https://janjum.com/cafe/mega?order=latest&_=123")).toBe(
      "https://janjum.com/cafe/mega?order=latest"
    );
  });

  it("leaves page, analytics and sign-in parameters alone", () => {
    expect(strip("https://janjum.com/cafe/mega")).toBeNull();
    expect(strip("https://janjum.com/search?searchTerm=latte")).toBeNull();
    expect(
      strip("https://janjum.com/cafe/mega?category=coffee&order=latest")
    ).toBeNull();
    expect(strip("https://janjum.com/?utm_campaign=x")).toBeNull();
    expect(strip("https://janjum.com/?__clerk_handshake=x")).toBeNull();
    expect(strip("https://janjum.com/?redirect_url=%2Fprofile")).toBeNull();
  });

  it("leaves non-page requests alone", () => {
    expect(strip("https://janjum.com/_serverFn/abc?createServerFn")).toBeNull();
    expect(strip("https://janjum.com/api/cache/purge?x=1")).toBeNull();
    expect(strip("https://janjum.com/oauth-callback?code=1")).toBeNull();
    expect(strip("https://janjum.com/cafe/mega?x=1", "POST")).toBeNull();
  });

  it("redirects through the worker without rendering", async () => {
    app.fetch.mockClear();
    const { ctx } = makeContext();
    const response = await worker.fetch(
      new Request("https://janjum.com/cafe/mega?fbclid=abc"),
      env,
      ctx
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(
      "https://janjum.com/cafe/mega"
    );
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(app.fetch).not.toHaveBeenCalled();
  });
});
