import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Mirror tsconfig's baseUrl/paths so modules that import "shared/..." or
// "~/..." (crawlerUtils, routes) load in tests too.
const fromRoot = (dir: string) => fileURLToPath(new URL(dir, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^~\//, replacement: fromRoot("./src/") },
      { find: /^shared\//, replacement: fromRoot("./shared/") },
      {
        find: /^convex\/_generated\//,
        replacement: fromRoot("./convex/_generated/"),
      },
    ],
  },
  test: {
    environment: "node",
    include: [
      "actors/**/*.{test,spec}.{js,ts}",
      "convex/**/*.{test,spec}.{js,ts}",
      "src/**/*.{test,spec}.{js,ts}",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      reportsDirectory: "./coverage",
      include: ["actors/**/*.ts", "shared/**/*.ts", "src/**/*.ts"],
      exclude: [
        "**/*.test.ts",
        "**/*.spec.ts",
        "**/types.ts",
        "**/*.d.ts",
        "tests/**",
      ],
      thresholds: {
        global: {
          branches: 70,
          functions: 70,
          lines: 70,
          statements: 70,
        },
      },
    },
  },
});
