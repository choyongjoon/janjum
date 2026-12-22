/**
 * Size and temperature variants of one drink, grouped for lists.
 *
 * Ediya lists "(L) ICED 카페 아메리카노", "(EX) ICED 카페 아메리카노",
 * "(L) HOT …" and "(EX) HOT …" as four products with the same photo, and
 * Starbucks has "카페 라떼" next to "아이스 카페 라떼". Lists show one card per
 * drink; each variant keeps its own product page (and URL), and the product
 * page links its siblings.
 */
import { isDecaf, type Temperature, temperatureOf } from "./menuRanking";
import { coreNameKey } from "./searchRanking";

const WHITESPACE = /\s+/g;

export interface FamilyMember {
  externalCategory?: string;
  externalId: string;
  isActive?: boolean;
  name: string;
  nutritions?: { servingSize?: number; servingSizeUnit?: string };
}

/** Same key = same drink of the same cafe. Decaf copies are their own drink. */
export function familyKey(product: FamilyMember & { cafeId: string }): string {
  const core = coreNameKey(product.name.toLowerCase().replace(WHITESPACE, ""));
  return `${product.cafeId}:${isDecaf(product) ? "decaf:" : ""}${core}`;
}

export const memberTemperature = (product: FamilyMember) =>
  temperatureOf(product);

const servingSize = (product: FamilyMember) =>
  product.nutritions?.servingSize && product.nutritions.servingSize > 0
    ? product.nutritions.servingSize
    : undefined;

/**
 * The card a list shows for the drink: sold now, iced before hot, and the
 * regular (smallest) size.
 */
export function pickRepresentative<T extends FamilyMember>(members: T[]): T {
  const score = (product: T) => [
    product.isActive === false ? 1 : 0,
    memberTemperature(product) === "HOT" ? 1 : 0,
    servingSize(product) ?? Number.POSITIVE_INFINITY,
  ];
  return members.reduce((best, product) => {
    const a = score(product);
    const b = score(best);
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return a[i] < b[i] ? product : best;
      }
    }
    return best;
  });
}

/** "HOT·ICE · 사이즈 2", or undefined for a drink with one variant. */
export function variantSummary(members: FamilyMember[]): string | undefined {
  if (members.length < 2) {
    return;
  }
  const temperatures = new Set(
    members.flatMap((member) => {
      const temperature = memberTemperature(member);
      return temperature ? [temperature] : [];
    })
  );
  const sizes = new Set(members.flatMap((m) => servingSize(m) ?? []));
  const parts: string[] = [];
  if (temperatures.size > 1) {
    parts.push((["HOT", "ICE"] as Temperature[]).join("·"));
  }
  if (sizes.size > 1) {
    parts.push(`사이즈 ${sizes.size}`);
  }
  return parts.length > 0 ? parts.join(" · ") : `${members.length}종`;
}

export interface ProductFamily<T> {
  members: T[];
  representative: T;
  summary?: string;
}

/**
 * One entry per drink, in the order the drink's first variant appears in
 * `products` (so the list's sort order holds).
 */
export function groupFamilies<T extends FamilyMember & { cafeId: string }>(
  products: T[]
): ProductFamily<T>[] {
  const groups = new Map<string, T[]>();
  for (const product of products) {
    const key = familyKey(product);
    const group = groups.get(key);
    if (group) {
      group.push(product);
    } else {
      groups.set(key, [product]);
    }
  }
  return [...groups.values()].map((members) => ({
    members,
    representative: pickRepresentative(members),
    summary: variantSummary(members),
  }));
}
