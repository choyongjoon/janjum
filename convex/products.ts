import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { Nutritions } from "../shared/nutritions";
import { getRecentProductsSince } from "../shared/recentProducts";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { nutritionsValidator } from "./nutritionsValidator";
import { normalizeProductName } from "./productMatching";
import {
  buildSearchRow,
  normalizeSearchText,
  removeProductSearch,
  type SearchRow,
  syncProductSearch,
} from "./productSearch";
import {
  type ResolvedVariant,
  resolveProductVariant,
  type VariantCandidate,
  variantTraits,
} from "./productVariants";
import { generateShortId } from "./shortId";
import { releaseStorageIds } from "./storageOwnership";
import { verifyUploadSecret } from "./uploadSecret";

// Field names derived from the validator so changes stay in one place.
const NUTRITION_FIELDS = Object.keys(
  nutritionsValidator.fields
) as (keyof Nutritions)[];

async function resolveImageUrl(
  ctx: QueryCtx,
  imageStorageId: Id<"_storage"> | undefined
): Promise<string | undefined> {
  if (!imageStorageId) {
    return undefined;
  }
  return (await ctx.storage.getUrl(imageStorageId)) || undefined;
}

export const getByCafe = query({
  args: { cafeId: v.id("cafes") },
  handler: async (ctx, { cafeId }) => {
    const products = await ctx.db
      .query("products")
      .withIndex("by_cafe_active", (q) =>
        q.eq("cafeId", cafeId).eq("isActive", true)
      )
      .collect();

    const productsWithImages = await Promise.all(
      products.map(async (product) => ({
        ...product,
        imageUrl: await resolveImageUrl(ctx, product.imageStorageId),
      }))
    );

    const convertTimestampToDate = (timestamp: number) => {
      const date = new Date(timestamp);
      return Math.floor(date.getTime() / (1000 * 60 * 60 * 24));
    };

    // Sort products by date (newest first), then by time (oldest first) within same date
    return productsWithImages.sort((a, b) => {
      const aAddedAtDateStamp = convertTimestampToDate(a.addedAt);
      const bAddedAtDateStamp = convertTimestampToDate(b.addedAt);

      if (aAddedAtDateStamp === bAddedAtDateStamp) {
        return a.addedAt - b.addedAt;
      }

      return bAddedAtDateStamp - aAddedAtDateStamp;
    });
  },
});

/**
 * Candidate rows for substring search, read from the slim productSearch table
 * rather than full product documents.
 */
async function loadSearchRows(
  ctx: QueryCtx,
  cafeId: Id<"cafes"> | undefined
): Promise<SearchRow[]> {
  const rows = cafeId
    ? await ctx.db
        .query("productSearch")
        .withIndex("by_cafe_active", (q) =>
          q.eq("cafeId", cafeId).eq("isActive", true)
        )
        .collect()
    : await ctx.db
        .query("productSearch")
        .withIndex("by_is_active", (q) => q.eq("isActive", true))
        .collect();

  if (rows.length > 0 || (await ctx.db.query("productSearch").first())) {
    return rows;
  }

  // Fallback until `pnpm backfill-product-search` has populated the table.
  // TODO: remove once the backfill has run in every deployment.
  const products = cafeId
    ? await ctx.db
        .query("products")
        .withIndex("by_cafe_active", (q) =>
          q.eq("cafeId", cafeId).eq("isActive", true)
        )
        .collect()
    : await ctx.db
        .query("products")
        .withIndex("by_is_active_added_at", (q) => q.eq("isActive", true))
        .collect();
  return products.map((product) => buildSearchRow(product._id, product));
}

export const search = query({
  args: {
    searchTerm: v.optional(v.string()),
    cafeId: v.optional(v.id("cafes")),
    category: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { searchTerm, cafeId, category, limit = 50 }) => {
    // Return empty array if no search criteria provided
    if (!(searchTerm?.trim() || cafeId || category)) {
      return [];
    }

    let rows = await loadSearchRows(ctx, cafeId);

    // Filter by category if specified
    if (category) {
      const targetCategory = category.toLowerCase();
      rows = rows.filter((r) => r.category?.toLowerCase() === targetCategory);
    }

    // Filter by search term if specified
    if (searchTerm?.trim()) {
      const term = normalizeSearchText(searchTerm);
      rows = rows.filter((r) => r.nameKey.includes(term));
    }

    // Sort by name and limit before reading the full documents
    const selected = rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, limit);

    const productWithCafes = await Promise.all(
      selected.map(async ({ productId }) => {
        const product = await ctx.db.get(productId);
        if (!product) {
          return null;
        }
        const cafe = await ctx.db.get(product.cafeId);
        return {
          ...product,
          cafeName: cafe?.name || "",
          imageUrl: await resolveImageUrl(ctx, product.imageStorageId),
        };
      })
    );

    return productWithCafes.filter((product) => product !== null);
  },
});

