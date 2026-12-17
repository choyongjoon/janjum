#!/usr/bin/env tsx
/**
 * Collects each cafe's official events / new-product news (title, dates,
 * link) and, with --upload, replaces the cafe's list in Convex.
 *
 *   pnpm events                      collect every cafe with a source, print
 *   pnpm events mega paik            only these cafes
 *   pnpm events --upload [cafes…]    also upload (needs VITE_CONVEX_URL and
 *                                    CONVEX_UPLOAD_SECRET)
 *
 * Writes actors/crawler/crawler-outputs/<cafe>-events.json and, when an
 * upload changed anything, the cafe's marker in crawler-outputs/changed so
 * the sync purges its cached pages (scripts/purgeCdnCache.sh).
 * A cafe without a source is skipped quietly, so the daily sync can call
 * this for every cafe. Exits non-zero only if a source failed.
 */

import fs from "node:fs";
import path from "node:path";
import { ConvexClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { logger } from "../../shared/logger";
import { kstToday } from "./dates";
import { selectCurrentEvents } from "./filter";
import { EVENT_SOURCES, type EventSource } from "./sources";

const OUTPUT_DIR = path.join(
  process.cwd(),
  "actors",
  "crawler",
  "crawler-outputs"
);
const CHANGED_DIR = path.join(OUTPUT_DIR, "changed");

const parseArgs = () => {
  const args = process.argv.slice(2);
  const upload = args.includes("--upload");
  const dryRun = args.includes("--dry-run");
  const cafes = args.filter((arg) => !arg.startsWith("--"));
  return {
    upload,
    dryRun,
    cafes: cafes.length > 0 ? cafes : Object.keys(EVENT_SOURCES),
  };
};

const markChanged = (cafeSlug: string, changes: number) => {
  fs.mkdirSync(CHANGED_DIR, { recursive: true });
  const marker = path.join(CHANGED_DIR, cafeSlug);
  // The menu upload may have written this marker already; either way the
  // cafe's pages get purged.
  if (!fs.existsSync(marker)) {
    fs.writeFileSync(marker, `${changes}\n`);
  }
};

interface Uploader {
  client: ConvexClient;
  dryRun: boolean;
  uploadSecret: string;
}

const syncCafe = async (
  cafeSlug: string,
  source: EventSource,
  today: string,
  uploader?: Uploader
) => {
  const collected = await source.collect();
  // A list that parses to nothing usually means the page changed.
  if (collected.length === 0) {
    throw new Error(`no posts parsed from ${source.listUrl}`);
  }
  const events = selectCurrentEvents(collected, today);
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUTPUT_DIR, `${cafeSlug}-events.json`),
    `${JSON.stringify(events, null, 2)}\n`
  );
  logger.info(
    `events ${cafeSlug}: ${events.length} current of ${collected.length} listed`
  );
  if (!uploader) {
    return;
  }

  const result = await uploader.client.mutation(api.cafeEvents.syncForCafe, {
    cafeSlug,
    events,
    uploadSecret: uploader.uploadSecret,
    dryRun: uploader.dryRun,
  });
  logger.info(
    `events ${cafeSlug}: created ${result.created}, updated ${result.updated}, removed ${result.removed}${uploader.dryRun ? " (dry run)" : ""}`
  );
  const changes = result.created + result.updated + result.removed;
  if (changes > 0 && !uploader.dryRun) {
    markChanged(cafeSlug, changes);
  }
};

const createUploader = (dryRun: boolean): Uploader => {
  const url = process.env.VITE_CONVEX_URL;
  const uploadSecret = process.env.CONVEX_UPLOAD_SECRET;
  if (!(url && uploadSecret)) {
    throw new Error("VITE_CONVEX_URL and CONVEX_UPLOAD_SECRET are required");
  }
  return { client: new ConvexClient(url), dryRun, uploadSecret };
};

const main = async () => {
  const { upload, dryRun, cafes } = parseArgs();
  const today = kstToday();
  const uploader = upload ? createUploader(dryRun) : undefined;

  const failed: string[] = [];
  for (const cafeSlug of cafes) {
    const source = EVENT_SOURCES[cafeSlug];
    if (!source) {
      logger.info(`events ${cafeSlug}: no event source, skipping`);
      continue;
    }
    try {
      await syncCafe(cafeSlug, source, today, uploader);
    } catch (error) {
      failed.push(cafeSlug);
      logger.error(`events ${cafeSlug} failed: ${error}`);
    }
  }

  await uploader?.client.close();
  if (failed.length > 0) {
    logger.error(`events failed for: ${failed.join(", ")}`);
    process.exit(1);
  }
};

main().catch((error) => {
  logger.error(error);
  process.exit(1);
});
