import fs from "node:fs";
import path from "node:path";
import { type CheerioAPI, load } from "cheerio";
import { type BrowserContext, chromium, type Page } from "playwright";
import { logCategoryCount, reportUnknownTabs } from "../../shared/crawlHealth";
import { logger } from "../../shared/logger";
import type { Nutritions } from "../../shared/nutritions";
import { type Product, writeProductsToJson } from "./crawlerUtils";
import { mapWithConcurrency } from "./httpUtils";

// Listing and detail pages are server-rendered, but the site answers clients
// without its CUPID cookie with a bot-check page that sets the cookie in
// JavaScript and reloads. Pages are loaded in a browser so the check passes,
// then parsed from the HTML. The site can serve the check again mid-crawl, so
// a page that still gets it lets its script run again, and is retried if that
// doesn't help.

// ================================================
// SITE STRUCTURE CONFIGURATION
// ================================================

const SITE_CONFIG = {
  baseUrl: "https://www.theventi.co.kr",
  menuBaseUrl: "https://www.theventi.co.kr/new2022/menu/all.html",
  detailBaseUrl: "https://www.theventi.co.kr/new2022/menu/all-view.new.html",
} as const;

// Tabs in listing order. 신메뉴 comes last: most new items also appear in a
// regular tab, which keeps them under their usual category, but some are
// listed only there.
const MENU_CATEGORIES = [
  { name: "커피", mode: 2 },
  { name: "디카페인", mode: 3 },
  { name: "아이스 블렌디드", mode: 4 },
  { name: "주스/에이드", mode: 5 },
  { name: "버블티/티", mode: 6 },
  { name: "베버리지", mode: 7 },
  { name: "사이드메뉴/RTD", mode: 8 },
  { name: "신메뉴", mode: 1 },
] as const;

const SELECTORS = {
  productLink: 'a[href*="all-view.new.html"]',
  menuTab: 'a[href^="?mode="]',
  detailName: "p.tit",
  detailImage: ".img_bx img",
  detailDescription: ".txt.scroll-con-y",
  nutritionTable: "table.table",
} as const;

// Present on the bot-check page only
const CHALLENGE_MARKER = 'action="/___verify"';

// ================================================
// REGEX PATTERNS
// ================================================

const SERVING_SIZE_REGEX = /([\d,]+(?:\.\d+)?)\s*(ml|g)/i;
const NUMERIC_REGEX = /[\d,]*\.?\d+/;
const UID_REGEX = /uid=(\d+)/;
const CHALLENGE_RELOAD_URL_REGEX = /ckattempt=/;
const WHITESPACE_REGEX = /\s+/g;
const COMMA_REGEX = /,/g;

// Debug pages shorter than this are also logged in full
const MAX_LOGGED_HTML_LENGTH = 4000;

// Descriptions shorter than this are placeholders
const MIN_DESCRIPTION_LENGTH = 6;

// ================================================
// CRAWLER CONFIGURATION
// ================================================

const isTestMode = process.env.CRAWLER_TEST_MODE === "true";
const maxProductsInTestMode = Number.parseInt(
  process.env.CRAWLER_MAX_PRODUCTS || "3",
  10
);

