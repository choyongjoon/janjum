// How the upload pipeline creates, updates, revives and soft-removes products.
// Called by products.upsertProduct and dataUploader.uploadProductsFromJson.
import type { Nutritions } from "../shared/nutritions";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { nutritionsValidator } from "./nutritionsValidator";
import { deleteUnusedProductImage } from "./productImages";
import { normalizeProductName } from "./productMatching";
import { syncProductSearch } from "./productSearch";
import { generateShortId } from "./shortId";

// Field names derived from the validator so changes stay in one place.
const NUTRITION_FIELDS = Object.keys(
  nutritionsValidator.fields
) as (keyof Nutritions)[];

interface UpsertProductArgs {
  cafeId: Id<"cafes">;
  category?: string;
  description?: string;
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

export interface UpsertResult {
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

export async function handleExistingProduct(
  ctx: MutationCtx,
  args: UpsertProductArgs,
  existing: ExistingProduct,
  now: number
): Promise<UpsertResult> {
  const hasChanges = hasProductChanges(existing, args);
  const isNowActive = args.isActive ?? true;
  // A soft-removed product that shows up in the crawl again is reactivated
  // here, by this patch -- not later in
  // `softRemoveMissingProducts`. Report it from where
  // it happens so the upload summary counts it.
  const reactivated = existing.isActive === false && isNowActive;

  if (hasChanges) {
    const updateData = {
      ...args,
      updatedAt: now,
      isActive: isNowActive,
      removedAt: isNowActive ? undefined : (existing.removedAt ?? now),
    };

    await ctx.db.patch(existing._id, updateData);
    await syncProductSearch(ctx, existing._id, { ...existing, ...updateData });

    // The uploader stores a new image whenever it can't find the product's
    // current one. Delete the file it replaced so it doesn't linger.
    if (
      existing.imageStorageId &&
      args.imageStorageId &&
      existing.imageStorageId !== args.imageStorageId
    ) {
      await deleteUnusedProductImage(ctx, existing.imageStorageId);
    }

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
export async function findRevivableProduct(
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

export async function createNewProduct(
  ctx: MutationCtx,
  args: UpsertProductArgs,
  now: number,
  addedAt = now
): Promise<UpsertResult> {
  const shortId = generateShortId();

  const product = {
    ...args,
    addedAt,
    updatedAt: now,
    isActive: args.isActive ?? true,
    shortId,
  };

  const id = await ctx.db.insert("products", product);
  await syncProductSearch(ctx, id, product);

  return { action: "created", id, reactivated: false };
}

/**
 * Soft-remove each of `activeProducts` whose externalId is not in
 * `crawledIds`. The caller passes the active products it already read, so they
 * aren't scanned again.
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