export const getSuggestions = query({
  args: {
    searchTerm: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { searchTerm, limit = 10 }) => {
    if (!searchTerm.trim()) {
      return [];
    }

    const rows = await loadSearchRows(ctx, undefined);
    const term = normalizeSearchText(searchTerm);

    // Search in name/nameEn
    const matches = rows
      .filter((r) => r.nameKey.includes(term) || r.nameEnKey?.includes(term))
      .slice(0, limit);

    const suggestions = await Promise.all(
      matches.map(async ({ productId }) => {
        const product = await ctx.db.get(productId);
        if (!product) {
          return null;
        }
        return {
          id: product._id,
          name: product.name,
          nameEn: product.nameEn,
          shortId: product.shortId,
        };
      })
    );

    return suggestions.filter((suggestion) => suggestion !== null);
  },
});

interface UpsertProductArgs {
  cafeId: Id<"cafes">;
  category?: string;
  description?: string;
  downloadImages?: boolean;
  externalCategory?: string;
  externalId: string;
  externalImageUrl?: string;
  externalUrl: string;
  imageStorageId?: Id<"_storage">;
  isActive?: boolean;
  name: string;
  nameEn?: string;
  nutritions?: Nutritions;
  price?: number;
}

interface UpsertResult {
  action: string;
  id: Id<"products">;
  // Set when this upsert brought a soft-removed product back to life, so the
  // caller can report an accurate "reactivated" count.
  name?: string;
  reactivated: boolean;
}

type ExistingProduct = Doc<"products">;

function hasNutritionChanges(
  existing?: Nutritions,
  args?: Nutritions
): boolean {
  // Neither side has nutrition data -> no change.
  if (!(existing || args)) {
    return false;
  }
  // Exactly one side has data -> changed.
  if (!(existing && args)) {
    return true;
  }
  // Both sides present -> compare every field.
  return NUTRITION_FIELDS.some((field) => existing[field] !== args[field]);
}

// An optional field the crawl has no value for is not sent at all (Convex
// drops undefined arguments), so the patch keeps the stored value. Counting it
// as a change re-"updated" those products on every upload without changing
// them, e.g. ~186 Twosome products whose nutrition data the crawl no longer
// finds.
function differsIfPresent<T>(stored: T | undefined, next: T | undefined) {
  return next !== undefined && stored !== next;
}

export function hasProductChanges(
  existing: ExistingProduct,
  args: UpsertProductArgs
): boolean {
  const wasActive = existing.isActive ?? true;
  const willBeActive = args.isActive ?? true;

  return (
    existing.name !== args.name ||
    differsIfPresent(existing.nameEn, args.nameEn) ||
    differsIfPresent(existing.category, args.category) ||
    differsIfPresent(existing.externalCategory, args.externalCategory) ||
    existing.externalId !== args.externalId ||
    existing.externalUrl !== args.externalUrl ||
    differsIfPresent(existing.price, args.price) ||
    differsIfPresent(existing.description, args.description) ||
    differsIfPresent(existing.externalImageUrl, args.externalImageUrl) ||
    differsIfPresent(existing.imageStorageId, args.imageStorageId) ||
    (args.nutritions !== undefined &&
      hasNutritionChanges(existing.nutritions, args.nutritions)) ||
    wasActive !== willBeActive ||
    // If becoming active and had removedAt, that's a change
    (willBeActive && existing.removedAt !== undefined)
  );
}

async function scheduleImageDownloadIfNeeded(
  ctx: MutationCtx,
  args: UpsertProductArgs,
  productId: Id<"products">,
  shouldDownload: boolean
): Promise<void> {
  if (
    shouldDownload &&
    args.downloadImages &&
    args.externalImageUrl &&
    !args.imageStorageId
  ) {
    await ctx.scheduler.runAfter(
      0,
      internal.imageDownloader.downloadAndStoreImageAction,
      {
        imageUrl: args.externalImageUrl,
        productId,
        uploadSecret: process.env.CONVEX_UPLOAD_SECRET,
      }
    );
  }
}

/**
 * The uploader stores a new image whenever it can't find the product's current
 * one, then this upsert points the product at it. Delete the file it replaced,
 * unless another product still uses it, so it doesn't linger as an orphan.
 */
