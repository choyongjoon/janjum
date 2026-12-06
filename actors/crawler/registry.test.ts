// Keeps the cafe registry, the crawler files and the daily sync workflow in
// step, so adding a cafe can't silently skip one of them.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AVAILABLE_CAFES } from "../../shared/constants";

const crawlerDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(crawlerDir, "../..");
const workflow = readFileSync(
  path.join(repoRoot, ".github/workflows/daily-data-sync.yml"),
  "utf8"
);

// Their sites block GitHub's runners, so they sync from the local Mac
// fallback instead of the daily-data-sync workflow.
const NOT_IN_GITHUB_ACTIONS = ["compose", "oozy", "twosome"];

const CRAWLER_FILE_REGEX = /^(.+)-crawler\.ts$/;
const OPTION_LINE_REGEX = /^\s+- ["']?([\w-]+)["']?\s*$/;
const LIST_OR_COMMENT_REGEX = /^\s+(-|#)/;
const MATRIX_REGEX = /fromJSON\('(\[[^\]]*\])'\)/;
const DIRECT_RUN_GUARD_REGEX =
  /import\.meta\.url === `file:\/\/\$\{process\.argv\[1\]\}`/;

const slugs = Object.keys(AVAILABLE_CAFES);

function dispatchOptions(): string[] {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => line.trim() === "options:");
  const options: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!LIST_OR_COMMENT_REGEX.test(line)) {
      break;
    }
    const option = line.match(OPTION_LINE_REGEX)?.[1];
    if (option && option !== "all") {
      options.push(option);
    }
  }
  return options;
}

function matrixCafes(): string[] {
  const json = workflow.match(MATRIX_REGEX)?.[1];
  return json ? (JSON.parse(json) as string[]) : [];
}

describe("cafe registry", () => {
  it("uses each AVAILABLE_CAFES key as its slug", () => {
    for (const [key, cafe] of Object.entries(AVAILABLE_CAFES)) {
      expect(cafe.slug).toBe(key);
    }
  });

  it("has exactly one <slug>-crawler.ts per cafe (crawl.ts spawns it)", () => {
    const crawlerSlugs = readdirSync(crawlerDir)
      .map((file) => file.match(CRAWLER_FILE_REGEX)?.[1])
      .filter((slug): slug is string => Boolean(slug));
    expect(crawlerSlugs.sort()).toEqual([...slugs].sort());
  });

  it("loads every crawler module in tests (parsers stay testable offline)", async () => {
    for (const slug of slugs) {
      await expect(
        import(`./${slug}-crawler.ts`),
        `${slug}-crawler.ts`
      ).resolves.toBeDefined();
    }
  }, 60_000);

  it("makes every crawler runnable as a script", () => {
    for (const slug of slugs) {
      const source = readFileSync(
        path.join(crawlerDir, `${slug}-crawler.ts`),
        "utf8"
      );
      expect(source, `${slug}-crawler.ts`).toMatch(DIRECT_RUN_GUARD_REGEX);
    }
  });
});

describe("daily-data-sync workflow", () => {
  const expected = slugs
    .filter((slug) => !NOT_IN_GITHUB_ACTIONS.includes(slug))
    .sort();

  it("offers every GitHub-synced cafe in the manual dispatch dropdown", () => {
    expect(dispatchOptions().sort()).toEqual(expected);
  });

  it("runs every GitHub-synced cafe in the scheduled matrix", () => {
    expect(matrixCafes().sort()).toEqual(expected);
  });
});
