// Shows which fields a cafe's next upload would change, without writing.
// The upload reports only counts ("Updated: 186"); this lists the fields
// behind them so recurring no-op updates can be traced to their source.
//
// Usage: pnpm tsx scripts/diffUploadChanges.ts <cafeSlug> [crawler-output.json]
// Reads VITE_CONVEX_URL from the environment (e.g. via dotenv -e .env.prod-upload).
import fs from "node:fs";
import path from "node:path";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { logger } from "../shared/logger";

const COMPARED_FIELDS = [
  "name",
  "nameEn",
  "category",
  "externalCategory",
  "externalUrl",
  "price",
  "description",
  "externalImageUrl",
] as const;

const MAX_EXAMPLES_PER_FIELD = 5;

type Row = Record<string, unknown>;

function latestOutput(cafeSlug: string): string {
  const dir = path.join("actors", "crawler", "crawler-outputs");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`${cafeSlug}-products-`) && f.endsWith(".json"))
    .map((f) => path.join(dir, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!files[0]) {
    throw new Error(`No crawler output for ${cafeSlug} in ${dir}`);
  }
  return files[0];
}

// Same null -> undefined mapping as convex/dataUploader.ts toUpsertArgs
function normalize(value: unknown): unknown {
  return value === null ? undefined : value;
}

function cleanNutritions(nutritions: unknown): Row | undefined {
  if (!nutritions || typeof nutritions !== "object") {
    return;
  }
  const cleaned: Row = {};
  for (const [key, value] of Object.entries(nutritions as Row)) {
    if (value !== null && value !== undefined) {
      cleaned[key] = value;
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function nutritionDiffs(existing: unknown, next: unknown): string[] {
  const a = (existing ?? {}) as Row;
  const b = cleanNutritions(next) ?? {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys]
    .filter((key) => a[key] !== b[key])
    .map((key) => `nutritions.${key}`);
}

function record(
  diffs: Map<string, string[]>,
  field: string,
  example: string
): void {
  const examples = diffs.get(field) ?? [];
  examples.push(example);
  diffs.set(field, examples);
}

// Fields of one product the upload would change, recorded with examples
function diffProduct(
  existing: Row,
  product: Row,
  diffs: Map<string, string[]>
): string[] {
  const fields: string[] = [];
  for (const field of COMPARED_FIELDS) {
    const before = existing[field];
    const after = normalize(product[field]);
    // Absent values are not sent, so the upload keeps the stored ones
    if (after !== undefined && before !== after) {
      fields.push(field);
      record(
        diffs,
        field,
        `${product.name}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`
      );
    }
  }
  const nutritionFields = product.nutritions
    ? nutritionDiffs(existing.nutritions, product.nutritions)
    : [];
  for (const field of nutritionFields) {
    fields.push(field);
    record(diffs, field, String(product.name));
  }
  return fields;
}

async function main() {
  const [cafeSlug, fileArg] = process.argv.slice(2);
  const url = process.env.VITE_CONVEX_URL;
  if (!(cafeSlug && url)) {
    throw new Error(
      "Usage: diffUploadChanges.ts <cafeSlug> [file] (needs VITE_CONVEX_URL)"
    );
  }

  const file = fileArg ?? latestOutput(cafeSlug);
  const crawled = JSON.parse(fs.readFileSync(file, "utf8")) as Row[];
  const client = new ConvexHttpClient(url);
  const cafe = await client.query(api.cafes.getBySlug, { slug: cafeSlug });
  if (!cafe) {
    throw new Error(`Cafe not found: ${cafeSlug}`);
  }
  const stored = (await client.query(api.products.getByCafe, {
    cafeId: cafe._id,
  })) as Row[];

  const byExternalId = new Map<string, Row[]>();
  for (const product of stored) {
    const id = String(product.externalId);
    byExternalId.set(id, [...(byExternalId.get(id) ?? []), product]);
  }

  const diffs = new Map<string, string[]>();
  let changed = 0;
  let missing = 0;
  for (const product of crawled) {
    const matches = byExternalId.get(String(product.externalId)) ?? [];
    const existing = matches[0];
    if (!existing) {
      missing++;
      continue;
    }
    const fields = diffProduct(existing, product, diffs);
    if (matches.length > 1) {
      record(
        diffs,
        "duplicateActiveRows",
        `${product.name} x${matches.length}`
      );
    }
    if (fields.length > 0) {
      changed++;
    }
  }

  logger.info(
    `${cafeSlug}: ${crawled.length} crawled, ${stored.length} active in DB, ${changed} would change, ${missing} not found among active products (file: ${file})`
  );
  for (const [field, examples] of [...diffs].sort(
    (a, b) => b[1].length - a[1].length
  )) {
    logger.info(`${field}: ${examples.length}`);
    for (const example of examples.slice(0, MAX_EXAMPLES_PER_FIELD)) {
      logger.info(`  ${example}`);
    }
  }
}

main().catch((error) => {
  logger.error(error);
  process.exit(1);
});