async function deleteReplacedImage(
  ctx: MutationCtx,
  existing: ExistingProduct,
  newImageStorageId: Id<"_storage"> | undefined
): Promise<void> {
  const oldImageStorageId = existing.imageStorageId;
  if (
    !(oldImageStorageId && newImageStorageId) ||
    oldImageStorageId === newImageStorageId
  ) {
    return;
  }
  const otherUsers = await ctx.db
    .query("products")
    .withIndex("by_image_storage_id", (q) =>
      q.eq("imageStorageId", oldImageStorageId)
    )
    .take(2);
  if (otherUsers.some((product) => product._id !== existing._id)) {
    return;
  }
  await ctx.storage.delete(oldImageStorageId);
}

async function handleExistingProduct(
  ctx: MutationCtx,
  args: UpsertProductArgs,
  existing: ExistingProduct,
  now: number
): Promise<UpsertResult> {
  const hasChanges = hasProductChanges(existing, args);
  const isNowActive = args.isActive ?? true;
  // A soft-removed product that shows up in the crawl again is reactivated
  // here, by this patch -- not later in `markAsRemoved`. Report it from where
  // it happens so the upload summary counts it.
  const reactivated = existing.isActive === false && isNowActive;

  if (hasChanges) {
    const updateData = {
      ...args,
      updatedAt: now,
      isActive: isNowActive,
      removedAt: isNowActive ? undefined : (existing.removedAt ?? now),
    };
    // Remove downloadImages flag from stored data
    const { downloadImages: _downloadImages, ...dataToStore } = updateData;

    await ctx.db.patch(existing._id, dataToStore);
    await syncProductSearch(ctx, existing._id, { ...existing, ...dataToStore });
    await deleteReplacedImage(ctx, existing, dataToStore.imageStorageId);

    const shouldDownloadImage = !existing.imageStorageId;
    await scheduleImageDownloadIfNeeded(
      ctx,
      args,
      existing._id,
      shouldDownloadImage
    );

    return {
      action: "updated",
      id: existing._id,
      reactivated,
      name: existing.name,
    };
  }

  return { action: "unchanged", id: existing._id, reactivated: false };
}

/**
 * When a cafe changes its `externalId` scheme (e.g. a CMS rebuild), a returning
 * menu item is no longer found by `externalId` and would be recreated as brand
 * new — resetting its `addedAt` and orphaning its reviews/shortId. Before
 * creating, look for a previously soft-removed product in the same cafe whose
 * name matches. Only reuse when the match is unambiguous (exactly one), so a
 * genuinely new drink is never merged into an unrelated old record.
 */
async function findRevivableProduct(
  ctx: MutationCtx,
  cafeId: Id<"cafes">,
  name: string,
  revivableProductId: Id<"products"> | null | undefined
): Promise<ExistingProduct | null> {
  // The bulk uploader resolves the candidate from an index it builds once per
  // upload; scanning here for every new product exceeds the read limit.
  if (revivableProductId !== undefined) {
    if (revivableProductId === null) {
      return null;
    }
    const candidate = await ctx.db.get(revivableProductId);
    const isRevivable =
      candidate?.cafeId === cafeId && candidate.isActive === false;
    return isRevivable ? candidate : null;
  }

  const removed = await ctx.db
    .query("products")
    .withIndex("by_cafe_active", (q) =>
      q.eq("cafeId", cafeId).eq("isActive", false)
    )
    .collect();

  const targetKey = normalizeProductName(name);
  const matches = removed.filter(
    (product) => normalizeProductName(product.name) === targetKey
  );

  return matches.length === 1 ? matches[0] : null;
}

async function createNewProduct(
  ctx: MutationCtx,
  args: UpsertProductArgs,
  now: number,
  addedAt = now
): Promise<UpsertResult> {
  const shortId = generateShortId();

  const insertData = {
    ...args,
    addedAt,
    updatedAt: now,
    isActive: args.isActive ?? true,
    shortId,
  };
  // Remove downloadImages flag from stored data
  const { downloadImages: _downloadImages, ...dataToStore } = insertData;

  const id = await ctx.db.insert("products", dataToStore);
  await syncProductSearch(ctx, id, dataToStore);

  await scheduleImageDownloadIfNeeded(ctx, args, id, true);

  return { action: "created", id, reactivated: false };
}

/**
 * Internal: only the upload pipeline may write products. Exposed as a public
 * mutation this would let anyone with the deployment URL insert or overwrite
 * arbitrary products, since it carries no upload-secret check of its own --
 * `dataUploader.uploadProductsFromJson` is what authenticates the caller.
 */
