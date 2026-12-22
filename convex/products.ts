import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { getRecentProductsSince } from "../shared/recentProducts";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { nameKeyVariants } from "./menuRanking";
import { nutritionsValidator } from "./nutritionsValidator";
import { familyKey, memberTemperature } from "./productFamilies";
import { deleteUnusedProductImage } from "./productImages";
import { normalizeProductName } from "./productMatching";
import {
  buildSearchRow,
  normalizeSearchText,
  removeProductSearch,
  type SearchRow,
} from "./productSearch";
import {
  createNewProduct,
  findRevivableProduct,
  handleExistingProduct,
  type UpsertResult,
} from "./productUpsert";
import {
  type ResolvedVariant,
  resolveProductVariant,
  type VariantCandidate,
  variantTraits,
} from "./productVariants";
import { compareSearchRows, coreNameKey } from "./searchRanking";
import { releaseStorageIds } from "./storageOwnership";
import { verifyUploadSecret } from "./uploadSecret";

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

    // Best matches first (see searchRanking), then limit before reading the
    // full documents
    const rankTerm = searchTerm?.trim()
      ? normalizeSearchText(searchTerm)
      : undefined;
    const selected = rows
      .sort((a, b) => compareSearchRows(a, b, rankTerm))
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
      .sort((a, b) => compareSearchRows(a, b, term))
      .slice(0, limit);

    const suggestions = await Promise.all(
      matches.map(async ({ productId }) => {
        const product = await ctx.db.get(productId);
        if (!product) {
          return null;
        }
        const cafe = await ctx.db.get(product.cafeId);
        return {
          id: product._id,
          cafeName: cafe?.name ?? "",
          name: product.name,
          nameEn: product.nameEn,
          shortId: product.shortId,
        };
      })
    );

    return suggestions.filter((suggestion) => suggestion !== null);
  },
});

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
 * The drink's size and temperature variants that are on sale, for the
 * product page's selector (see productFamilies). Reads only the search rows
 * whose nameKey is one of the drink's marked names, never the whole menu.
 */
export const getFamily = query({
  args: { productId: v.id("products") },
  handler: async (ctx, { productId }) => {
    const product = await ctx.db.get(productId);
    if (!product) {
      return [];
    }
    const key = familyKey(product);
    const core = coreNameKey(normalizeSearchText(product.name));
    const rowGroups = await Promise.all(
      nameKeyVariants(core).map((nameKey) =>
        ctx.db
          .query("productSearch")
          .withIndex("by_name_key", (q) => q.eq("nameKey", nameKey))
          .collect()
      )
    );
    const ids = new Set(
      rowGroups
        .flat()
        .filter((row) => row.cafeId === product.cafeId && row.isActive)
        .map((row) => row.productId)
    );
    ids.add(product._id);
    const members = (
      await Promise.all([...ids].map((id) => ctx.db.get(id)))
    ).flatMap((member) =>
      member &&
      (member._id === product._id || member.isActive !== false) &&
      familyKey(member) === key
        ? [member]
        : []
    );
    return members.map((member) => ({
      shortId: member.shortId,
      name: member.name,
      temperature: memberTemperature(member),
      servingSize: member.nutritions?.servingSize,
      servingSizeUnit: member.nutritions?.servingSizeUnit,
      price: member.price,
    }));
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

    if (oldImageStorageId && oldImageStorageId !== storageId) {
      await deleteUnusedProductImage(ctx, oldImageStorageId);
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

    await ctx.db.delete(productId);
    await removeProductSearch(ctx, productId);
    if (product.imageStorageId) {
      await deleteUnusedProductImage(ctx, product.imageStorageId);
    }

    return {
      success: true,
      imageCleaned: !!product.imageStorageId,
      reviewsDeleted: reviews.length,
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
