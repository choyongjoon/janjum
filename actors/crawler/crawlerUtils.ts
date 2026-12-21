import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { logger } from "shared/logger";
import type { Nutritions } from "shared/nutritions";
import { CRAWLER_OUTPUT_DIR } from "../crawlerOutputs";
import { addGifticonPrices } from "./gifticonPrices";

export interface Product {
  category: string | null;
  description: string | null;
  externalCategory: string;
  externalId: string;
  externalImageUrl: string;
  externalUrl: string;
  name: string;
  nameEn: string | null;
  nutritions?: Nutritions | null;
  price: number | null;
}

// Set CRAWLER_TEST_MODE=true to crawl only the first few products.
export const isTestMode = process.env.CRAWLER_TEST_MODE === "true";
export const maxProductsInTestMode = Number.parseInt(
  process.env.CRAWLER_MAX_PRODUCTS || "3",
  10
);

export const waitFor = async (ms: number) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
};

export const waitForLoad = async (page: Page, timeout = 15_000) => {
  try {
    await page.waitForLoadState("domcontentloaded", { timeout });
    // Skip additional wait - content should be available after domcontentloaded
  } catch {
    logger.warn(`⚠️ Page load timeout after ${timeout}ms, continuing anyway...`);
    // Don't throw - continue with whatever content is available
  }
};

export const writeProductsToJson = async (
  crawledProducts: Product[],
  key: string
) => {
  if (crawledProducts.length === 0) {
    throw new Error(`No products extracted for ${key}`);
  }

  // Most cafe sites publish no prices; fill the gaps from gifticon vouchers
  const products = await addGifticonPrices(crawledProducts, key);

  fs.mkdirSync(CRAWLER_OUTPUT_DIR, { recursive: true });

  const timestamp = new Date().toISOString().split("T")[0];
  const filename = `${key}-products-${timestamp}.json`;
  const filepath = path.join(CRAWLER_OUTPUT_DIR, filename);

  fs.writeFileSync(filepath, JSON.stringify(products, null, 2));

  logger.info(`Saved ${products.length} products to ${filename}`);
  logger.info("=== CRAWL SUMMARY ===");
  logger.info(`Total products extracted: ${products.length}`);
};
