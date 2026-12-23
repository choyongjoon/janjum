import { PlaywrightCrawler, type Request } from "crawlee";
import type { Locator, Page } from "playwright";
import {
  incompleteCrawlMessage,
  logCategoryCount,
  reportCrawlMismatch,
} from "../../shared/crawlHealth";
import { logger } from "../../shared/logger";
import type { Nutritions } from "../../shared/nutritions";
import { type Product, waitForLoad, writeProductsToJson } from "./crawlerUtils";

// ================================================
// SITE STRUCTURE CONFIGURATION
// ================================================

const SITE_CONFIG = {
  baseUrl: "https://composecoffee.com",
  // Menu lives on a Rhymix-powered listing. Without a category_srl the listing
  // shows a default category; we use it only to discover the category nav.
  startUrl:
    "https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryList",
} as const;

// "추천메뉴" (recommended) holds the new and seasonal menu. Most of its items
// are separate entries (own item_srl) that appear in no other category, so it
// is crawled too; an item whose name another category already lists keeps
// that category instead.
const RECOMMENDED_CATEGORY_ID = "301298";
const ALL_CATEGORY_ID = "all";
const WHITESPACE_REGEX = /\s+/g;

// ================================================
// CSS SELECTORS
// ================================================

const SELECTORS = {
  // Category navigation on the listing page
  categoryLinks: "a.cafemenu-category-btn",

  // Product cards on a category listing page
  productItems: "a.cafemenu-menu-item",

  // Pagination on a category listing page
  pagination: '.pagination a[href*="page="]',

  // Product detail page
  detail: {
    title: "#detailTitle",
    image: "#detailImage",
    nutritionItem: ".cafemenu-nutrition-item",
    nutritionLabel: ".cafemenu-nutrition-label",
    nutritionValue: ".cafemenu-nutrition-value",
    nutritionUnit: ".cafemenu-nutrition-unit",
  },
} as const;

// ================================================
// REGEX PATTERNS
// ================================================

const PATTERNS = {
  itemSrl: /item_srl=(\d+)/,
  pageNumber: /[?&]page=(\d+)/,
  number: /-?\d+(?:\.\d+)?/,
} as const;

// ================================================
// CRAWLER CONFIGURATION
// ================================================

const isTestMode = process.env.CRAWLER_TEST_MODE === "true";
const maxProductsInTestMode = isTestMode
  ? Number.parseInt(process.env.CRAWLER_MAX_PRODUCTS || "3", 10)
  : Number.POSITIVE_INFINITY;
const maxRequestsInTestMode = isTestMode
  ? Number.parseInt(process.env.CRAWLER_MAX_REQUESTS || "10", 10)
  : 1000;

const CRAWLER_CONFIG = {
  maxConcurrency: Number.parseInt(
    process.env.CRAWLER_MAX_CONCURRENCY || "3",
    10
  ),
  // composecoffee.com rate-limits by IP: on 2026-12-23 it answered 429 after
  // ~120 requests in ~22 s (about 5 per second) and then 403 to every request
  // from the same IP, including plain fetches. ~230 requests at 40/min take
  // about 6 minutes.
  maxRequestsPerMinute: Number.parseInt(
    process.env.CRAWLER_MAX_REQUESTS_PER_MINUTE || "40",
    10
  ),
  maxRequestsPerCrawl: maxRequestsInTestMode,
  maxRequestRetries: 2,
  requestHandlerTimeoutSecs: isTestMode ? 30 : 60,
  launchOptions: {
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  },
};

// ================================================
// HELPERS
// ================================================

function toAbsoluteUrl(url: string): string {
  // Keep empty/whitespace-only values empty rather than resolving them to the
  // bare base URL.
  if (!url.trim()) {
    return "";
  }
  // Resolve against the site base so any relative form (root-relative
  // "/index.php", document-relative "index.php?...", or already-absolute
  // URLs) normalizes correctly.
  try {
    return new URL(url, SITE_CONFIG.baseUrl).href;
  } catch {
    return url;
  }
}

type NutritionSetter = (
  nutrition: Nutritions,
  value: number,
  unit: string
) => void;

