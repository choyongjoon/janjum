import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { CafeEventList, formatEventPeriod } from "./CafeEventList";

// Kept short: the menu is what most visitors come to the cafe page for.
const CAFE_EVENTS_LIMIT = 3;
const RECENT_EVENTS_LIMIT = 50;
export const HOME_EVENTS_LIMIT = 5;

export const cafeEventsQueryOptions = (cafeId: Id<"cafes">) =>
  staticConvexQuery(api.cafeEvents.getByCafe, {
    cafeId,
    limit: CAFE_EVENTS_LIMIT,
  });

export const recentEventsQueryOptions = () =>
  staticConvexQuery(api.cafeEvents.getRecent, { limit: RECENT_EVENTS_LIMIT });

/**
 * The cafe's current official events and new-menu news, if it has any: a
 * small box of one-line links, so the menu stays near the top of the page.
 */
export function CafeEventsSection({
  cafeId,
  cafeName,
}: {
  cafeId: Id<"cafes">;
  cafeName: string;
}) {
  const { data: events } = useQuery(cafeEventsQueryOptions(cafeId));
  if (!events || events.length === 0) {
    return null;
  }
  return (
    <section
      aria-label={`${cafeName} 이벤트·소식`}
      className="mb-4 rounded-box bg-base-100 px-4 py-2 text-sm md:mb-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-base-content/70 text-xs">
          이벤트·소식
        </h2>
        <Link
          className="link link-hover text-base-content/60 text-xs"
          to="/events"
        >
          더 보기
        </Link>
      </div>
      <ul>
        {events.map((event, index) => (
          <li
            // Phones show only the newest one so the menu starts higher up;
            // the rest are a tap away under 더 보기.
            className={`items-baseline gap-2 py-0.5 ${index === 0 ? "flex" : "hidden md:flex"}`}
            key={event._id}
          >
            <a
              className="link link-hover min-w-0 flex-1 truncate"
              href={event.url}
              rel="noopener nofollow"
              target="_blank"
              title={`${event.title} (${cafeName} 공식 홈페이지)`}
            >
              {event.title}
              <span className="sr-only"> (새 창)</span>
            </a>
            <span className="shrink-0 text-base-content/50 text-xs">
              {formatEventPeriod(event)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The newest events across cafes, for the home page. */
export function RecentEventsSection() {
  const { data: events } = useQuery(recentEventsQueryOptions());
  if (!events || events.length === 0) {
    return null;
  }
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-bold text-3xl">카페 이벤트·소식</h2>
        <Link className="btn btn-ghost btn-sm" to="/events">
          전체 보기
        </Link>
      </div>
      <CafeEventList events={events.slice(0, HOME_EVENTS_LIMIT)} showCafe />
    </div>
  );
}
