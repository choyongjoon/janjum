import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  CafeEventList,
  type CafeEventWithCafe,
} from "~/components/events/CafeEventList";
import { recentEventsQueryOptions } from "~/components/events/CafeEventsSection";
import { canonicalLink, seo } from "../utils/seo";

export const Route = createFileRoute("/events")({
  component: EventsPage,
  loader: async (opts) => {
    await opts.context.queryClient.ensureQueryData(recentEventsQueryOptions());
  },
  head: () => ({
    meta: [
      ...seo({
        title: "카페 이벤트·신메뉴 소식 - 잔점",
        description:
          "스타벅스, 메가커피, 컴포즈커피, 빽다방 등 프랜차이즈 카페 공식 홈페이지의 진행 중인 이벤트와 신메뉴 소식을 한곳에서 확인하세요.",
        keywords: "카페 이벤트, 카페 프로모션, 신메뉴 출시, 카페 할인, 잔점",
        path: "/events",
      }),
    ],
    links: canonicalLink("/events"),
  }),
});

const FILTERS = [
  { value: "all", label: "전체" },
  { value: "event", label: "이벤트" },
  { value: "news", label: "신메뉴·소식" },
] as const;

type Filter = (typeof FILTERS)[number]["value"];

function EventsPage() {
  const { data: events } = useSuspenseQuery(recentEventsQueryOptions());
  const [filter, setFilter] = useState<Filter>("all");
  const shown: CafeEventWithCafe[] =
    filter === "all" ? events : events.filter((e) => e.kind === filter);

  return (
    <div className="min-h-screen bg-base-200">
      <div className="container mx-auto max-w-3xl px-4 py-8">
        <h1 className="mb-2 font-bold text-3xl">카페 이벤트·소식</h1>
        <p className="mb-6 text-base-content/70 text-sm">
          카페 공식 홈페이지에 올라온 진행 중인 이벤트와 신메뉴 소식이에요. 매일
          업데이트되며, 제목을 누르면 원문으로 이동해요.
        </p>
        <div className="tabs tabs-box mb-4 w-fit" role="tablist">
          {FILTERS.map((option) => (
            <button
              aria-selected={filter === option.value}
              className={`tab ${filter === option.value ? "tab-active" : ""}`}
              key={option.value}
              onClick={() => setFilter(option.value)}
              role="tab"
              type="button"
            >
              {option.label}
            </button>
          ))}
        </div>
        {shown.length > 0 ? (
          <CafeEventList events={shown} showCafe />
        ) : (
          <p className="rounded-box bg-base-100 px-4 py-6 text-center text-base-content/60">
            지금 진행 중인 글이 없어요.
          </p>
        )}
      </div>
    </div>
  );
}