// Maps a Korean nutrition label to a setter that writes the matching
// Nutritions fields, falling back to a default unit when the page omits one.
const NUTRITION_SETTERS: Record<string, NutritionSetter> = {
  무게: (n, value, unit) => {
    n.servingSize = value;
    n.servingSizeUnit = unit || "g";
  },
  컵용량: (n, value, unit) => {
    n.servingSize = value;
    n.servingSizeUnit = unit || "ml";
  },
  용량: (n, value, unit) => {
    n.servingSize = value;
    n.servingSizeUnit = unit || "ml";
  },
  칼로리: (n, value, unit) => {
    n.calories = value;
    n.caloriesUnit = unit || "kcal";
  },
  나트륨: (n, value, unit) => {
    n.natrium = value;
    n.natriumUnit = unit || "mg";
  },
  탄수화물: (n, value, unit) => {
    n.carbohydrates = value;
    n.carbohydratesUnit = unit || "g";
  },
  당류: (n, value, unit) => {
    n.sugar = value;
    n.sugarUnit = unit || "g";
  },
  지방: (n, value, unit) => {
    n.fat = value;
    n.fatUnit = unit || "g";
  },
  포화지방: (n, value, unit) => {
    n.saturatedFat = value;
    n.saturatedFatUnit = unit || "g";
  },
  트랜스지방: (n, value, unit) => {
    n.transFat = value;
    n.transFatUnit = unit || "g";
  },
  콜레스테롤: (n, value, unit) => {
    n.cholesterol = value;
    n.cholesterolUnit = unit || "mg";
  },
  단백질: (n, value, unit) => {
    n.protein = value;
    n.proteinUnit = unit || "g";
  },
  카페인: (n, value, unit) => {
    n.caffeine = value;
    n.caffeineUnit = unit || "mg";
  },
};

// ================================================
// DATA EXTRACTION FUNCTIONS
// ================================================

async function extractNutritionRow(item: Locator) {
  const [label, valueText, unit] = await Promise.all([
    item
      .locator(SELECTORS.detail.nutritionLabel)
      .textContent()
      .then((t) => t?.trim() || ""),
    item
      .locator(SELECTORS.detail.nutritionValue)
      .textContent()
      .then((t) => t?.trim() || ""),
    item
      .locator(SELECTORS.detail.nutritionUnit)
      .textContent()
      .then((t) => t?.trim() || "")
      .catch(() => ""),
  ]);
  return { label, valueText, unit };
}

async function extractDetailNutrition(page: Page): Promise<Nutritions | null> {
  const items = page.locator(SELECTORS.detail.nutritionItem);
  const count = await items.count();
  if (count === 0) {
    return null;
  }

  const rows = await Promise.all(
    Array.from({ length: count }, (_, i) => extractNutritionRow(items.nth(i)))
  );

  const nutrition: Nutritions = {};
  for (const { label, valueText, unit } of rows) {
    const setter = NUTRITION_SETTERS[label];
    if (!setter) {
      continue;
    }
    const match = valueText.match(PATTERNS.number);
    if (!match) {
      continue;
    }
    setter(nutrition, Number.parseFloat(match[0]), unit);
  }

  return Object.keys(nutrition).length > 0 ? nutrition : null;
}

async function extractCategories(page: Page) {
  const links = page.locator(SELECTORS.categoryLinks);
  const count = await links.count();

  const results = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const link = links.nth(i);
      const [href, dataCategory, text] = await Promise.all([
        link.getAttribute("href"),
        link.getAttribute("data-category"),
        link.textContent().then((t) => t?.trim() || ""),
      ]);
      if (href && dataCategory && text) {
        return { url: toAbsoluteUrl(href), id: dataCategory, name: text };
      }
      return null;
    })
  );

  // De-duplicate by category id. "전체" (all) links back to the start URL,
  // which the crawler has already visited.
  const seen = new Set<string>([ALL_CATEGORY_ID]);
  const categories: Array<{ url: string; id: string; name: string }> = [];
  for (const category of results) {
    if (category && !seen.has(category.id)) {
      seen.add(category.id);
      categories.push(category);
    }
  }
  return categories;
}

