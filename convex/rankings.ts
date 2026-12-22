import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query } from "./_generated/server";
import {
  candidateNameKeys,
  findRankingTopic,
  pickCafeEntries,
  pricePer100ml,
  type Temperature,
} from "./menuRanking";

/**
 * One drink per cafe for a ranking page, for both temperatures.
 *
 * Reads only the products whose name is one of the topic's candidate names,
 * through `productSearch.by_name_key` (a few dozen index lookups that each
 * match a handful of rows), never a scan of the whole menu.
 */
export const getMenuRanking = query({
  args: { topic: v.string() },
  handler: async (ctx, { topic: slug }) => {
    const topic = findRankingTopic(slug);
    if (!topic) {
      return null;
    }

    const rowGroups = await Promise.all(
      candidateNameKeys(topic).map((nameKey) =>
        ctx.db
          .query("productSearch")
          .withIndex("by_name_key", (q) => q.eq("nameKey", nameKey))
          .collect()
      )
    );
    const productIds = new Set(
      rowGroups.flat().flatMap((row) => (row.isActive ? [row.productId] : []))
    );
    const products = (
      await Promise.all([...productIds].map((id) => ctx.db.get(id)))
    ).flatMap((product) =>
      product && product.isActive !== false ? [product] : []
    );

    const candidates = products.map((product) => ({
      ...product,
      cafeId: product.cafeId as string,
      servingSize: product.nutritions?.servingSize,
    }));

    const cafeIds = [...new Set(products.map((product) => product.cafeId))];
    const cafes = new Map<string, Doc<"cafes">>();
    for (const cafe of await Promise.all(cafeIds.map((id) => ctx.db.get(id)))) {
      if (cafe) {
        cafes.set(cafe._id, cafe);
      }
    }

    const imageUrls = new Map<string, string | undefined>();
    await Promise.all(
      products.map(async (product) => {
        imageUrls.set(
          product._id,
          product.imageStorageId
            ? ((await ctx.storage.getUrl(product.imageStorageId)) ?? undefined)
            : undefined
        );
      })
    );

    const toEntries = (temperature: Temperature) =>
      pickCafeEntries(candidates, temperature).flatMap(
        ({ product, temperature: shownTemperature }) => {
          const cafe = cafes.get(product.cafeId);
          if (!cafe) {
            return [];
          }
          const nutritions = product.nutritions;
          return [
            {
              cafeName: cafe.name,
              cafeSlug: cafe.slug,
              productName: product.name,
              shortId: product.shortId,
              imageUrl: imageUrls.get(product._id),
              externalImageUrl: product.externalImageUrl,
              temperature: shownTemperature,
              price: product.price,
              servingSize: nutritions?.servingSize,
              servingSizeUnit: nutritions?.servingSizeUnit,
              caffeine: nutritions?.caffeine,
              calories: nutritions?.calories,
              sugar: nutritions?.sugar,
              pricePer100ml: pricePer100ml({
                price: product.price,
                servingSize: nutritions?.servingSize,
                servingSizeUnit: nutritions?.servingSizeUnit,
              }),
            },
          ];
        }
      );

    return {
      slug: topic.slug,
      ice: toEntries("ICE"),
      hot: toEntries("HOT"),
    };
  },
});
