import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { PublicCafeEvent } from "../../../convex/cafeEvents";
import { ExternalLinkIcon } from "../icons/ExternalLinkIcon";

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

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Today in Korea as "YYYY-MM-DD". */
const todayInKorea = () =>
  new Date(Date.now() + KST_OFFSET_MS).toISOString().slice(0, 10);

/** "오늘 마감" or "D-3" for an event ending within a week, else undefined. */
export function deadlineLabel(
  endDate: string | undefined,
  today: string
): string | undefined {
  if (!endDate) {
    return;
  }
  const days = Math.round((Date.parse(endDate) - Date.parse(today)) / DAY_MS);
  if (days < 0 || days > 7) {
    return;
  }
  return days === 0 ? "오늘 마감" : `D-${days}`;
}

/**
 * Today's date, set only in the browser: pages are cached for days, so a
 * date rendered on the server would go stale (and mismatch on hydration).
 */
function useToday() {
  const [today, setToday] = useState<string>();
  useEffect(() => setToday(todayInKorea()), []);
  return today;
}

export function CafeEventList({
  events,
  showCafe = false,
}: {
  events: CafeEventWithCafe[];
  showCafe?: boolean;
}) {
  const today = useToday();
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
            {today && deadlineLabel(event.endDate, today) && (
              <span className="badge badge-sm badge-error badge-soft">
                {deadlineLabel(event.endDate, today)}
              </span>
            )}
          </div>
          <a
            className="link link-hover font-medium"
            href={event.url}
            rel="noopener nofollow"
            target="_blank"
          >
            {event.title}
            <ExternalLinkIcon className="ml-1 inline h-3 w-3 align-baseline opacity-60" />
            <span className="sr-only">(새 창)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
