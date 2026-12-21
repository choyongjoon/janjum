import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

/**
 * Delete a product image file unless a product still points at it. Call after
 * the write that dropped the reference. Returns whether the file was deleted.
 *
 * Best-effort: a file that is already gone must not roll back the caller.
 */
export async function deleteUnusedProductImage(
  ctx: MutationCtx,
  storageId: Id<"_storage">
): Promise<boolean> {
  const user = await ctx.db
    .query("products")
    .withIndex("by_image_storage_id", (q) => q.eq("imageStorageId", storageId))
    .first();
  if (user) {
    return false;
  }
  try {
    await ctx.storage.delete(storageId);
    return true;
  } catch (_error) {
    return false;
  }
}
