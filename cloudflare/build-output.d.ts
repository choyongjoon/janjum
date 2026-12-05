// The Nitro server bundle `pnpm build` writes (cloudflare-module preset).
declare module "*/.output/server/index.mjs" {
  const app: {
    fetch: (
      request: Request,
      env: object,
      ctx: { waitUntil: (promise: Promise<unknown>) => void }
    ) => Promise<Response>;
  };
  export default app;
}
