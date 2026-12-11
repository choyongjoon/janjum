import { createFileRoute, Link } from "@tanstack/react-router";
import { JsonLd } from "~/components/JsonLd";
import { RANKING_TOPICS } from "../../convex/menuRanking";
import { canonicalLink, seo } from "../utils/seo";
import {
  RANKING_INDEX_PATH,
  rankingIndexJsonLd,
} from "../utils/structuredData";

export const Route = createFileRoute("/ranking/")({
  component: RankingIndexPage,
  head: () => ({
    meta: [
      ...seo({
        title:
          "카페 메뉴 순위 - 아메리카노·라떼 가격·카페인·칼로리 비교 | 잔점",
        description:
          "스타벅스, 메가커피, 컴포즈커피 등 프랜차이즈 카페의 아메리카노, 카페라떼, 바닐라라떼, 콜드브루를 가격, 카페인, 칼로리, 당류 순으로 비교하세요.",
        keywords:
          "카페 메뉴 비교, 아메리카노 가격 비교, 카페인 순위, 칼로리 순위, 카페 순위",
        path: RANKING_INDEX_PATH,
      }),
    ],
    links: canonicalLink(RANKING_INDEX_PATH),
  }),
});

function RankingIndexPage() {
  return (
    <div className="min-h-screen bg-base-200">
      <JsonLd data={rankingIndexJsonLd(RANKING_TOPICS)} />
      <div className="container mx-auto max-w-2xl px-4 py-8">
        <h1 className="font-bold text-2xl md:text-3xl">카페 메뉴 순위</h1>
        <p className="mt-2 text-base-content/70">
          같은 메뉴를 카페끼리 비교해 보세요. 가격, 카페인, 칼로리, 당류 순으로
          정렬할 수 있어요.
        </p>
        <ul className="mt-6 flex flex-col gap-3">
          {RANKING_TOPICS.map((topic) => (
            <li key={topic.slug}>
              <Link
                className="flex items-center justify-between rounded-box bg-base-100 p-4 shadow-sm transition-shadow hover:shadow-md"
                params={{ menu: topic.slug }}
                to="/ranking/$menu"
              >
                <div>
                  <p className="font-bold text-lg">{topic.name} 순위</p>
                  <p className="text-base-content/60 text-sm">
                    {topic.description}
                  </p>
                </div>
                <span aria-hidden="true" className="text-base-content/40">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