export const upsertProduct = internalMutation({
  args: {
    cafeId: v.id("cafes"),
    name: v.string(),
    nameEn: v.optional(v.string()),
    category: v.optional(v.string()),
    externalCategory: v.optional(v.string()),
    description: v.optional(v.string()),
    externalImageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    externalId: v.string(),
    externalUrl: v.string(),
    price: v.optional(v.number()),
    nutritions: v.optional(nutritionsValidator),
    downloadImages: v.optional(v.boolean()),
    isActive: v.optional(v.boolean()), // Default to true if not specified
    // Pre-resolved revival candidate (see `findRevivableProduct`): an id, null
    // for "none", or omitted to scan the cafe's removed products here.
    revivableProductId: v.optional(v.union(v.id("products"), v.null())),
    // `addedAt` to use only if this call creates a new product. Existing and
    // revived products keep their own `addedAt`.
    addedAtIfCreated: v.optional(v.number()),
  },
  handler: async (
    ctx,
    { revivableProductId, addedAtIfCreated, ...args }
  ): Promise<UpsertResult> => {
    const now = Date.now();

    // Scope the lookup to the cafe. `externalId` is only unique *within* a
    // cafe -- e.g. "17" is both Starbucks' 스팀 우유 and 매머드커피's 매머드 커피 --
    // so a global `by_external_id` lookup makes the later upload steal the
    // earlier cafe's record, flipping its cafeId and orphaning its reviews.
    const existing = await ctx.db
      .query("products")
      .withIndex("by_cafe_external_id", (q) =>
        q.eq("cafeId", args.cafeId).eq("externalId", args.externalId)
      )
      .first();

    if (existing) {
      return await handleExistingProduct(ctx, args, existing, now);
    }

    // No match by externalId: the item may be a returning product whose
    // externalId changed. Revive the soft-removed record (preserving addedAt,
    // shortId and reviews) instead of creating a duplicate that looks new.
    const revivable = await findRevivableProduct(
      ctx,
      args.cafeId,
      args.name,
      revivableProductId
    );
    if (revivable) {
      return await handleExistingProduct(ctx, args, revivable, now);
    }

    return await createNewProduct(ctx, args, now, addedAtIfCreated);
  },
});

const BULK_IMPORT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_RECENT_PAGE_SIZE = 100;
const MAX_RECENT_PER_CAFE = 20;
// Upper bound on products read per call, so a client-supplied `since` far in
// the past can't turn this into a scan of the whole products table.
const MAX_RECENT_SCAN = 1000;

interface CafeInfo {
  creationTime: number;
  name: string;
}

// Active products added since `since`, newest first. Excludes bulk-imported
// products (added within 24h of cafe creation).
//
// Clients pass `since` from getRecentProductsSince(), which only changes once a
// day. Keeping Date.now() out of the query makes it deterministic, so Convex
// can answer repeat calls from its query cache without reading any documents.
// The Date.now() fallback is only for clients that predate the argument.
async function collectRecentProducts(ctx: QueryCtx, since: number | undefined) {
  const products = await ctx.db
    .query("products")
    .withIndex("by_is_active_added_at", (q) =>
      q
        .eq("isActive", true)
        .gte("addedAt", since ?? getRecentProductsSince(Date.now()))
    )
    .order("desc")
    .take(MAX_RECENT_SCAN);

  // Cache cafe lookups to avoid redundant queries
  const cafeCache = new Map<string, CafeInfo>();
  const getCafe = async (cafeId: Id<"cafes">) => {
    const cached = cafeCache.get(cafeId);
    if (cached) {
      return cached;
    }
    const cafe = await ctx.db.get(cafeId);
    const result = {
      name: cafe?.name || "",
      creationTime: cafe?._creationTime ?? 0,
    };
    cafeCache.set(cafeId, result);
    return result;
  };

  const filtered: { product: Doc<"products">; cafe: CafeInfo }[] = [];
  for (const product of products) {
    const cafe = await getCafe(product.cafeId);
    if (product.addedAt - cafe.creationTime >= BULK_IMPORT_WINDOW_MS) {
      filtered.push({ product, cafe });
    }
  }

  // Already newest first: the index is read in descending addedAt order.
  return filtered;
}

function withCafeAndImage(
  ctx: QueryCtx,
  items: { product: Doc<"products">; cafe: CafeInfo }[]
) {
  return Promise.all(
    items.map(async ({ product, cafe }) => ({
      ...product,
      cafeName: cafe.name,
      imageUrl: await resolveImageUrl(ctx, product.imageStorageId),
    }))
  );
}

function clampCount(value: number | undefined, fallback: number, max: number) {
  return Math.min(Math.max(Math.floor(value ?? fallback), 0), max);
}

export const getRecent = query({
  args: {
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
    cafeId: v.optional(v.id("cafes")),
    since: v.optional(v.number()),
  },
  handler: async (ctx, { limit, offset, cafeId, since }) => {
    const all = await collectRecentProducts(ctx, since);
    const filtered = cafeId
      ? all.filter(({ product }) => product.cafeId === cafeId)
      : all;

    const start = clampCount(offset, 0, Number.MAX_SAFE_INTEGER);
    const size = clampCount(limit, MAX_RECENT_PAGE_SIZE, MAX_RECENT_PAGE_SIZE);
    const products = await withCafeAndImage(
      ctx,
      filtered.slice(start, start + size)
    );

    return { products, totalCount: filtered.length };
  },
});

