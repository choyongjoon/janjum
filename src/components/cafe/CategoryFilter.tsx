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
    <div className="mb-8">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">카테고리</legend>
        <button
          aria-pressed={selectedCategory === undefined}
          className={`btn btn-sm ${selectedCategory === undefined ? "btn-primary" : "btn-outline"}`}
          onClick={() => onCategoryChange("전체")}
          type="button"
        >
          전체
        </button>
        {isLoading
          ? Array.from({ length: 4 }, (_, i) => (
              <div
                className="h-8 w-16 animate-pulse rounded bg-base-300"
                key={`category-skeleton-${
                  // biome-ignore lint/suspicious/noArrayIndexKey: skeleton
                  i
                }`}
              />
            ))
          : categories.map((category) => (
              <button
                aria-pressed={selectedCategory === category}
                className={`btn btn-sm ${selectedCategory === category ? "btn-primary" : "btn-outline"}`}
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
