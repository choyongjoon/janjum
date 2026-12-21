import fs from "node:fs";
import path from "node:path";

/**
 * Where crawl, categorize, events and upload hand files to each other.
 * Scripts run from the repository root.
 */
export const CRAWLER_OUTPUT_DIR = path.join(
  process.cwd(),
  "actors",
  "crawler",
  "crawler-outputs"
);

/** Marker files (one per cafe slug) for `scripts/purgeCdnCache.sh`. */
export const CHANGED_CAFES_DIR = path.join(CRAWLER_OUTPUT_DIR, "changed");

/** The cafe's most recently written crawl result, or null without one. */
export function findLatestProductsFile(
  cafeSlug: string,
  outputDir = CRAWLER_OUTPUT_DIR
): string | null {
  if (!fs.existsSync(outputDir)) {
    return null;
  }

  const [latest] = fs
    .readdirSync(outputDir)
    .filter(
      (file) =>
        file.startsWith(`${cafeSlug}-products-`) && file.endsWith(".json")
    )
    .map((file) => {
      const filePath = path.join(outputDir, file);
      return { path: filePath, mtime: fs.statSync(filePath).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  return latest?.path ?? null;
}