async function extractMaxPage(page: Page): Promise<number> {
  const links = page.locator(SELECTORS.pagination);
  const count = await links.count();
  if (count === 0) {
    return 1;
  }

  const hrefs = await Promise.all(
    Array.from({ length: count }, (_, i) => links.nth(i).getAttribute("href"))
  );

  let maxPage = 1;
  for (const href of hrefs) {
    const match = href?.match(PATTERNS.pageNumber);
    if (match) {
      const pageNum = Number.parseInt(match[1], 10);
      if (pageNum > maxPage) {
        maxPage = pageNum;
      }
    }
  }
  return maxPage;
}

async function extractProductLinks(page: Page) {
  const items = page.locator(SELECTORS.productItems);
  const count = await items.count();

  const results = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const href = await items.nth(i).getAttribute("href");
      if (!href) {
        return null;
      }
      const match = href.match(PATTERNS.itemSrl);
      if (!match) {
        return null;
      }
      return { url: toAbsoluteUrl(href), itemSrl: match[1] };
    })
  );

  return results.filter((link) => link !== null);
}

// ================================================
// PAGE HANDLERS
// ================================================

// Category id -> name, filled during the crawl
const discoveredCategories = new Map<string, string>();

const normalizeName = (name: string) => name.replace(WHITESPACE_REGEX, "");

// Recommended-menu items whose name a regular category already lists are
// dropped, as are repeats within it (I-딥라떼 has two item_srls).
function dropCrossListed(products: Product[]): Product[] {
  const recommendedName = discoveredCategories.get(RECOMMENDED_CATEGORY_ID);
  const names = new Set(
    products
      .filter(({ externalCategory }) => externalCategory !== recommendedName)
      .map(({ name }) => normalizeName(name))
  );
  const kept: Product[] = [];
  let dropped = 0;
  for (const product of products) {
    if (product.externalCategory === recommendedName) {
      const key = normalizeName(product.name);
      if (names.has(key)) {
        dropped += 1;
        continue;
      }
      names.add(key);
    }
    kept.push(product);
  }
  logger.info(
    `Kept ${kept.length} products; dropped ${dropped} recommended-menu repeats`
  );
  return kept;
}

function reportEmptyCategories(products: Product[]) {
  const counts = new Map<string, number>();
  for (const { externalCategory } of products) {
    counts.set(externalCategory, (counts.get(externalCategory) ?? 0) + 1);
  }
  for (const name of discoveredCategories.values()) {
    logCategoryCount("compose", name, counts.get(name) ?? 0);
  }
}

async function handleListingDiscovery(
  page: Page,
  crawlerInstance: PlaywrightCrawler
) {
  logger.info("Processing menu listing to discover categories");
  await waitForLoad(page);

  const categories = await extractCategories(page);
  logger.info(`Found ${categories.length} categories`);
  for (const category of categories) {
    discoveredCategories.set(category.id, category.name);
  }

  const requests = categories.map((category) => ({
    url: category.url,
    userData: {
      isCategoryPage: true,
      categoryId: category.id,
      categoryName: category.name,
      page: 1,
    },
  }));
  await crawlerInstance.addRequests(requests);
  logger.info(`Enqueued ${categories.length} category pages for processing`);
}

