import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { nutritionsValidator } from "./nutritionsValidator";

export default defineSchema({
  cafes: defineTable({
    name: v.string(),
    slug: v.string(),
    imageStorageId: v.optional(v.id("_storage")),
    rank: v.optional(v.number()),
  }).index("by_slug", ["slug"]),
  products: defineTable({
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
    isActive: v.optional(v.boolean()), // Track if product is currently available on cafe website
    addedAt: v.number(),
    updatedAt: v.number(),
    removedAt: v.optional(v.number()), // When product was marked as removed
    shortId: v.string(), // Short URL-friendly ID
    // Review aggregation fields
    averageRating: v.optional(v.number()), // Cached average rating for performance
    totalReviews: v.optional(v.number()), // Cached total review count
  })
    .index("by_cafe", ["cafeId"])
    .index("by_category", ["category"])
    .index("by_external_id", ["externalId"])
    .index("by_cafe_external_id", ["cafeId", "externalId"])
    .index("by_cafe_active", ["cafeId", "isActive"])
    .index("by_short_id", ["shortId"])
    .index("by_rating", ["averageRating"])
    .index("by_is_active_added_at", ["isActive", "addedAt"])
    .index("by_image_storage_id", ["imageStorageId"]),
  // Slim copy of the fields product search filters on. Search does substring
  // matching, which needs every candidate in memory; reading these small rows
  // instead of full product documents keeps that well under the read limit.
  // Kept in sync by convex/productSearch.ts.
  productSearch: defineTable({
    productId: v.id("products"),
    cafeId: v.id("cafes"),
    isActive: v.boolean(),
    name: v.string(),
    nameKey: v.string(), // normalized name, see normalizeSearchText
    nameEnKey: v.optional(v.string()),
    category: v.optional(v.string()),
    // normalizeProductName(name): groups same-name variants (HOT/ICE, sizes)
    // and discontinued copies so a product page reads only its siblings.
    // Optional until `pnpm backfill-product-search` has run.
    variantKey: v.optional(v.string()),
  })
    .index("by_product", ["productId"])
    .index("by_is_active", ["isActive"])
    .index("by_cafe_active", ["cafeId", "isActive"])
    .index("by_cafe_variant_key", ["cafeId", "variantKey"])
    // Exact-name lookups for the menu ranking pages (convex/rankings.ts).
    .index("by_name_key", ["nameKey"]),
  // Official event / promotion / news posts from each cafe's own site:
  // title, dates and a link only (no body text). Kept current by
  // `pnpm events` (actors/events), see convex/cafeEvents.ts.
  cafeEvents: defineTable({
    cafeId: v.id("cafes"),
    externalId: v.string(),
    kind: v.union(v.literal("event"), v.literal("news")),
    title: v.string(),
    url: v.string(),
    startDate: v.optional(v.string()), // YYYY-MM-DD (KST)
    endDate: v.optional(v.string()), // YYYY-MM-DD (KST), inclusive
    // startDate, else the post date: what lists sort by (YYYY-MM-DD).
    sortDate: v.string(),
    firstSeenAt: v.number(),
  })
    .index("by_cafe_external_id", ["cafeId", "externalId"])
    .index("by_cafe_sort_date", ["cafeId", "sortDate"])
    .index("by_sort_date", ["sortDate"]),
  reviews: defineTable({
    productId: v.id("products"),
    userId: v.string(), // Convex users._id (the review author's document id)
    rating: v.number(), // 1-5 scale (1=최악, 2=별로, 3=보통, 3.5=좋음, 4=추천, 4.5=강력추천, 5=최고)
    text: v.optional(v.string()), // Optional review text
    imageStorageIds: v.optional(v.array(v.id("_storage"))), // Up to 2 photos
    createdAt: v.number(),
    updatedAt: v.number(),
    isVisible: v.optional(v.boolean()), // For moderation purposes
  })
    .index("by_product", ["productId"])
    .index("by_user", ["userId"])
    .index("by_product_rating", ["productId", "rating"])
    .index("by_created_at", ["createdAt"]),
  users: defineTable({
    name: v.string(),
    handle: v.string(),
    imageStorageId: v.optional(v.id("_storage")),
    hasCompletedSetup: v.optional(v.boolean()), // Track if user has completed initial setup
    // this the Clerk ID, stored in the subject JWT field
    externalId: v.string(),
  })
    .index("byExternalId", ["externalId"])
    .index("byName", ["name"])
    .index("byHandle", ["handle"])
    .index("byImageStorageId", ["imageStorageId"]),
  // Which user uploaded a storage file, so users can only attach (and later
  // delete) their own uploads. See convex/storageOwnership.ts.
  storageOwners: defineTable({
    storageId: v.id("_storage"),
    userId: v.id("users"),
  }).index("by_storage_id", ["storageId"]),
});
