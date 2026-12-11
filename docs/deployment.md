# Deployment (Cloudflare Workers)

janjum.com runs on Cloudflare Workers. `vite build` uses the Cloudflare Vite
plugin (`@cloudflare/vite-plugin`) to build TanStack Start's server entry,
`src/server.ts`, as the Worker; it wraps Start with
`src/server/edgeWorker.ts` (www redirect, HSTS, cache purge endpoint). The
build writes `dist/` plus `.wrangler/deploy/config.json`, which points
`wrangler deploy` at the generated config, so don't pass `--config`.

## Pipeline

`.github/workflows/deploy.yml` runs on every push to `main`:

1. `convex deploy --cmd "pnpm build"` pushes `convex/` to production and builds
   the site with `VITE_CONVEX_URL` set to the prod deployment.
2. `wrangler deploy --secrets-file …` uploads the Worker and its runtime
   secrets as one version.

The job skips itself (with a warning) until `CONVEX_DEPLOY_KEY` and
`CLOUDFLARE_API_TOKEN` exist.

### GitHub secrets

| Secret | Used for |
| --- | --- |
| `CONVEX_DEPLOY_KEY` | Production deploy key (Convex dashboard → prod → Settings) |
| `CLOUDFLARE_API_TOKEN` | "Edit Cloudflare Workers" API token |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account id |
| `VITE_CLERK_PUBLISHABLE_KEY` | Build time and Worker runtime (Clerk reads it server-side) |
| `CLERK_SECRET_KEY` | Worker runtime |
| `VITE_PUBLIC_POSTHOG_KEY`, `VITE_PUBLIC_POSTHOG_HOST` | Build time |
| `CACHE_PURGE_SECRET` | Worker runtime and the daily sync's purge (any long random string) |

## Caching

Workers Cache (`cache.enabled` in `wrangler.jsonc`) sits in front of the
Worker. `src/server/cachePolicy.ts` sets `CDN-Cache-Control` and `Cache-Tag`
on signed-out pages; signed-in requests get `private, no-store`. The cache is
per Worker version, so every deploy starts empty.

Workers Cache can only be purged from inside the Worker, so the daily sync
(`scripts/purgeCdnCache.sh`) calls `POST /api/cache/purge` with
`Authorization: Bearer $CACHE_PURGE_SECRET` and a body of
`{"tags": [...]}` or `{"all": true}`.

Static files come from `dist/client` (Workers static assets);
`public/_headers` adds HSTS to them, and `public/.assetsignore` keeps the Vite
manifest private.

## Domains

`janjum.com` and `www.janjum.com` are custom domains on the `janjum` Worker,
added in the Cloudflare dashboard (Workers & Pages → janjum → Domains &
Routes), not in `wrangler.jsonc`: the deploy token doesn't need DNS
permission, and deploys leave dashboard domains alone. The site moved from
Vercel on 2026-12-07.