// Recent products grouped by cafe, with only the first `perCafe` products of
// each cafe. Groups are ordered by their newest product.
export const getRecentByCafe = query({
  args: {
    perCafe: v.optional(v.number()),
    since: v.optional(v.number()),
  },
  handler: async (ctx, { perCafe, since }) => {
    const size = clampCount(perCafe, 4, MAX_RECENT_PER_CAFE);
    const all = await collectRecentProducts(ctx, since);

    const groups = new Map<
      Id<"cafes">,
      { items: typeof all; totalCount: number }
    >();
    for (const item of all) {
      const group = groups.get(item.product.cafeId);
      if (group) {
        group.totalCount += 1;
        if (group.items.length < size) {
          group.items.push(item);
        }
      } else {
        groups.set(item.product.cafeId, {
          items: size > 0 ? [item] : [],
          totalCount: 1,
        });
      }
    }

    // Map keeps insertion order, and `all` is newest first, so groups are
    // already ordered by their newest product.
    const cafes = await Promise.all(
      [...groups.entries()].map(async ([cafeId, group]) => ({
        cafeId,
        cafeName: group.items.at(0)?.cafe.name ?? "",
        totalCount: group.totalCount,
        products: await withCafeAndImage(ctx, group.items),
      }))
    );

    return { cafes, totalCount: all.length };
  },
});

export const getById = query({
  args: { productId: v.id("products") },
  handler: async (ctx, { productId }) => {
    return await ctx.db.get(productId);
  },
});

export const getByExternalId = query({
  args: {
    cafeSlug: v.string(),
    externalId: v.string(),
  },
  handler: async (ctx, { cafeSlug, externalId }) => {
    // First find the cafe by slug
    const cafe = await ctx.db
      .query("cafes")
      .withIndex("by_slug", (q) => q.eq("slug", cafeSlug))
      .first();

    if (!cafe) {
      return null;
    }

    // Then find the product by cafeId and externalId
    const product = await ctx.db
      .query("products")
      .withIndex("by_cafe_external_id", (q) =>
        q.eq("cafeId", cafe._id).eq("externalId", externalId)
      )
      .first();

    return product;
  },
});

export const getByExternalIds = query({
  args: {
    cafeSlug: v.string(),
    externalIds: v.array(v.string()),
  },
  handler: async (ctx, { cafeSlug, externalIds }) => {
    // First find the cafe by slug
    const cafe = await ctx.db
      .query("cafes")
      .withIndex("by_slug", (q) => q.eq("slug", cafeSlug))
      .first();

    if (!cafe) {
      return [];
    }

    // One index lookup per id. The previous `by_cafe` + filter read every
    // product of the cafe, soft-removed ones included, on each upload.
    const found = await Promise.all(
      [...new Set(externalIds)].map((externalId) =>
        ctx.db
          .query("products")
          .withIndex("by_cafe_external_id", (q) =>
            q.eq("cafeId", cafe._id).eq("externalId", externalId)
          )
          .first()
      )
    );
    const products = found.filter((product) => product !== null);

    return products.map((product) => ({
      externalId: product.externalId,
      imageStorageId: product.imageStorageId,
    }));
  },
});

export const getByShortId = query({
  args: { shortId: v.string() },
  handler: async (ctx, { shortId }) => {
    // First try to find by shortId
    const product = await ctx.db
      .query("products")
      .withIndex("by_short_id", (q) => q.eq("shortId", shortId))
      .first();

    if (!product) {
      return null;
    }

    let imageUrl: string | null = null;
    if (product.imageStorageId) {
      imageUrl = await ctx.storage.getUrl(product.imageStorageId);
    }

    return {
      ...product,
      imageUrl,
      ...(await resolveProductPage(ctx, product)),
    };
  },
});

/**
 * Ids of the other products of `product`'s cafe with the same normalized name.
 *
 * Reads only the matching rows through `by_cafe_variant_key`. Scanning every
 * search row of the cafe on each product page view made this query the bulk
 * of the deployment's database bandwidth.
 */
