// One-off repairs of product records, run by hand or from scripts/.
import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { syncProductSearch } from "./productSearch";
import { verifyUploadSecret } from "./uploadSecret";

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
