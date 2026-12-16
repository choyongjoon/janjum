import { addDays } from "./dates";
import type { CafeEvent } from "./sources";

/** Posts without an end date (new-menu news, open-ended promotions) stay this long. */
export const UNDATED_EVENT_DAYS = 45;
/** At most this many per cafe, newest first. */
export const MAX_EVENTS_PER_CAFE = 20;

/** Ends this far out mean "until sold out" (Starbucks writes 2999-12-31). */
const OPEN_ENDED_YEARS = 10;

/** Winner lists and similar follow-ups aren't something to take part in. */
const FOLLOW_UP_TITLE_PATTERN = /(?:당첨자|수상자)\s*(?:발표|안내)/;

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
  const openEndedFrom = addDays(today, OPEN_ENDED_YEARS * 365);
  const seen = new Set<string>();
  const ready: ReadyCafeEvent[] = [];
  for (const event of events) {
    const sortDate = event.startDate ?? event.sortDate;
    if (
      !sortDate ||
      seen.has(event.externalId) ||
      FOLLOW_UP_TITLE_PATTERN.test(event.title)
    ) {
      continue;
    }
    // An end before the start is a typo; trust the start.
    const endDate =
      event.endDate &&
      event.endDate >= sortDate &&
      event.endDate < openEndedFrom
        ? event.endDate
        : undefined;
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
