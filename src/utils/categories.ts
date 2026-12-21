import { CATEGORIES } from "../../shared/categories";

/** The known categories among `availableCategories`, in display order. */
export function getOrderedCategories(availableCategories: string[]): string[] {
  return CATEGORIES.filter((category) =>
    availableCategories.includes(category)
  );
}
