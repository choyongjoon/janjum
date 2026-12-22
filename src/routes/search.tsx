import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { usePostHogEvents } from "~/hooks/usePostHogEvents";
import { useProductReviewStats } from "~/hooks/useProductReviewStats";
import { seo } from "~/utils/seo";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../convex/_generated/api";
import { groupFamilies } from "../../convex/productFamilies";
import { SearchIcon } from "../components/icons/SearchIcon";
import { ProductCard } from "../components/ProductCard";
import { RankingTopicLinks } from "../components/ranking/RankingTopicLinks";
import { NameSearchInput } from "../components/search/NameSearchForm";
import {
  filterSearchResults,
  type ProductKind,
  SearchResultFilters,
} from "../components/search/SearchResultFilters";

interface SearchFilterState {
  cafe?: string;
  kind?: ProductKind;
  term: string | undefined;
}

interface SearchFilters {
  searchTerm?: string;
}

export const Route = createFileRoute("/search")({
  head: () => ({
    meta: seo({ title: "음료 검색 | 잔점", noindex: true }),
  }),
  component: SearchPage,
  validateSearch: (search: Record<string, unknown>): SearchFilters => ({
    searchTerm: (search.searchTerm as string) || "",
  }),
  loader: async (opts) => {
    const searchFilters = opts.location.search as SearchFilters;

    // Only prefetch if there's a search term to avoid unnecessary empty queries
    if (searchFilters.searchTerm?.trim()) {
      await opts.context.queryClient.ensureQueryData(
        staticConvexQuery(api.products.search, {
          searchTerm: searchFilters.searchTerm,
          limit: 100,
        })
      );
    }
  },
});

function SearchPage() {
  const navigate = useNavigate();
  const { searchTerm } = Route.useSearch();
  const { trackSearch } = usePostHogEvents();

  // Local state for form inputs
  const [formState, setFormState] = useState({
    searchTerm: searchTerm || "",
  });

  // Get search results
  const searchParams = useMemo(
    () => ({
      searchTerm: searchTerm || undefined,
      limit: 100,
    }),
    [searchTerm]
  );

  const { data: searchResults } = useSuspenseQuery(
    staticConvexQuery(api.products.search, searchParams)
  );

  // Filters are views of the same results, kept per search term.
  const [filters, setFilters] = useState<SearchFilterState>({
    term: searchTerm,
  });
  const activeFilters: SearchFilterState =
    filters.term === searchTerm ? filters : { term: searchTerm };
  const { shown, ...filterState } = filterSearchResults(
    searchResults ?? [],
    activeFilters.kind,
    activeFilters.cafe
  );

  const reviewStats = useProductReviewStats(
    searchResults?.map((product) => product._id) ?? []
  );

  // Handle form submission
  const handleSearch = (e?: React.FormEvent) => {
    e?.preventDefault();

    const trimmedSearchTerm = formState.searchTerm.trim();

    if (trimmedSearchTerm) {
      // Track search event
      trackSearch(trimmedSearchTerm, searchResults?.length);
    }

    navigate({
      to: "/search",
      search: {
        searchTerm: trimmedSearchTerm || "",
      },
    });
  };

  return (
    <div className="min-h-screen bg-base-200">
      {/* Search Header */}
      <div className="bg-base-100 shadow-sm">
        <div className="container mx-auto px-4 py-4 md:py-6">
          <h1 className="mb-3 font-bold text-2xl md:mb-6 md:text-3xl">검색</h1>

          {/* Search Form */}
          <form className="flex items-start gap-2" onSubmit={handleSearch}>
            <NameSearchInput
              onChange={(e) =>
                setFormState((prev) => ({
                  ...prev,
                  searchTerm: e.target.value,
                }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSearch();
                }
              }}
              value={formState.searchTerm}
            />

            {/* Action Buttons */}
            <button className="btn btn-primary shrink-0" type="submit">
              <SearchIcon size="sm" />
              검색
            </button>
          </form>
        </div>
      </div>

      {/* Search Results */}
      <div className="container mx-auto px-4 py-4 md:py-8">
        {searchTerm?.trim() ? (
          <>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold text-xl">
                검색 결과 ({searchResults?.length || 0}개)
              </h2>
            </div>
            <SearchResultFilters
              {...filterState}
              onCafeChange={(cafe) =>
                setFilters({ ...activeFilters, term: searchTerm, cafe })
              }
              onKindChange={(kind) =>
                setFilters({ term: searchTerm, kind, cafe: undefined })
              }
            />

            {shown.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                {groupFamilies(shown).map(({ representative, summary }) => (
                  <ProductCard
                    key={representative._id}
                    product={representative}
                    reviewStats={reviewStats?.[representative._id]}
                    variantSummary={summary}
                  />
                ))}
              </div>
            ) : (
              <div className="py-16 text-center">
                <h3 className="mb-2 font-semibold text-lg">
                  검색 결과가 없습니다
                </h3>
                <p className="mb-4 text-base-content/60">
                  다른 검색어를 시도해보세요.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="py-10 text-center text-base-content/60">
              <SearchIcon className="mx-auto mb-4 h-10 w-10" />
              <p>음료명으로 검색해보세요</p>
            </div>
            {/* A starting point instead of an empty page. */}
            <RankingTopicLinks title="카페별 메뉴 비교" />
          </>
        )}
      </div>
    </div>
  );
}
