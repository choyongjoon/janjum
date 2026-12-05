/**
 * ESM stand-in for `use-sync-external-store/shim` (used by swr via Clerk, and
 * by @tanstack/react-store). The original is CommonJS that calls
 * `require("react")`, which the server bundle turns into a runtime
 * `createRequire` lookup that fails on Cloudflare Workers. React 19 ships
 * useSyncExternalStore itself, so the shim only needs to re-export it.
 */
// biome-ignore lint/performance/noBarrelFile: drop-in replacement for a package entry
export { useSyncExternalStore } from "react";
