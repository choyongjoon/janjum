import { isFoodProduct } from "~/utils/nutritionLevel";

export type ProductKind = "all" | "drink" | "food";

const KIND_LABELS: Record<ProductKind, string> = {
  all: "전체",
  drink: "음료",
  food: "푸드",
};

interface FilterableProduct {
  _id: string;
  cafeName: string;
  category?: string;
  externalCategory?: string;
  name: string;
}

export const productKind = (product: FilterableProduct): ProductKind =>
  isFoodProduct(product) ? "food" : "drink";

/**
 * Results for one kind and cafe. "음료" is the default when there are drinks,
 * since the search box asks for a drink name; a search that only finds food
 * (케이크) shows everything.
 */
export function filterSearchResults<T extends FilterableProduct>(
  results: T[],
  kind: ProductKind | undefined,
  cafeName: string | undefined
) {
  const drinks = results.filter((p) => productKind(p) === "drink").length;
  const counts: Record<ProductKind, number> = {
    all: results.length,
    drink: drinks,
    food: results.length - drinks,
  };
  const activeKind: ProductKind =
    kind ?? (counts.drink > 0 && counts.food > 0 ? "drink" : "all");
  const ofKind =
    activeKind === "all"
      ? results
      : results.filter((p) => productKind(p) === activeKind);
  const cafes = [...new Set(ofKind.map((p) => p.cafeName))].filter(Boolean);
  const activeCafe =
    cafeName && cafes.includes(cafeName) ? cafeName : undefined;
  return {
    activeKind,
    activeCafe,
    cafes,
    counts,
    shown: activeCafe
      ? ofKind.filter((p) => p.cafeName === activeCafe)
      : ofKind,
  };
}

export function SearchResultFilters({
  activeKind,
  activeCafe,
  cafes,
  counts,
  onKindChange,
  onCafeChange,
}: {
  activeKind: ProductKind;
  activeCafe: string | undefined;
  cafes: string[];
  counts: Record<ProductKind, number>;
  onKindChange: (kind: ProductKind) => void;
  onCafeChange: (cafe: string | undefined) => void;
}) {
  const kinds = (["all", "drink", "food"] as const).filter(
    (kind) => kind === "all" || counts[kind] > 0
  );
  return (
    <div className="mb-4 flex flex-col gap-2">
      {counts.drink > 0 && counts.food > 0 && (
        <fieldset className="flex gap-2">
          <legend className="sr-only">종류</legend>
          {kinds.map((kind) => (
            <button
              aria-pressed={activeKind === kind}
              className={`btn btn-sm ${activeKind === kind ? "btn-primary" : "btn-outline"}`}
              key={kind}
              onClick={() => onKindChange(kind)}
              type="button"
            >
              {KIND_LABELS[kind]} {counts[kind]}
            </button>
          ))}
        </fieldset>
      )}
      {cafes.length > 1 && (
        <fieldset className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
          <legend className="sr-only">카페</legend>
          <button
            aria-pressed={activeCafe === undefined}
            className={`btn btn-xs shrink-0 ${activeCafe === undefined ? "btn-neutral" : "btn-ghost"}`}
            onClick={() => onCafeChange(undefined)}
            type="button"
          >
            모든 카페
          </button>
          {cafes.map((cafe) => (
            <button
              aria-pressed={activeCafe === cafe}
              className={`btn btn-xs shrink-0 ${activeCafe === cafe ? "btn-neutral" : "btn-ghost"}`}
              key={cafe}
              onClick={() => onCafeChange(cafe)}
              type="button"
            >
              {cafe}
            </button>
          ))}
        </fieldset>
      )}
    </div>
  );
}
