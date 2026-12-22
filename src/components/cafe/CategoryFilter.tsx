interface CategoryFilterProps {
  categories: string[];
  isLoading: boolean;
  onCategoryChange: (category: string) => void;
  selectedCategory: string | undefined;
}

export function CategoryFilter({
  categories,
  selectedCategory,
  isLoading,
  onCategoryChange,
}: CategoryFilterProps) {
  return (
    <div
      // On phones the chips are one row that scrolls sideways and stays at
      // the top while the menu scrolls, instead of wrapping onto two lines.
      className="sticky top-0 z-10 -mx-4 mb-4 bg-base-200 px-4 py-2 md:static md:mx-0 md:mb-8 md:px-0 md:py-0"
    >
      <fieldset className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible">
        <legend className="sr-only">카테고리</legend>
        <button
          aria-pressed={selectedCategory === undefined}
          className={`btn btn-sm shrink-0 ${selectedCategory === undefined ? "btn-primary" : "btn-outline"}`}
          onClick={() => onCategoryChange("전체")}
          type="button"
        >
          전체
        </button>
        {isLoading
          ? Array.from({ length: 4 }, (_, i) => (
              <div
                className="h-8 w-16 shrink-0 animate-pulse rounded bg-base-300"
                key={`category-skeleton-${
                  // biome-ignore lint/suspicious/noArrayIndexKey: skeleton
                  i
                }`}
              />
            ))
          : categories.map((category) => (
              <button
                aria-pressed={selectedCategory === category}
                className={`btn btn-sm shrink-0 ${selectedCategory === category ? "btn-primary" : "btn-outline"}`}
                key={category}
                onClick={() => onCategoryChange(category)}
                type="button"
              >
                {category}
              </button>
            ))}
      </fieldset>
    </div>
  );
}
