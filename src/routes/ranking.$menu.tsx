import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { JsonLd } from "~/components/JsonLd";
import { NotFound } from "~/components/NotFound";
import { RankingList } from "~/components/ranking/RankingList";
import { RankingTopicLinks } from "~/components/ranking/RankingTopicLinks";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../convex/_generated/api";
import {
  findRankingTopic,
  RANKING_METRICS,
  type RankingMetric,
  sortRankingEntries,
  type Temperature,
} from "../../convex/menuRanking";
import {
  rankedCafeCount,
  rankingDescription,
  rankingTitle,
} from "../utils/menuRankingText";
import { canonicalLink, seo } from "../utils/seo";
import { menuRankingJsonLd, rankingPath } from "../utils/structuredData";

const rankingQuery = (topic: string) =>
  staticConvexQuery(api.rankings.getMenuRanking, { topic });

export const Route = createFileRoute("/ranking/$menu")({
  component: MenuRankingPage,
  loader: async ({ context, params }) => {
    const topic = findRankingTopic(params.menu);
    if (!topic) {
      throw notFound();
    }
    const ranking = await context.queryClient.ensureQueryData(
      rankingQuery(topic.slug)
    );
    return {
      topic,
      description: rankingDescription(topic.name, ranking),
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {};
    }
    const { topic, description } = loaderData;
    const path = rankingPath(topic.slug);
    return {
      meta: [
        ...seo({
          title: `${rankingTitle(topic.name)} | 잔점`,
          description,
          keywords: `${topic.name} 가격, ${topic.name} 카페인, ${topic.name} 칼로리, 카페 ${topic.name} 비교, ${topic.name} 순위`,
          path,
        }),
      ],
      links: canonicalLink(path),
    };
  },
  notFoundComponent: () => <NotFound />,
});

const TEMPERATURES: { key: Temperature; label: string }[] = [
  { key: "ICE", label: "아이스" },
  { key: "HOT", label: "따뜻한" },
];

function MenuRankingPage() {
  const { topic } = Route.useLoaderData();
  const { data: ranking } = useSuspenseQuery(rankingQuery(topic.slug));
  const [temperature, setTemperature] = useState<Temperature>("ICE");
  const [metric, setMetric] = useState<RankingMetric>("price");

  const title = rankingTitle(topic.name);
  const entries = ranking
    ? sortRankingEntries(
        temperature === "ICE" ? ranking.ice : ranking.hot,
        metric
      )
    : [];
  // The server-rendered order (iced, by price) is what the JSON-LD describes.
  const defaultOrder = ranking ? sortRankingEntries(ranking.ice, "price") : [];

  return (
    <div className="min-h-screen bg-base-200">
      <JsonLd data={menuRankingJsonLd(topic, title, defaultOrder)} />
      <div className="container mx-auto max-w-2xl px-4 py-6">
        <nav aria-label="breadcrumb" className="breadcrumbs text-sm">
          <ul>
            <li>
              <Link to="/">잔점</Link>
            </li>
            <li>
              <Link to="/ranking">메뉴 순위</Link>
            </li>
            <li>{topic.name}</li>
          </ul>
        </nav>

        <h1 className="mt-2 font-bold text-2xl md:text-3xl">{title}</h1>
        <p className="mt-2 text-base-content/70">
          {topic.description}.{" "}
          {ranking ? `${rankedCafeCount(ranking)}개 카페의 ` : ""}
          {topic.name}를 기본 사이즈 기준으로 비교했어요.
        </p>

        <div className="mt-6 flex flex-col gap-3">
          <div aria-label="온도" className="tabs tabs-box w-fit" role="tablist">
            {TEMPERATURES.map((option) => (
              <button
                aria-selected={temperature === option.key}
                className={`tab ${temperature === option.key ? "tab-active" : ""}`}
                key={option.key}
                onClick={() => setTemperature(option.key)}
                role="tab"
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">정렬 기준</legend>
            {RANKING_METRICS.map((option) => (
              <button
                aria-pressed={metric === option.key}
                className={`btn btn-sm ${metric === option.key ? "btn-primary" : "btn-outline"}`}
                key={option.key}
                onClick={() => setMetric(option.key)}
                type="button"
              >
                {option.sortLabel}
              </button>
            ))}
          </fieldset>
        </div>

        <RankingList entries={entries} metric={metric} />

        <p className="mt-6 text-base-content/60 text-sm">
          용량은 카페마다 달라요. 같은 메뉴가 여러 사이즈면 가장 작은 기본
          사이즈를 보여주고, 디카페인은 뺐어요. 가격과 영양 정보는 각 카페 공식
          홈페이지 기준이며 매장이나 시점에 따라 다를 수 있어요. 정보가 없는
          카페는 순위 맨 아래에 있어요.
        </p>

        <RankingTopicLinks currentSlug={topic.slug} />
      </div>
    </div>
  );
}
