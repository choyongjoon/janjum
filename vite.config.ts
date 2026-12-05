import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

// Helper function for manual chunk splitting to reduce complexity
function getManualChunks(id: string) {
  if (id.includes("node_modules")) {
    return getVendorChunk(id);
  }
}

function getVendorChunk(id: string) {
  if (id.includes("convex")) {
    return "vendor-convex";
  }
  if (id.includes("@clerk") || id.includes("clerk")) {
    return "vendor-clerk";
  }
  if (id.includes("@tanstack")) {
    return "vendor-tanstack";
  }
  if (id.includes("react") || id.includes("react-dom")) {
    return "vendor-react";
  }
  if (id.includes("posthog")) {
    return "vendor-posthog";
  }
  return "vendor";
}

const USE_SYNC_EXTERNAL_STORE_SHIM =
  /^use-sync-external-store\/shim(\/index\.js)?$/;

export default defineConfig({
  server: {
    port: 3000,
  },
  resolve: {
    alias: [
      {
        find: USE_SYNC_EXTERNAL_STORE_SHIM,
        replacement: fileURLToPath(
          new URL(
            "./cloudflare/use-sync-external-store-shim.ts",
            import.meta.url
          )
        ),
      },
    ],
  },
  build: {
    // Disable sourcemaps in production for smaller bundles
    sourcemap: process.env.NODE_ENV !== "production",

    // Advanced chunk splitting for better caching and loading
    rolldownOptions: {
      output: {
        manualChunks: getManualChunks,
      },
    },
  },
  plugins: [
    tsConfigPaths({
      projects: ["./tsconfig.json"],
    }),
    tanstackStart({
      customViteReactPlugin: true,
      // Cloudflare Workers (wrangler.jsonc). Vercel sets VERCEL=1 in its builds,
      // so the Vercel deployment keeps working until DNS moves to Cloudflare.
      target: process.env.VERCEL ? "vercel" : "cloudflare-module",
    }),
    viteReact(),
    tailwindcss(),
  ],
});
