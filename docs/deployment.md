# Deployment (Cloudflare Workers)

janjum.com runs on Cloudflare Workers. The TanStack Start build uses Nitro's
`cloudflare-module` preset; `cloudflare/worker.ts` wraps it with
`src/server/edgeWorker.ts` (www redirect, HSTS, cache purge endpoint).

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

Repository variable `CLOUDFLARE_SITE_URL` (optional): where the daily sync
sends purges. Set it to the `*.workers.dev` URL before the DNS cutover, and
delete it afterwards (default `https://janjum.com`).

## Caching

Workers Cache (`cache.enabled` in `wrangler.jsonc`) sits in front of the
Worker. `src/server/cachePolicy.ts` sets `CDN-Cache-Control` and `Cache-Tag`
on signed-out pages; signed-in requests get `private, no-store`. The cache is
per Worker version, so every deploy starts empty.

Workers Cache can only be purged from inside the Worker, so the daily sync
(`scripts/purgeCdnCache.sh`) calls `POST /api/cache/purge` with
`Authorization: Bearer $CACHE_PURGE_SECRET` and a body of
`{"tags": [...]}` or `{"all": true}`.

Static files come from `.output/public` through the assets binding;
`public/_headers` adds HSTS to them, and `public/.assetsignore` keeps the Vite
manifest private.

## DNS cutover

The janjum.com zone is already on Cloudflare (records point at Vercel, DNS
only). To switch:

1. Check the site on the `*.workers.dev` URL.
2. Delete the `janjum.com` A record and the `www` CNAME that point at Vercel.
3. Uncomment `routes` in `wrangler.jsonc` and deploy; Cloudflare creates the
   custom-domain records and certificates.
4. Delete the `CLOUDFLARE_SITE_URL` variable, disconnect the Vercel project's
   Git integration, and drop the Vercel-only code (`nitro.config.ts`, the
   `VERCEL` target switch in `vite.config.ts`, `Vercel-*` headers in
   `cachePolicy.ts`, the Vercel part of `purgeCdnCache.sh`, `VERCEL_*`
   secrets).

Rollback before step 4: put the two Vercel DNS records back.