const CRAWLER_CONFIG = {
  concurrency: 3,
  navigationTimeoutMs: 30_000,
  botCheckTimeoutMs: 10_000,
  // Loads of one page, each of which may pass the bot check again
  maxLoadAttempts: 3,
  retryDelayMs: 2000,
  launchOptions: {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
} as const;

// Only the HTML is parsed, so skip loading everything else
const BLOCKED_RESOURCE_TYPES = new Set([
  "image",
  "media",
  "font",
  "stylesheet",
]);

// ================================================
// TYPES
// ================================================

interface ListedProduct {
  categoryName: string;
  uid: string;
}

type NutritionFieldKey =
  | "calories"
  | "sugar"
  | "protein"
  | "saturatedFat"
  | "natrium"
  | "caffeine";

const NUTRITION_FIELD_MAP: {
  keyword: string;
  field: NutritionFieldKey;
  unit: string;
}[] = [
  { keyword: "열량", field: "calories", unit: "kcal" },
  { keyword: "kcal", field: "calories", unit: "kcal" },
  { keyword: "당류", field: "sugar", unit: "g" },
  { keyword: "단백질", field: "protein", unit: "g" },
  { keyword: "포화지방", field: "saturatedFat", unit: "g" },
  { keyword: "나트륨", field: "natrium", unit: "mg" },
  { keyword: "카페인", field: "caffeine", unit: "mg" },
];

// ================================================
// DATA EXTRACTION FUNCTIONS
// ================================================

function parseNumber(text: string): number | undefined {
  const match = text.match(NUMERIC_REGEX);
  return match
    ? Number.parseFloat(match[0].replace(COMMA_REGEX, ""))
    : undefined;
}

// Header "1회 제공량" holds "라지(600ml) 점보(960ml)" or "120 g"; other cells
// hold "18 (18%)" or "고카페인 266"
function extractNutritionData($: CheerioAPI): Nutritions | null {
  const table = $(SELECTORS.nutritionTable).first();
  const headers = table
    .find("thead th")
    .map((_, cell) => $(cell).text().trim())
    .get();
  const values = table
    .find("tbody td")
    .map((_, cell) => $(cell).text().trim())
    .get();
  if (headers.length <= 3 || values.length === 0) {
    return null;
  }

  const nutritions: Nutritions = {};
  let hasData = false;

  for (const [index, header] of headers.entries()) {
    const value = values[index];
    if (!value || value === "-") {
      continue;
    }

    if (header.includes("제공량")) {
      const size = value.match(SERVING_SIZE_REGEX);
      if (size) {
        nutritions.servingSize = Number.parseFloat(
          size[1].replace(COMMA_REGEX, "")
        );
        nutritions.servingSizeUnit = size[2].toLowerCase();
        hasData = true;
      }
      continue;
    }

    const mapping = NUTRITION_FIELD_MAP.find((m) => header.includes(m.keyword));
    if (mapping) {
      nutritions[mapping.field] = parseNumber(value);
      (nutritions as Record<string, unknown>)[`${mapping.field}Unit`] =
        mapping.unit;
      hasData = true;
    }
  }

  return hasData ? nutritions : null;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Write a page that couldn't be parsed to crawler-outputs, which CI uploads,
 * so a site change or block page can be diagnosed instead of a bare failure.
 */
function dumpHtmlForDebugging(name: string, html: string): void {
  try {
    const outputDir = path.join(
      process.cwd(),
      "actors",
      "crawler",
      "crawler-outputs"
    );
    fs.mkdirSync(outputDir, { recursive: true });
    const filepath = path.join(outputDir, `theventi-${name}-debug.html`);
    fs.writeFileSync(filepath, html, "utf8");
    logger.warn(`Wrote ${name} (${html.length} chars) to ${filepath}`);
    // Short pages are block/challenge pages; log them since CI artifacts
    // aren't always reachable
    if (html.length <= MAX_LOGGED_HTML_LENGTH) {
      logger.warn(`${name} page: ${html.replace(WHITESPACE_REGEX, " ")}`);
    }
  } catch (error) {
    logger.warn(
      `Could not dump HTML: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function hasCupidCookie(context: BrowserContext): Promise<boolean> {
  const cookies = await context.cookies(SITE_CONFIG.baseUrl);
  return cookies.some((cookie) => cookie.name === "CUPID");
}

/**
 * Load the first listing so the bot-check script can set the cookie and
 * reload. Later pages in the same context then load directly.
 */
async function passBotCheck(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  try {
    await page.goto(`${SITE_CONFIG.menuBaseUrl}?mode=1`, {
      waitUntil: "commit",
      timeout: CRAWLER_CONFIG.navigationTimeoutMs,
    });
    await page.waitForURL(CHALLENGE_RELOAD_URL_REGEX, {
      waitUntil: "domcontentloaded",
      timeout: CRAWLER_CONFIG.botCheckTimeoutMs,
    });
    logger.info("Passed the bot check");
  } catch {
    // No reload means no bot check was served; loadHtml catches the rest
    logger.info("No bot check reload seen, continuing");
  } finally {
    await page.close();
  }
  logger.info(
    `CUPID cookie ${(await hasCupidCookie(context)) ? "set" : "not set"}`
  );
}

// content() throws while the check's script is reloading the page
async function readHtml(page: Page): Promise<string> {
  try {
    return await page.content();
  } catch {
    await page.waitForLoadState("domcontentloaded", {
      timeout: CRAWLER_CONFIG.navigationTimeoutMs,
    });
    return await page.content();
  }
}

/**
 * Load a page, and if the bot check comes back, give its script the chance to
 * set a fresh cookie and reload to the real page.
 */
async function loadPage(page: Page, url: string): Promise<string> {
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: CRAWLER_CONFIG.navigationTimeoutMs,
  });
  const html = await readHtml(page);
  if (!html.includes(CHALLENGE_MARKER)) {
    return html;
  }
  try {
    await page.waitForURL(CHALLENGE_RELOAD_URL_REGEX, {
      waitUntil: "domcontentloaded",
      timeout: CRAWLER_CONFIG.botCheckTimeoutMs,
    });
  } catch {
    // The check didn't reload; the caller retries
  }
  return await readHtml(page);
}

async function loadHtml(
  context: BrowserContext,
  url: string,
  attempt = 1
): Promise<string> {
  const page = await context.newPage();
  let html: string;
  try {
    html = await loadPage(page, url);
  } finally {
    await page.close();
  }
  if (!html.includes(CHALLENGE_MARKER)) {
    return html;
  }

  if (attempt < CRAWLER_CONFIG.maxLoadAttempts) {
    logger.warn(
      `Bot check page for ${url} (attempt ${attempt}), retrying; CUPID cookie ${(await hasCupidCookie(context)) ? "set" : "not set"}`
    );
    await sleep(CRAWLER_CONFIG.retryDelayMs * attempt);
    return loadHtml(context, url, attempt + 1);
  }
  dumpHtmlForDebugging(
    `botcheck-${new URL(url).searchParams.toString() || "page"}`,
    html
  );
  throw new Error(`Got the bot check page instead of ${url}`);
}

// Menu tab labels seen on the crawled pages, checked against MENU_CATEGORIES
const siteTabs = new Set<string>();

async function fetchCategoryProducts(
  context: BrowserContext,
  category: { name: string; mode: number }
): Promise<ListedProduct[]> {
  try {
    const html = await loadHtml(
      context,
      `${SITE_CONFIG.menuBaseUrl}?mode=${category.mode}`
    );
    const $ = load(html);
    $(SELECTORS.menuTab).each((_, tab) => {
      siteTabs.add($(tab).text().trim());
    });
    const uids = new Set<string>();
    $(SELECTORS.productLink).each((_, link) => {
      const uid = $(link).attr("href")?.match(UID_REGEX)?.[1];
      if (uid) {
        uids.add(uid);
      }
    });

    if (uids.size === 0) {
      logger.warn(`No product links on mode=${category.mode}`);
      dumpHtmlForDebugging(`mode${category.mode}`, html);
    }
    logCategoryCount("theventi", category.name, uids.size);
    const listed = [...uids].map((uid) => ({
      categoryName: category.name,
      uid,
    }));
    return isTestMode ? listed.slice(0, maxProductsInTestMode) : listed;
  } catch (error) {
    logger.error(`❌ Failed to process category ${category.name}: ${error}`);
    return [];
  }
}

async function crawlProduct(
  context: BrowserContext,
  { categoryName, uid }: ListedProduct
): Promise<Product | null> {
  const externalUrl = `${SITE_CONFIG.detailBaseUrl}?uid=${uid}`;
  try {
    const $ = load(await loadHtml(context, externalUrl));

    // The title holds tag badges before the name: <span class="tag">NEW</span>
    const title = $(SELECTORS.detailName).first();
    const name =
      title.find("span:not(.tag)").last().text().trim() || title.text().trim();
    if (!name) {
      logger.warn(`⚠️ No product name found for uid=${uid}`);
      return null;
    }

    const src = $(SELECTORS.detailImage).first().attr("src") ?? "";
    const description = $(SELECTORS.detailDescription)
      .first()
      .text()
      .trim()
      .replace(WHITESPACE_REGEX, " ");
    const nutritions = extractNutritionData($);

    logger.info(
      `✅ Extracted: ${name} (uid=${uid})${nutritions ? " with nutrition" : ""}`
    );

    return {
      name,
      nameEn: null,
      description:
        description.length >= MIN_DESCRIPTION_LENGTH ? description : null,
      price: null,
      externalImageUrl: src.startsWith("http")
        ? src
        : `${SITE_CONFIG.baseUrl}${src.startsWith("/") ? "" : "/"}${src}`,
      category: null,
      externalCategory: categoryName,
      externalId: `theventi_${uid}`,
      externalUrl,
      nutritions,
    };
  } catch (error) {
    logger.error(`❌ Failed to process uid=${uid}: ${error}`);
    return null;
  }
}

// ================================================
// CRAWLER EXPORT
// ================================================

export const runTheventiCrawler = async () => {
  const browser = await chromium.launch({
    ...CRAWLER_CONFIG.launchOptions,
    args: [...CRAWLER_CONFIG.launchOptions.args],
  });
  try {
    const context = await browser.newContext({ locale: "ko-KR" });
    await context.route("**/*", (route) =>
      BLOCKED_RESOURCE_TYPES.has(route.request().resourceType())
        ? route.abort()
        : route.continue()
    );

    await passBotCheck(context);
    // Not all at once: the failing CI run requested every tab within 100 ms
    const perCategory = await mapWithConcurrency(
      MENU_CATEGORIES,
      CRAWLER_CONFIG.concurrency,
      (category) => fetchCategoryProducts(context, category)
    );
    reportUnknownTabs(
      "theventi",
      siteTabs,
      MENU_CATEGORIES.map(({ name }) => name)
    );

    // A product listed in several tabs keeps the first one
    const seen = new Set<string>();
    const listed = perCategory.flat().filter(({ uid }) => {
      if (seen.has(uid)) {
        return false;
      }
      seen.add(uid);
      return true;
    });
    logger.info(`Found ${listed.length} products to crawl`);

    const results = await mapWithConcurrency(
      listed,
      CRAWLER_CONFIG.concurrency,
      (product) => crawlProduct(context, product)
    );
    await writeProductsToJson(
      results.filter((p): p is Product => p !== null),
      "theventi"
    );
  } catch (error) {
    logger.error("The Venti crawler failed:", error);
    throw error;
  } finally {
    await browser.close();
  }
};

// Only run if this file is executed directly (not imported)
if (import.meta.url === `file://${process.argv[1]}`) {
  runTheventiCrawler().catch((error) => {
    logger.error("Crawler execution failed:", error);
    process.exit(1);
  });
}
