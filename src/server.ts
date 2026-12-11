import { getSsrStatus } from "@tanstack/react-router/ssr/server";
import {
  createStartHandler,
  defaultStreamHandler,
  defineHandlerCallback,
} from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import {
  applyPageCachePolicy,
  pageCachePolicy,
  pageCacheTags,
} from "./server/cachePolicy";
import {
  createEdgeWorker,
  type EdgeContext,
  type EdgeEnv,
} from "./server/edgeWorker";

/** The cafe a page's loader returned (the cafe and product routes do). */
const loadedCafeSlug = (matches: { loaderData?: unknown }[]) => {
  for (const match of matches) {
    const data = match.loaderData as
      | { cafe?: { slug?: unknown } | null }
      | undefined;
    const slug = data?.cafe?.slug;
    if (typeof slug === "string") {
      return slug;
    }
  }
};

// Runs after Clerk auth (src/start.ts) and router.load(), right before the page
// streams, so the route's status is known here. Start answers redirects
// before calling this, so redirects never get cache headers.
const streamWithCachePolicy = defineHandlerCallback((ctx) => {
  const { request, router, responseHeaders } = ctx;
  const { pathname } = new URL(request.url);
  const policy = pageCachePolicy({
    method: request.method,
    pathname,
    cookieHeader: request.headers.get("cookie"),
    statusCode: getSsrStatus(router),
    setsCookie: responseHeaders.has("set-cookie"),
  });
  applyPageCachePolicy(
    policy,
    responseHeaders,
    pageCacheTags(pathname, loadedCafeSlug(router.state.matches))
  );
  return defaultStreamHandler(ctx);
});

const startEntry = createServerEntry({
  fetch: createStartHandler(streamWithCachePolicy),
});

/**
 * Cloudflare Worker entry (wrangler.jsonc `main` resolves here through
 * `@tanstack/react-start/server-entry`). The edge wrapper handles www, HSTS,
 * cache purge and query stripping before Start renders the page.
 */
export default createEdgeWorker<EdgeEnv, EdgeContext>({
  fetch: (request) => startEntry.fetch(request),
});
