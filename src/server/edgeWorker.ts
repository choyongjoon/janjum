/**
 * Cloudflare Worker wrapper around the TanStack Start (Nitro) handler.
 *
 * - Sends `www.` requests to the bare domain, so search engines see one host.
 * - Adds HSTS to every response the Worker serves (static files get it from
 *   `public/_headers`).
 * - Serves `POST /api/cache/purge`, which the daily sync calls to drop
 *   long-cached pages. Workers Cache can only be purged from inside the
 *   Worker (`ctx.cache.purge`), so the purge API lives here.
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
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === CACHE_PURGE_PATH) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "use POST" }, 405);
      }
      return withHsts(await handlePurge(request, env, ctx));
    }

    return withHsts(await app.fetch(request, env, ctx));
  },
});