async function handleCategoryPage(
  page: Page,
  request: Request,
  crawlerInstance: PlaywrightCrawler
) {
  const { categoryId, categoryName } = request.userData;
  const currentPage = request.userData.page || 1;

  logger.info(
    `Processing category: ${categoryName} (ID: ${categoryId}, Page: ${currentPage})`
  );

  await waitForLoad(page);

  let productLinks = await extractProductLinks(page);
  if (isTestMode) {
    productLinks = productLinks.slice(0, maxProductsInTestMode);
  }

  logger.info(
    `Found ${productLinks.length} products on page ${currentPage} of ${categoryName}`
  );

  const detailRequests = productLinks.map((link) => ({
    url: link.url,
    userData: {
      isDetailPage: true,
      itemSrl: link.itemSrl,
      categoryName,
    },
  }));
  await crawlerInstance.addRequests(detailRequests);

  // Enqueue remaining pages from page 1 only (skip in test mode).
  if (currentPage === 1 && !isTestMode) {
    const maxPage = await extractMaxPage(page);
    if (maxPage > 1) {
      const baseUrl = request.url.split("?")[0];
      const search = new URL(request.url).search;
      const pageRequests = Array.from({ length: maxPage - 1 }, (_, index) => {
        const pageNum = index + 2;
        const params = new URLSearchParams(search);
        params.set("page", String(pageNum));
        return {
          url: `${baseUrl}?${params.toString()}`,
          userData: {
            isCategoryPage: true,
            categoryId,
            categoryName,
            page: pageNum,
          },
        };
      });
      await crawlerInstance.addRequests(pageRequests);
      logger.info(`Enqueued pages 2-${maxPage} for category: ${categoryName}`);
    }
  }
}

async function handleDetailPage(
  page: Page,
  request: Request,
  crawlerInstance: PlaywrightCrawler
) {
  const { itemSrl, categoryName } = request.userData;

  try {
    await waitForLoad(page);

    const [name, imageSrc, nutritions] = await Promise.all([
      page
        .locator(SELECTORS.detail.title)
        .textContent()
        .then((t) => t?.trim() || ""),
      page
        .locator(SELECTORS.detail.image)
        .getAttribute("src")
        .then((src) => (src ? toAbsoluteUrl(src) : ""))
        .catch(() => ""),
      extractDetailNutrition(page),
    ]);

    if (!name) {
      logger.warn(`No product name found at ${request.url}`);
      return;
    }

    const product: Product = {
      name,
      nameEn: null,
      description: null,
      price: null,
      externalImageUrl: imageSrc,
      category: "Drinks",
      externalCategory: categoryName,
      externalId: `compose_${itemSrl}`,
      externalUrl: request.url,
      nutritions,
    };

    await crawlerInstance.pushData(product);
    logger.info(`✅ Extracted: ${name} - Category: ${categoryName}`);
  } catch (error) {
    logger.error(`❌ Error processing product ${itemSrl}: ${error}`);
  }
}

// ================================================
// CRAWLER EXPORT
// ================================================

export const createComposeCrawler = () =>
  new PlaywrightCrawler({
    launchContext: {
      launchOptions: CRAWLER_CONFIG.launchOptions,
    },
    async requestHandler({ page, request, crawler: crawlerInstance }) {
      if (request.userData?.isDetailPage) {
        await handleDetailPage(page, request, crawlerInstance);
        return;
      }

      if (request.userData?.isCategoryPage) {
        await handleCategoryPage(page, request, crawlerInstance);
        return;
      }

      await handleListingDiscovery(page, crawlerInstance);
    },
    maxConcurrency: CRAWLER_CONFIG.maxConcurrency,
    maxRequestsPerMinute: CRAWLER_CONFIG.maxRequestsPerMinute,
    maxRequestsPerCrawl: CRAWLER_CONFIG.maxRequestsPerCrawl,
    maxRequestRetries: CRAWLER_CONFIG.maxRequestRetries,
    requestHandlerTimeoutSecs: CRAWLER_CONFIG.requestHandlerTimeoutSecs,
  });

export const runComposeCrawler = async () => {
  const crawler = createComposeCrawler();

  try {
    const stats = await crawler.run([SITE_CONFIG.startUrl]);
    const incomplete = incompleteCrawlMessage(stats);
    if (incomplete) {
      reportCrawlMismatch("compose", incomplete);
      throw new Error(incomplete);
    }
    const dataset = await crawler.getData();
    const products = dropCrossListed(dataset.items as Product[]);
    reportEmptyCategories(products);
    await writeProductsToJson(products, "compose");
  } catch (error) {
    logger.error("Compose crawler failed:", error);
    throw error;
  }
};

// Only run if this file is executed directly (not imported)
if (import.meta.url === `file://${process.argv[1]}`) {
  runComposeCrawler().catch((error) => {
    logger.error("Crawler execution failed:", error);
    process.exit(1);
  });
}
