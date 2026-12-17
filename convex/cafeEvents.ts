import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, type QueryCtx, query } from "./_generated/server";
import { verifyUploadSecret } from "./uploadSecret";

/**
 * Official events / promotions / news posts of each cafe (title, dates, link).
 * `pnpm events` (actors/events) collects them daily from the cafes' own sites
 * and replaces a cafe's list with `syncForCafe`.
 */

const eventInput = v.object({
  externalId: v.string(),
  kind: v.union(v.literal("event"), v.literal("news")),
  title: v.string(),
  url: v.string(),
  startDate: v.optional(v.string()),
  endDate: v.optional(v.string()),
  sortDate: v.string(),
});

// A cafe lists a few dozen current posts; the collector caps what it sends.
const MAX_EVENTS_PER_CAFE = 60;

const sameEvent = (
  existing: Doc<"cafeEvents">,
  incoming: typeof eventInput.type
) =>
  existing.kind === incoming.kind &&
  existing.title === incoming.title &&
  existing.url === incoming.url &&
  existing.startDate === incoming.startDate &&
  existing.endDate === incoming.endDate &&
  existing.sortDate === incoming.sortDate;

/**
 * Makes the cafe's stored events match `events`: inserts new ones, updates
 * changed ones and deletes the ones no longer listed (ended or taken down).
 */
export const syncForCafe = mutation({
  args: {
    cafeSlug: v.string(),
    events: v.array(eventInput),
    uploadSecret: v.string(),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx, { cafeSlug, events, uploadSecret, dryRun = false }) => {
    verifyUploadSecret(uploadSecret);
    if (events.length > MAX_EVENTS_PER_CAFE) {
      throw new Error(
        `Too many events for ${cafeSlug}: ${events.length} > ${MAX_EVENTS_PER_CAFE}`
      );
    }

    const cafe = await ctx.db
      .query("cafes")
      .withIndex("by_slug", (q) => q.eq("slug", cafeSlug))
      .first();
    if (!cafe) {
      throw new Error(`Cafe not found: ${cafeSlug}`);
    }

    const existing = await ctx.db
      .query("cafeEvents")
      .withIndex("by_cafe_external_id", (q) => q.eq("cafeId", cafe._id))
      .collect();
    const existingById = new Map(existing.map((e) => [e.externalId, e]));
    const incomingIds = new Set(events.map((e) => e.externalId));

    let created = 0;
    let updated = 0;
    let removed = 0;
    const now = Date.now();

    for (const event of events) {
      const current = existingById.get(event.externalId);
      if (!current) {
        created += 1;
        if (!dryRun) {
          await ctx.db.insert("cafeEvents", {
            ...event,
            cafeId: cafe._id,
            firstSeenAt: now,
          });
        }
      } else if (!sameEvent(current, event)) {
        updated += 1;
        if (!dryRun) {
          await ctx.db.patch(current._id, event);
        }
      }
    }

    for (const event of existing) {
      if (!incomingIds.has(event.externalId)) {
        removed += 1;
        if (!dryRun) {
          await ctx.db.delete(event._id);
        }
      }
    }

    return { created, updated, removed, total: events.length };
  },
});

const MAX_LIMIT = 50;

const clampLimit = (limit: number) =>
  Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit)));

const toPublicEvent = (event: Doc<"cafeEvents">) => ({
  _id: event._id,
  kind: event.kind,
  title: event.title,
  url: event.url,
  startDate: event.startDate,
  endDate: event.endDate,
  sortDate: event.sortDate,
});

export type PublicCafeEvent = ReturnType<typeof toPublicEvent>;

/** A cafe's events, newest first. */
export const getByCafe = query({
  args: { cafeId: v.id("cafes"), limit: v.number() },
  handler: async (ctx, { cafeId, limit }) => {
    const events = await ctx.db
      .query("cafeEvents")
      .withIndex("by_cafe_sort_date", (q) => q.eq("cafeId", cafeId))
      .order("desc")
      .take(clampLimit(limit));
    return events.map(toPublicEvent);
  },
});

const getCafeSummaries = async (ctx: QueryCtx, cafeIds: Id<"cafes">[]) => {
  const unique = [...new Set(cafeIds)];
  const cafes = await Promise.all(unique.map((id) => ctx.db.get(id)));
  return new Map(
    cafes
      .filter((cafe): cafe is Doc<"cafes"> => cafe !== null)
      .map((cafe) => [cafe._id, { name: cafe.name, slug: cafe.slug }])
  );
};

/** Every cafe's events, newest first, with the cafe's name and slug. */
export const getRecent = query({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const events = await ctx.db
      .query("cafeEvents")
      .withIndex("by_sort_date")
      .order("desc")
      .take(clampLimit(limit));
    const cafes = await getCafeSummaries(
      ctx,
      events.map((e) => e.cafeId)
    );
    return events.flatMap((event) => {
      const cafe = cafes.get(event.cafeId);
      return cafe
        ? [
            {
              ...toPublicEvent(event),
              cafeName: cafe.name,
              cafeSlug: cafe.slug,
            },
          ]
        : [];
    });
  },
});
