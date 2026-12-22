/**
 * Cloudflare Worker wrapper around the TanStack Start handler (src/server.ts).
 *
 * - Sends `www.` requests to the bare domain, so search engines see one host.
 * - Adds HSTS to every response the Worker serves (static files get it from
 *   `public/_headers`).
 * - Serves `POST /api/cache/purge`, which the daily sync calls to drop
 *   long-cached pages. Workers Cache can only be purged from inside the
 *   Worker (`ctx.cache.purge`), so the purge API lives here.
 * - Redirects page URLs with query parameters the site doesn't use to the
 *   URL without them (see `stripUnusedQueryParams`).
 *
 * Workers Cache (`cache.enabled` in wrangler.jsonc) sits in front of this
 * Worker and stores the pages that `src/server/cachePolicy.ts` marks public.
 */

// Two years, without includeSubDomains/preload: clkmail.janjum.com is a
// third-party click-tracking domain whose TLS setup we don't control.
export const HSTS_HEADER_VALUE = "max-age=63072000";

export const CACHE_PURGE_PATH = "/api/cache/purge";

const WWW_PREFIX = "www.";
const BEARER_PREFIX = "Bearer ";
const MAX_PURGE_TAGS = 1000;

interface CachePurgeOptions {
  pathPrefixes?: string[];
  purgeEverything?: boolean;
  tags?: string[];
}

interface CachePurgeResult {
  errors?: { code: number; message: string }[];
  success: boolean;
}

/** The part of `ExecutionContext` this wrapper uses. */
export interface EdgeContext {
  cache?: {
    purge: (options: CachePurgeOptions) => Promise<CachePurgeResult>;
  };
  waitUntil: (promise: Promise<unknown>) => void;
}

export interface EdgeEnv {
  CACHE_PURGE_SECRET?: string;
}

export interface FetchHandler<Env, Ctx> {
  fetch: (request: Request, env: Env, ctx: Ctx) => Promise<Response> | Response;
}

/**
 * Query parameters that change what a page renders (`/search` reads
 * `searchTerm`; `/cafe/$slug` reads `category` and `order`).
 */
const PAGE_QUERY_PARAMS = new Set(["searchTerm", "category", "order"]);

/**
 * Kept so links keep working as their senders meant: `utm_*` for analytics,
 * `__clerk*` and `redirect_url` for Clerk's sign-in flow.
 */
const KEPT_QUERY_PARAM_PATTERN = /^(?:utm_|__clerk)|^redirect_url$/;

/** Not pages: server functions, APIs, and sign-in callbacks. */
const UNTOUCHED_PATH_PATTERN = /^\/(?:_serverFn|api|oauth-callback)(?:\/|$)/;

/**
 * Workers Cache leaves the host out of its cache key, so a cached
 * `www.janjum.com/x` → `janjum.com/x` redirect would be served for
 * `janjum.com/x` too: a redirect to itself, looping until the browser gives up.
 * Cloudflare caches a 301 without Cache-Control by default, so say no-store.
 */
const WWW_REDIRECT_CACHE_CONTROL = "private, no-store";

/** Long enough that a crawler retrying the same junk URL is served from cache. */
const STRIP_REDIRECT_CACHE_CONTROL = "public, max-age=86400";

/**
 * The page URL without query parameters no page reads, or null when nothing
 * would change.
 *
 * Workers Cache keys on the full URL, so `/cafe/x?fbclid=…` or a crawler's
 * random cache-buster misses the cache and renders the page again (Worker CPU
 * plus Convex queries). Redirecting to the clean URL costs one tiny Worker run
 * per junk URL, and the redirect itself is cached.
 */
export const stripUnusedQueryParams = (request: Request) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }
  const url = new URL(request.url);
  if (!url.search || UNTOUCHED_PATH_PATTERN.test(url.pathname)) {
    return null;
  }
  const unused = [...url.searchParams.keys()].filter(
    (key) => !(PAGE_QUERY_PARAMS.has(key) || KEPT_QUERY_PARAM_PATTERN.test(key))
  );
  if (unused.length === 0) {
    return null;
  }
  for (const key of unused) {
    url.searchParams.delete(key);
  }
  return url.toString();
};

const encoder = new TextEncoder();

/** Compares two secrets without leaking where they differ through timing. */
export const secretsMatch = (given: string, expected: string) => {
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  let diff = a.length === b.length ? 0 : 1;
  for (const [index, byte] of b.entries()) {
    diff = Math.max(diff, Math.abs(byte - (a[index] ?? -1)));
  }
  return diff === 0;
};

const jsonResponse = (body: unknown, status: number) =>
  Response.json(body, { status });

/**
 * Body: `{ "tags": ["cafe-starbucks", "cross-cafe"] }` purges those tags,
 * `{ "all": true }` purges everything.
 */
export const parsePurgeRequest = (body: unknown): CachePurgeOptions | null => {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { all, tags } = body as { all?: unknown; tags?: unknown };
  if (all === true) {
    return { purgeEverything: true };
  }
  const isTagList =
    Array.isArray(tags) &&
    tags.length > 0 &&
    tags.length <= MAX_PURGE_TAGS &&
    tags.every((tag) => typeof tag === "string" && tag.length > 0);
  return isTagList ? { tags: tags as string[] } : null;
};

const handlePurge = async (
  request: Request,
  env: EdgeEnv,
  ctx: EdgeContext
) => {
  const secret = env.CACHE_PURGE_SECRET;
  if (!secret) {
    return jsonResponse({ error: "CACHE_PURGE_SECRET is not set" }, 503);
  }
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith(BEARER_PREFIX)
    ? authorization.slice(BEARER_PREFIX.length)
    : "";
  if (!secretsMatch(token, secret)) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "body must be JSON" }, 400);
  }
  const options = parsePurgeRequest(body);
  if (!options) {
    return jsonResponse(
      { error: 'expected { "tags": [...] } or { "all": true }' },
      400
    );
  }
  if (!ctx.cache) {
    return jsonResponse({ error: "Workers Cache is not enabled" }, 501);
  }

  const result = await ctx.cache.purge(options);
  return jsonResponse(result, result.success ? 200 : 502);
};

const withHsts = (response: Response) => {
  if (response.headers.has("strict-transport-security")) {
    return response;
  }
  // Responses from fetch() can have immutable headers; copy before editing.
  const copy = new Response(response.body, response);
  copy.headers.set("Strict-Transport-Security", HSTS_HEADER_VALUE);
  return copy;
};

export const createEdgeWorker = <Env extends EdgeEnv, Ctx extends EdgeContext>(
  app: FetchHandler<Env, Ctx>
): FetchHandler<Env, Ctx> => ({
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.hostname.startsWith(WWW_PREFIX)) {
      url.hostname = url.hostname.slice(WWW_PREFIX.length);
      return new Response(null, {
        status: 301,
        headers: {
          Location: url.toString(),
          "Cache-Control": WWW_REDIRECT_CACHE_CONTROL,
        },
      });
    }

    if (url.pathname === CACHE_PURGE_PATH) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "use POST" }, 405);
      }
      return withHsts(await handlePurge(request, env, ctx));
    }

    const cleanUrl = stripUnusedQueryParams(request);
    if (cleanUrl) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: cleanUrl,
          "Cache-Control": STRIP_REDIRECT_CACHE_CONTROL,
          "Strict-Transport-Security": HSTS_HEADER_VALUE,
        },
      });
    }

    return withHsts(await app.fetch(request, env, ctx));
  },
});