async function findSiblingIds(
  ctx: QueryCtx,
  product: Doc<"products">
): Promise<Id<"products">[]> {
  const variantKey = normalizeProductName(product.name);
  const isSibling = (row: Doc<"productSearch">) =>
    row.productId !== product._id;

  // Rows written before variantKey existed are indexed under undefined. Until
  // `pnpm backfill-product-search` fills them in, compare names in memory.
  // TODO: remove once the backfill has run in every deployment.
  const unkeyed = await ctx.db
    .query("productSearch")
    .withIndex("by_cafe_variant_key", (q) =>
      q.eq("cafeId", product.cafeId).eq("variantKey", undefined)
    )
    .first();
  if (unkeyed) {
    const cafeRows = await ctx.db
      .query("productSearch")
      .withIndex("by_cafe_active", (q) => q.eq("cafeId", product.cafeId))
      .collect();
    return cafeRows
      .filter(
        (row) => isSibling(row) && normalizeProductName(row.name) === variantKey
      )
      .map((row) => row.productId);
  }

  const rows = await ctx.db
    .query("productSearch")
    .withIndex("by_cafe_variant_key", (q) =>
      q.eq("cafeId", product.cafeId).eq("variantKey", variantKey)
    )
    .collect();
  return rows.filter(isSibling).map((row) => row.productId);
}

/**
 * The page search engines should index for `product`, and the label that tells
 * it apart from same-name products of its cafe (see resolveProductVariant).
 *
 * A soft-removed product is often the same drink as an active one: when a
 * cafe's site changes its menu ids, the next crawl adds the drink again under
 * a new externalId and soft-removes the old row. Names are compared like the
 * uploader's revival matching (normalizeProductName).
 */
async function resolveProductPage(
  ctx: QueryCtx,
  product: Doc<"products">
): Promise<ResolvedVariant> {
  const siblingIds = await findSiblingIds(ctx, product);
  const siblings = await Promise.all(siblingIds.map((id) => ctx.db.get(id)));
  const toCandidate = (row: Doc<"products">): VariantCandidate => ({
    shortId: row.shortId,
    isActive: row.isActive !== false,
    addedAt: row.addedAt,
    ...variantTraits(row),
  });
  const self = toCandidate(product);
  return resolveProductVariant(self, [
    self,
    ...siblings.flatMap((row) => (row ? [toCandidate(row)] : [])),
  ]);
}

export const updateImage = mutation({
  args: {
    productId: v.id("products"),
    storageId: v.id("_storage"),
    uploadSecret: v.optional(v.string()),
  },
  handler: async (ctx, { productId, storageId, uploadSecret }) => {
    verifyUploadSecret(uploadSecret);

    // Get the current product to check for existing image
    const product = await ctx.db.get(productId);
    if (!product) {
      throw new Error(`Product ${productId} not found`);
    }

    const oldImageStorageId = product.imageStorageId;
    const now = Date.now();

    // Update product with new image
    await ctx.db.patch(productId, {
      imageStorageId: storageId,
      updatedAt: now,
    });

    // Clean up old image if it exists and is different from new one
    if (oldImageStorageId && oldImageStorageId !== storageId) {
      try {
        await ctx.storage.delete(oldImageStorageId);
      } catch (_error) {
        // Old image cleanup is not critical - don't fail the update
      }
    }

    return { success: true, oldImageCleaned: !!oldImageStorageId };
  },
});

