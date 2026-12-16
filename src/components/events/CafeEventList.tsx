import { Link } from "@tanstack/react-router";
import type { PublicCafeEvent } from "../../../convex/cafeEvents";

export type CafeEventWithCafe = PublicCafeEvent & {
  cafeName?: string;
  cafeSlug?: string;
};

const KIND_LABEL = {
  event: "이벤트",
  news: "신메뉴·소식",
} as const;

/** "12.15" for this year's dates, "2027.01.05" otherwise. */
const shortDate = (date: string, year: string) => {
  const [y, m, d] = date.split("-");
  return y === year ? `${m}.${d}` : `${y}.${m}.${d}`;
};

export const formatEventPeriod = (event: PublicCafeEvent) => {
  const year = event.sortDate.slice(0, 4);
  if (event.startDate && event.endDate) {
    return event.startDate === event.endDate
      ? shortDate(event.startDate, year)
      : `${shortDate(event.startDate, year)} ~ ${shortDate(event.endDate, year)}`;
  }
  if (event.startDate) {
    return `${shortDate(event.startDate, year)} ~`;
  }
  return `${shortDate(event.sortDate, year)} 게시`;
};

export function CafeEventList({
  events,
  showCafe = false,
}: {
  events: CafeEventWithCafe[];
  showCafe?: boolean;
}) {
  return (
    <ul className="divide-y divide-base-200 rounded-box bg-base-100">
      {events.map((event) => (
        <li className="flex flex-col gap-1 px-4 py-3" key={event._id}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`badge badge-sm ${event.kind === "news" ? "badge-secondary" : "badge-primary"} badge-soft`}
            >
              {KIND_LABEL[event.kind]}
            </span>
            {showCafe && event.cafeSlug && (
              <Link
                className="font-medium hover:underline"
                params={{ slug: event.cafeSlug }}
                to="/cafe/$slug"
              >
                {event.cafeName}
              </Link>
            )}
            <span className="text-base-content/60">
              {formatEventPeriod(event)}
            </span>
          </div>
          <a
            className="link link-hover font-medium"
            href={event.url}
            rel="noopener nofollow"
            target="_blank"
          >
            {event.title}
          </a>
        </li>
      ))}
    </ul>
  );
}
