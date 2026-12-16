import { addDays } from "./dates";
import type { CafeEvent } from "./sources";

/** Posts without an end date (new-menu news, open-ended promotions) stay this long. */
export const UNDATED_EVENT_DAYS = 45;
/** At most this many per cafe, newest first. */
export const MAX_EVENTS_PER_CAFE = 20;

export type ReadyCafeEvent = CafeEvent & { sortDate: string };

/**
 * Keeps the posts worth showing today: not ended, and when there's no end
 * date, posted recently. Drops duplicates and posts without any date.
 */
export const selectCurrentEvents = (
  events: CafeEvent[],
  today: string
): ReadyCafeEvent[] => {
  const oldestUndated = addDays(today, -UNDATED_EVENT_DAYS);
  const seen = new Set<string>();
  const ready: ReadyCafeEvent[] = [];
  for (const event of events) {
    const sortDate = event.startDate ?? event.sortDate;
    if (!sortDate || seen.has(event.externalId)) {
      continue;
    }
    // An end before the start is a typo; trust the start.
    const endDate =
      event.endDate && event.endDate >= sortDate ? event.endDate : undefined;
    const current = endDate ? endDate >= today : sortDate >= oldestUndated;
    if (!current) {
      continue;
    }
    seen.add(event.externalId);
    ready.push({ ...event, endDate, sortDate });
  }
  return ready
    .sort((a, b) => b.sortDate.localeCompare(a.sortDate))
    .slice(0, MAX_EVENTS_PER_CAFE);
};