export const getAllWithImages = query({
  args: { uploadSecret: v.optional(v.string()) },
  handler: async (ctx, { uploadSecret }) => {
    verifyUploadSecret(uploadSecret);

    const products = await ctx.db
      .query("products")
      .filter((q) => q.neq(q.field("imageStorageId"), undefined))
      .collect();

    // Sort by updatedAt (latest first) to prioritize recent uploads
    return products.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const deleteProduct = mutation({
  args: {
    productId: v.id("products"),
    uploadSecret: v.optional(v.string()),
  },
  handler: async (ctx, { productId, uploadSecret }) => {
    verifyUploadSecret(uploadSecret);

    const product = await ctx.db.get(productId);
    if (!product) {
      return { success: false, error: "Product not found" };
    }

    // Delete associated reviews (and their images) first. Otherwise the
    // reviews are orphaned: getUserReviews resolves their `product` to null,
    // and ReviewInUserPage then queries cafes.getById with an undefined
    // cafeId, crashing the profile page.
    const reviews = await ctx.db
      .query("reviews")
      .withIndex("by_product", (q) => q.eq("productId", productId))
      .collect();

    for (const review of reviews) {
      await releaseStorageIds(ctx, review.imageStorageIds ?? []);
      await ctx.db.delete(review._id);
    }

    // Clean up associated image
    if (product.imageStorageId) {
      try {
        await ctx.storage.delete(product.imageStorageId);
      } catch (_error) {
        // Image cleanup failure - not critical for product deletion
      }
    }

    // Delete the product
    await ctx.db.delete(productId);
    await removeProductSearch(ctx, productId);

    return {
      success: true,
      imageCleaned: !!product.imageStorageId,
      reviewsDeleted: reviews.length,
    };
  },
});

/**
 * Soft-remove the cafe's active products that the latest crawl no longer lists.
 *
 * Internal: as a public mutation, anyone with the deployment URL could call this
 * with an empty `currentExternalIds` and take a whole cafe's menu offline.
 *
 * Reactivation is deliberately NOT handled here: a returning product is found
 * by `upsertProduct` (its externalId still matches) and reactivated by that
 * patch, before this ever runs. The second pass this function used to do could
 * therefore never match anything -- it scanned every removed product in the
 * cafe only to always report zero.
 */
export const markAsRemoved = internalMutation({
  args: {
    cafeId: v.id("cafes"),
    currentExternalIds: v.array(v.string()),
  },
  handler: async (ctx, { cafeId, currentExternalIds }) => {
    // Read only the active products straight from the index; the previous
    // `by_cafe` + filter also pulled in every soft-removed product.
    const activeProducts = await ctx.db
      .query("products")
      .withIndex("by_cafe_active", (q) =>
        q.eq("cafeId", cafeId).eq("isActive", true)
      )
      .collect();

    return await softRemoveMissingProducts(
      ctx,
      activeProducts,
      new Set(currentExternalIds)
    );
  },
});

/**
 * Soft-remove each of `activeProducts` whose externalId is not in
 * `crawledIds`. Shared by `markAsRemoved` and the bulk uploader, which passes
 * the active products it already read instead of scanning them again.
 */
export async function softRemoveMissingProducts(
  ctx: MutationCtx,
  activeProducts: Doc<"products">[],
  crawledIds: Set<string>
): Promise<{ removed: number; removedProducts: string[] }> {
  const now = Date.now();
  const removedProducts: string[] = [];

  for (const product of activeProducts) {
    if (!crawledIds.has(product.externalId)) {
      await ctx.db.patch(product._id, {
        isActive: false,
        removedAt: now,
        updatedAt: now,
      });
      await syncProductSearch(ctx, product._id, {
        ...product,
        isActive: false,
      });
      removedProducts.push(product.name);
    }
  }

  return {
    removed: removedProducts.length,
    removedProducts,
  };
}

/**
 * Restore per-product `addedAt` values.
 *
 * `backdateReimportedProducts` collapses a whole re-import batch onto a single
 * timestamp, which is the right trade when the alternative is the batch
 * flooding the new-products list -- but it discards the real dates. Those dates
 * survive on the soft-removed records the re-import left behind (the id scheme
 * changed, the old rows did not go away), so they can be read back and
 * reapplied here.
 *
 * Idempotent: a product already carrying the requested timestamp is skipped.
 * Run with `dryRun: true` first to see what would change.
 */
export const restoreAddedAt = mutation({
  args: {
    updates: v.array(
      v.object({
        productId: v.id("products"),
        addedAt: v.number(),
      })
    ),
    dryRun: v.optional(v.boolean()),
    uploadSecret: v.optional(v.string()),
  },
  handler: async (ctx, { updates, dryRun, uploadSecret }) => {
    verifyUploadSecret(uploadSecret);

    const changed: Array<{ from: number; name: string; to: number }> = [];
    const missing: string[] = [];
    let alreadyCorrect = 0;

    for (const { productId, addedAt } of updates) {
      const product = await ctx.db.get(productId);
      if (!product) {
        missing.push(productId);
        continue;
      }
      if (product.addedAt === addedAt) {
        alreadyCorrect++;
        continue;
      }
      if (!dryRun) {
        await ctx.db.patch(productId, { addedAt });
      }
      changed.push({ name: product.name, from: product.addedAt, to: addedAt });
    }

    return {
      dryRun: dryRun ?? false,
      requested: updates.length,
      changed: changed.length,
      alreadyCorrect,
      missing: missing.length,
      sample: changed.slice(0, 10),
    };
  },
});

/**
 * One-time repair for a cafe whose menu was re-imported under a new
 * `externalId` scheme, which recreated every item with a fresh `addedAt` and
 * flooded the "new products" list. Backdates the re-imported items to the cafe
 * creation time so they leave the 30-day new window. Idempotent: items already
 * older than the target are skipped. Run with `dryRun: true` first to preview.
 */
export const backdateReimportedProducts = mutation({
  args: {
    cafeSlug: v.string(),
    // Only affect products added on/before this timestamp (ms). Use it to scope
    // the fix to the mass-import batch and spare genuinely newer arrivals.
    importedBefore: v.optional(v.number()),
    // Timestamp (ms) to backdate matched products to. Defaults to the cafe
    // creation time; override if that is not comfortably older than 30 days.
    targetAddedAt: v.optional(v.number()),
    dryRun: v.optional(v.boolean()),
    uploadSecret: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { cafeSlug, importedBefore, targetAddedAt, dryRun, uploadSecret }
  ) => {
    verifyUploadSecret(uploadSecret);

    const cafe = await ctx.db
      .query("cafes")
      .withIndex("by_slug", (q) => q.eq("slug", cafeSlug))
      .first();
    if (!cafe) {
      throw new Error(`Cafe not found for slug: ${cafeSlug}`);
    }

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const target = targetAddedAt ?? cafe._creationTime;
    const cutoff = importedBefore ?? Date.now();

    const active = await ctx.db
      .query("products")
      .withIndex("by_cafe_active", (q) =>
        q.eq("cafeId", cafe._id).eq("isActive", true)
      )
      .collect();

    // Products currently inside the 30-day "new" window that were (re)created
    // after the cafe already existed — i.e. the re-import batch, not genuine
    // launch-day imports (those are already near the cafe creation time).
    const toBackdate = active.filter(
      (p) =>
        p.addedAt >= thirtyDaysAgo && p.addedAt <= cutoff && p.addedAt > target
    );

    if (!dryRun) {
      await Promise.all(
        toBackdate.map((p) => ctx.db.patch(p._id, { addedAt: target }))
      );
    }

    return {
      cafe: cafe.name,
      dryRun: dryRun ?? false,
      target,
      count: toBackdate.length,
      sample: toBackdate
        .slice(0, 10)
        .map((p) => ({ name: p.name, from: p.addedAt })),
    };
  },
});

/**
 * One-time move of products to another cafe when a brand that shared a
 * cafe's crawl is split into its own cafe (매머드 익스프레스 out of
 * 매머드커피). Re-uploading them under the new cafe would create fresh
 * records -- new shortIds, reviews left behind on soft-removed rows, and a
 * flood of "new" products -- so the existing records are re-parented instead,
 * keeping their id, shortId, addedAt and reviews.
 *
 * Matches by `externalId`, which must be unique across both cafes for the
 * moved items. Idempotent: items already in the target cafe are skipped. Run
 * with `dryRun: true` first to preview.
 */
export const moveProductsToCafe = mutation({
  args: {
    fromCafeSlug: v.string(),
    toCafeSlug: v.string(),
    externalIds: v.array(v.string()),
    dryRun: v.optional(v.boolean()),
    uploadSecret: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { fromCafeSlug, toCafeSlug, externalIds, dryRun, uploadSecret }
  ) => {
    verifyUploadSecret(uploadSecret);

    const getCafe = async (slug: string) => {
      const cafe = await ctx.db
        .query("cafes")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique();
      if (!cafe) {
        throw new Error(`Cafe not found: ${slug}`);
      }
      return cafe;
    };
    const fromCafe = await getCafe(fromCafeSlug);
    const toCafe = await getCafe(toCafeSlug);

    const moved: string[] = [];
    const missing: string[] = [];
    let alreadyMoved = 0;

    for (const externalId of externalIds) {
      const inTarget = await ctx.db
        .query("products")
        .withIndex("by_cafe_external_id", (q) =>
          q.eq("cafeId", toCafe._id).eq("externalId", externalId)
        )
        .first();
      if (inTarget) {
        alreadyMoved++;
        continue;
      }

      const product = await ctx.db
        .query("products")
        .withIndex("by_cafe_external_id", (q) =>
          q.eq("cafeId", fromCafe._id).eq("externalId", externalId)
        )
        .first();
      if (!product) {
        missing.push(externalId);
        continue;
      }

      if (!dryRun) {
        await ctx.db.patch(product._id, {
          cafeId: toCafe._id,
          updatedAt: Date.now(),
        });
        await syncProductSearch(ctx, product._id, {
          ...product,
          cafeId: toCafe._id,
        });
      }
      moved.push(product.name);
    }

    return {
      dryRun: dryRun ?? false,
      requested: externalIds.length,
      moved: moved.length,
      alreadyMoved,
      missing,
      sample: moved.slice(0, 10),
    };
  },
});

// Lightweight page of product URLs for /sitemap.xml. Paginated so the sitemap
// can cover the whole catalog without hitting per-query read limits.
export const listForSitemap = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db.query("products").paginate(paginationOpts);
    return {
      ...result,
      page: result.page.map((product) => ({
        shortId: product.shortId,
        updatedAt: product.updatedAt,
        // Lets the sitemap list only pages that are their own canonical
        // (see resolveProductPage).
        cafeId: product.cafeId,
        nameKey: normalizeProductName(product.name),
        isActive: product.isActive !== false,
        addedAt: product.addedAt,
        ...variantTraits(product),
      })),
    };
  },
});
