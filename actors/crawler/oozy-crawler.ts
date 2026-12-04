import { PlaywrightCrawler, type Request } from "crawlee";
import type { Locator, Page, Route } from "playwright";
import { reportCrawlMismatch } from "../../shared/crawlHealth";
import { logger } from "../../shared/logger";
import { type Product, waitForLoad, writeProductsToJson } from "./crawlerUtils";

// ================================================
// SITE STRUCTURE CONFIGURATION
// ================================================

const SITE_CONFIG = {
  baseUrl: "https://oozycoffee.com",
  startUrl: "https://oozycoffee.com",
  // Fallback paths, used when a category link can't be found in the site nav.
  // The site renames these at times (COFFEE moved from /Technology to /coffee
  // around 2026-08), so the crawler reads the real paths from the nav first.
  menuCategories: {
    COFFEE: "/coffee",
    "COLD BREW": "/27",
    BEVERAGE: "/28",
    FRAPPE: "/29",
    "ADE & MOJITO": "/30",
    "TEA & JUICE": "/31",
    DESSERT: "/32",
  },
} as const;

// ================================================
// CSS SELECTORS (imweb gallery2 widget)
// ================================================

const SELECTORS = {
  productItem: "._item.item_gallary",
  caption: '[id^="caption_"]',
  name: "h4",
  description: "p",
  imageWrap: ".img_wrap[data-src]",
  image: "img.img-responsive",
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
  : 50;

// Each oozy page is an imweb image gallery, so keep the default concurrency
// low to limit memory use. Override with CRAWLER_MAX_CONCURRENCY.
const CRAWLER_CONFIG = {
  maxConcurrency: isTestMode
    ? 2
    : Number.parseInt(process.env.CRAWLER_MAX_CONCURRENCY || "2", 10),
  maxRequestsPerCrawl: isTestMode ? maxRequestsInTestMode : 100,
  maxRequestRetries: 2,
  requestHandlerTimeoutSecs: isTestMode ? 20 : 40,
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
// REGEX PATTERNS
// ================================================

const IMWEB_ID_REGEX = /\/([a-f0-9]{13})\.\w+$/;
const DATA_ORG_ID_REGEX = /([a-f0-9]{13})\.\w+$/;

// ================================================
// RESOURCE BLOCKING (memory optimization)
// ================================================

// The crawler only reads image URLs from DOM attributes (data-src / src), never
// the decoded image bytes. Aborting image, media, and font downloads keeps the
// browser's memory footprint low so the crawl fits within the 512Mi cron
// container. The DOM attributes remain intact even when the request is aborted.
const BLOCKED_RESOURCE_TYPES = new Set(["image", "media", "font"]);

function blockHeavyResources(route: Route): Promise<void> {
  if (BLOCKED_RESOURCE_TYPES.has(route.request().resourceType())) {
    return route.abort();
  }
  return route.continue();
}

// ================================================
// DATA EXTRACTION FUNCTIONS
// ================================================

function extractImwebId(value: string): string {
  const match = value.match(IMWEB_ID_REGEX) || value.match(DATA_ORG_ID_REGEX);
  return match ? match[1] : "";
}

async function getImageUrl(item: Locator): Promise<string> {
  const imgWrap = item.locator(SELECTORS.imageWrap).first();
  if ((await imgWrap.count()) > 0) {
    const dataSrc = await imgWrap.getAttribute("data-src");
    if (dataSrc) {
      return dataSrc;
    }
  }

  const img = item.locator(SELECTORS.image).first();
  if ((await img.count()) > 0) {
    return (await img.getAttribute("src")) || "";
  }

  return "";
}

async function extractProductFromItem(
  item: Locator,
  categoryName: string,
  pageUrl: string
): Promise<Product | null> {
  const caption = item.locator(SELECTORS.caption).first();
  if ((await caption.count()) === 0) {
    return null;
  }

  const name = await caption
    .locator(SELECTORS.name)
    .first()
    .textContent()
    .catch(() => "");
  if (!name?.trim()) {
    return null;
  }

  const description = await caption
    .locator(SELECTORS.description)
    .first()
    .textContent()
    .catch(() => "");

  const imageUrl = await getImageUrl(item);

  const externalId =
    extractImwebId(imageUrl) ||
    extractImwebId((await item.getAttribute("data-org")) || "");

  if (!externalId) {
    return null;
  }

  return {
    name: name.trim(),
    nameEn: null,
    description: description?.trim() || null,
    price: null,
    externalImageUrl: imageUrl,
    category: categoryName,
    externalCategory: categoryName,
    externalId,
    externalUrl: pageUrl,
    nutritions: null,
  };
}

async function extractProductsFromPage(
  page: Page,
  categoryName: string
): Promise<Product[]> {
  const products: Product[] = [];
  const seenIds = new Set<string>();

  logger.info(`Extracting products from category: ${categoryName}`);

  await waitForLoad(page);
  await page.waitForTimeout(3000);

  const items = await page.locator(SELECTORS.productItem).all();
  logger.info(`Found ${items.length} items in ${categoryName}`);

  if (items.length === 0) {
    logger.warn(`No product items found for category: ${categoryName}`);
    return [];
  }

  const itemsToProcess = isTestMode
    ? items.slice(0, maxProductsInTestMode)
    : items;

  if (isTestMode) {
    logger.info(`Test mode: limiting to ${itemsToProcess.length} products`);
  }

  for (const item of itemsToProcess) {
    try {
      const product = await extractProductFromItem(
        item,
        categoryName,
        page.url()
      );

      if (product && !seenIds.has(product.externalId)) {
        seenIds.add(product.externalId);
        products.push(product);
        logger.info(`Extracted: ${product.name}`);
      }
    } catch (error) {
      logger.debug(`Failed to extract product: ${error}`);
    }
  }

  logger.info(
    `Successfully extracted ${products.length} products from ${categoryName}`
  );
  return products;
}

// ================================================
// PAGE HANDLERS
// ================================================

async function handleMenuPage(
  page: Page,
  request: Request,
  crawlerInstance: PlaywrightCrawler
) {
  const categoryName = request.userData?.categoryName;

  logger.info(`Processing menu page: ${categoryName}`);

  const products = await extractProductsFromPage(page, categoryName);

  await Promise.all(
    products.map((product) => crawlerInstance.pushData(product))
  );

  logger.info(`Added ${products.length} products from ${categoryName}`);
}

async function discoverCategoryPaths(
  page: Page
): Promise<Record<string, string>> {
  const navLinks = await page.locator("a[href]").evaluateAll((anchors) =>
    anchors.map((anchor) => ({
      text: (anchor.textContent || "").replace(/\s+/g, " ").trim(),
      href: anchor.getAttribute("href") || "",
    }))
  );

  const paths: Record<string, string> = {};
  for (const [categoryName, fallbackPath] of Object.entries(
    SITE_CONFIG.menuCategories
  )) {
    const link = navLinks.find(
      ({ text, href }) => text === categoryName && href.startsWith("/")
    );
    if (link) {
      paths[categoryName] = link.href;
    } else {
      logger.warn(
        `Category link not found in nav: ${categoryName}, using ${fallbackPath}`
      );
      paths[categoryName] = fallbackPath;
    }
  }
  return paths;
}

async function handleMainPage(page: Page, crawlerInstance: PlaywrightCrawler) {
  logger.info("Processing main page and discovering categories");

  await waitForLoad(page);
  const categoryPaths = await discoverCategoryPaths(page);

  const categoryRequests = Object.entries(categoryPaths).map(
    ([categoryName, categoryPath]) => ({
      url: new URL(categoryPath, SITE_CONFIG.baseUrl).href,
      userData: {
        categoryName,
        isMenuPage: true,
      },
    })
  );

  const categoriesToProcess = isTestMode
    ? categoryRequests.slice(0, 2)
    : categoryRequests;

  if (isTestMode) {
    logger.info(
      `Test mode: limiting to ${categoriesToProcess.length} categories`
    );
  }

  await crawlerInstance.addRequests(categoriesToProcess);
  logger.info(
    `Enqueued ${categoriesToProcess.length} category pages: ${categoriesToProcess
      .map(({ userData, url }) => `${userData.categoryName}=${url}`)
      .join(", ")}`
  );
}

function reportEmptyCategories(products: Product[]) {
  const expected = Object.keys(SITE_CONFIG.menuCategories);
  const categoriesToCheck = isTestMode ? expected.slice(0, 2) : expected;
  const found = new Set(products.map((product) => product.externalCategory));
  const empty = categoriesToCheck.filter((name) => !found.has(name));
  for (const name of empty) {
    reportCrawlMismatch(
      "oozy",
      `"${name}" returned 0 products (its URL or page structure may have changed)`
    );
  }
}

// ================================================
// CRAWLER EXPORT
// ================================================

export const createOozyCrawler = () =>
  new PlaywrightCrawler({
    launchContext: {
      launchOptions: CRAWLER_CONFIG.launchOptions,
    },
    preNavigationHooks: [
      async ({ page }) => {
        await page.route("**/*", blockHeavyResources);
      },
    ],
    async requestHandler({ page, request, crawler: crawlerInstance }) {
      if (request.userData?.isMenuPage) {
        await handleMenuPage(page, request, crawlerInstance);
      } else {
        await handleMainPage(page, crawlerInstance);
      }
    },
    maxConcurrency: CRAWLER_CONFIG.maxConcurrency,
    maxRequestsPerCrawl: CRAWLER_CONFIG.maxRequestsPerCrawl,
    maxRequestRetries: CRAWLER_CONFIG.maxRequestRetries,
    requestHandlerTimeoutSecs: CRAWLER_CONFIG.requestHandlerTimeoutSecs,
  });

export const runOozyCrawler = async () => {
  const crawler = createOozyCrawler();

  try {
    await crawler.run([SITE_CONFIG.startUrl]);
    const dataset = await crawler.getData();
    const products = dataset.items as Product[];
    reportEmptyCategories(products);
    await writeProductsToJson(products, "oozy");
  } catch (error) {
    logger.error("Oozy crawler failed:", error);
    throw error;
  }
};

if (import.meta.url === `file://${process.argv[1]}`) {
  runOozyCrawler().catch((error) => {
    logger.error("Crawler execution failed:", error);
    process.exit(1);
  });
}
