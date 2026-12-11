import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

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
    tsconfigPaths: true,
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
    // Builds the SSR environment as the Cloudflare Worker (wrangler.jsonc)
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(),
    viteReact(),
    tailwindcss(),
  ],
});
