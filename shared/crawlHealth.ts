import fs from "node:fs";
import path from "node:path";
import { logger } from "./logger";

// Signals that a crawler no longer matches its cafe's site: a category that
// came back empty, a menu tab the crawler doesn't know, or a crawl that
// dropped a large share of the cafe's products. Each one is
// - logged as a warning starting with CRAWL_MISMATCH_MARKER,
// - a GitHub Actions warning annotation when running there, so the daily
//   run's annotations list them, and
// - a line in crawler-outputs/mismatches.txt, which scripts/dataSyncProdAll.sh
//   prints at the end of a local sync.

export const CRAWL_MISMATCH_MARKER = "CRAWL MISMATCH";

const mismatchFile = () =>
  path.join(
    process.cwd(),
    "actors",
    "crawler",
    "crawler-outputs",
    "mismatches.txt"
  );

const NEWLINE_REGEX = /\r?\n/g;
const WHITESPACE_REGEX = /\s+/g;

export function reportCrawlMismatch(cafe: string, message: string) {
  const text = message.replace(NEWLINE_REGEX, " ");
  logger.warn(`⚠️ ${CRAWL_MISMATCH_MARKER} [${cafe}] ${text}`);

  if (process.env.GITHUB_ACTIONS === "true") {
    process.stdout.write(
      `::warning title=${CRAWL_MISMATCH_MARKER} (${cafe})::${text}\n`
    );
  }

  try {
    const file = mismatchFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${cafe}\t${text}\n`);
  } catch (error) {
    logger.warn(`Could not record crawl mismatch: ${error}`);
  }
}

/** Log a category's product count, flagging one that came back empty. */
export function logCategoryCount(
  cafe: string,
  category: string,
  count: number
) {
  logger.info(`📋 ${category}: ${count} products`);
  if (count === 0) {
    reportCrawlMismatch(
      cafe,
      `"${category}" returned 0 products (its URL or page structure may have changed)`
    );
  }
}

const normalizeLabel = (label: string) =>
  label.replace(WHITESPACE_REGEX, "").toLowerCase();

/**
 * Flag menu tabs on the site that the crawler neither crawls nor knowingly
 * skips, e.g. a new 신메뉴 or seasonal tab.
 */
export function reportUnknownTabs(
  cafe: string,
  siteTabs: Iterable<string>,
  knownTabs: Iterable<string>
) {
  const known = new Set([...knownTabs].map(normalizeLabel));
  const unknown = [
    ...new Set(
      [...siteTabs]
        .map((tab) => tab.replace(WHITESPACE_REGEX, " ").trim())
        .filter((tab) => tab && !known.has(normalizeLabel(tab)))
    ),
  ];
  if (unknown.length > 0) {
    reportCrawlMismatch(
      cafe,
      `site menu has tab(s) the crawler doesn't know: ${unknown.join(", ")}`
    );
  }
}

// A crawl may lose a few pages to flaky requests, but when a site starts
// blocking (Compose answered 403 to 109 of 231 requests on 2026-12-23) the
// partial result must not be uploaded: the uploader soft-removes every product
// missing from the crawl.
const MAX_FAILED_REQUESTS = 5;
const MAX_FAILED_RATIO = 0.05;

/** Why a crawl with these request stats is too incomplete to upload, if it is. */
export function incompleteCrawlMessage(stats: {
  requestsFailed: number;
  requestsTotal: number;
}): string | undefined {
  const { requestsFailed: failed, requestsTotal: total } = stats;
  if (failed <= MAX_FAILED_REQUESTS && failed <= total * MAX_FAILED_RATIO) {
    return;
  }
  return `${failed} of ${total} requests failed; not saving a partial crawl (the upload would remove the missing products)`;
}
