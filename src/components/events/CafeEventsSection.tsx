import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { CafeEventList } from "./CafeEventList";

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

/** The cafe's current official events and new-menu news, if it has any. */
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
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold text-xl">{cafeName} 이벤트·소식</h2>
        <Link className="btn btn-ghost btn-sm" to="/events">
          전체 카페 보기
        </Link>
      </div>
      <CafeEventList events={events} />
      <p className="mt-2 text-base-content/60 text-xs">
        {cafeName} 공식 홈페이지에 올라온 글이에요. 자세한 내용과 참여 방법은
        원문에서 확인하세요.
      </p>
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
