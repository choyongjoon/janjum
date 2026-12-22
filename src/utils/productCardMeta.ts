import type { Nutritions } from "shared/nutritions";

const wholeNumber = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 0,
});

/**
 * The size and calories a list card shows under the name, such as
 * "355ml · 210kcal", or undefined when the cafe publishes neither.
 */
export function productCardMeta(
  nutritions:
    | Pick<Nutritions, "servingSize" | "servingSizeUnit" | "calories">
    | undefined
): string | undefined {
  if (!nutritions) {
    return;
  }
  const parts: string[] = [];
  const { servingSize, servingSizeUnit, calories } = nutritions;
  if (typeof servingSize === "number" && servingSize > 0) {
    parts.push(`${wholeNumber.format(servingSize)}${servingSizeUnit ?? ""}`);
  }
  if (typeof calories === "number" && calories >= 0) {
    parts.push(`${wholeNumber.format(calories)}kcal`);
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** "5,200원", or undefined when the price is unknown. */
export const formatPrice = (price: number | undefined) =>
  typeof price === "number" && price > 0
    ? `${wholeNumber.format(price)}원`
    : undefined;
