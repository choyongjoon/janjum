import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { BrandCafeStrip } from "~/components/BrandCafeStrip";
import {
  RecentEventsSection,
  recentEventsQueryOptions,
} from "~/components/events/CafeEventsSection";
import { SearchIcon } from "~/components/icons/SearchIcon";
import { JsonLd } from "~/components/JsonLd";
import {
  NewProductsSection,
  recentProductsQueryOptions,
} from "~/components/NewProductsSection";
import { RankingTopicLinks } from "~/components/ranking/RankingTopicLinks";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../convex/_generated/api";
import { canonicalLink, seo } from "../utils/seo";
import { websiteJsonLd } from "../utils/structuredData";

export const Route = createFileRoute("/")({
  component: Home,
  loader: async (opts) => {
    await Promise.all([
      opts.context.queryClient.ensureQueryData(
        staticConvexQuery(api.cafes.list, {})
      ),
      opts.context.queryClient.ensureQueryData(recentProductsQueryOptions()),
      opts.context.queryClient.ensureQueryData(recentEventsQueryOptions()),
    ]);
  },
  head: () => ({
    meta: [
      ...seo({
        title: "잔점 | 카페 음료 메뉴·가격·칼로리 정보와 후기",
        description:
          "스타벅스, 메가커피, 컴포즈커피, 빽다방 등 프랜차이즈 카페 음료의 가격, 칼로리, 당류, 카페인 정보와 후기를 한곳에서 확인하세요. 신메뉴도 매일 업데이트됩니다.",
        image: "/android-chrome-512x512.png",
        keywords: "카페, 음료, 후기, 커피, 차, 잔점",
        path: "/",
      }),
    ],
    links: canonicalLink("/"),
  }),
});

function Home() {
  const { data: cafes } = useSuspenseQuery(
    staticConvexQuery(api.cafes.list, {})
  );
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedSearchTerm = searchTerm.trim();
    if (!trimmedSearchTerm) {
      return;
    }
    navigate({
      to: "/search",
      search: { searchTerm: trimmedSearchTerm },
    });
  };

  return (
    <div className="min-h-screen bg-base-200">
      <JsonLd data={websiteJsonLd()} />
      {/* Hero Section */}
      <div className="bg-gradient-to-b from-primary to-secondary px-4 py-4 text-primary-content md:py-6">
        <div className="mx-auto flex w-full max-w-md flex-col gap-3 text-center">
          {/* The navbar already shows the 잔점 logo; the h1 stays for
              screen readers and search engines. */}
          <h1 className="sr-only">잔점</h1>
          <p className="text-sm md:text-base">
            카페 음료의 모든 것을 한곳에서!
          </p>
          <form className="join w-full" onSubmit={handleSearchSubmit}>
            <input
              aria-label="음료명 검색"
              className="input join-item flex-1 text-base-content"
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="음료명을 검색해보세요"
              type="search"
              value={searchTerm}
            />
            <button className="btn btn-neutral join-item" type="submit">
              <SearchIcon size="sm" />
              검색
            </button>
          </form>
        </div>
      </div>

      <BrandCafeStrip cafes={cafes} />
      <div className="container mx-auto px-4">
        <RankingTopicLinks title="카페별 메뉴 비교" wide />
      </div>
      <NewProductsSection />
      <RecentEventsSection />
    </div>
  );
}
