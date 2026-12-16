import type { Doc } from "../../convex/_generated/dataModel";
import { getOrderedCategories } from "./categories";

/** Search engines cut snippets around this length; keep the facts first. */
export const MAX_DESCRIPTION_LENGTH = 155;

const WHITESPACE_PATTERN = /\s+/g;

const truncate = (text: string, maxLength = MAX_DESCRIPTION_LENGTH) => {
  const normalized = text.replace(WHITESPACE_PATTERN, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
};

const MAX_LISTED_CATEGORIES = 4;

type ProductForCafeSeo = Pick<
  Doc<"products">,
  "category" | "price" | "nutritions"
>;

const hasPrice = (product: Pick<Doc<"products">, "price">) =>
  typeof product.price === "number" && product.price > 0;

const hasNutritionFacts = (product: Pick<Doc<"products">, "nutritions">) =>
  [
    product.nutritions?.calories,
    product.nutritions?.caffeine,
    product.nutritions?.sugar,
  ].some((value) => typeof value === "number");

/**
 * Which facts a cafe's menu actually has. Titles and descriptions only promise
 * what the pages show: most cafes publish no prices, and some (차백도, 우지커피)
 * publish no nutrition at all.
 */
export const cafeCoverage = (products: ProductForCafeSeo[]) => ({
  // Prices come from scattered sources (스타벅스 13 of 193 menus, Dec 2026):
  // promise them only when most of the menu has one.
  hasPrice:
    products.length > 0 &&
    products.filter(hasPrice).length * 2 >= products.length,
  hasNutrition: products.some(hasNutritionFacts),
});

export const cafeTitle = (
  cafeName: string,
  products: ProductForCafeSeo[] = []
) => {
  const { hasPrice: priced, hasNutrition } = cafeCoverage(products);
  if (priced && hasNutrition) {
    return `${cafeName} 메뉴·가격·칼로리 | 잔점`;
  }
  if (hasNutrition) {
    return `${cafeName} 메뉴 칼로리·카페인·당류 | 잔점`;
  }
  const countText = products.length > 0 ? ` ${products.length}종` : "";
  if (priced) {
    return `${cafeName} 메뉴${countText}·가격 | 잔점`;
  }
  // People still search "<cafe> 칼로리"; say up front that there is none.
  return `${cafeName} 메뉴${countText} (칼로리 미공개) | 잔점`;
};

const HANGUL_START = 0xac_00;
const HANGUL_END = 0xd7_a3;
const JONGSEONG_COUNT = 28;

/** 은/는 for the word's last syllable (는 after vowels and non-Hangul). */
const topicParticle = (word: string) => {
  const code = word.trim().codePointAt(word.trim().length - 1) ?? 0;
  const hasFinalConsonant =
    code >= HANGUL_START &&
    code <= HANGUL_END &&
    (code - HANGUL_START) % JONGSEONG_COUNT !== 0;
  return hasFinalConsonant ? "은" : "는";
};

/** "차백도는 공식 홈페이지에 …": for cafes whose menu has no nutrition. */
export const cafeNoNutritionText = (cafeName: string) =>
  `${cafeName}${topicParticle(cafeName)} 공식 홈페이지에 메뉴별 칼로리·카페인·당류 등 영양성분을 공개하지 않습니다.`;

export const cafeDescription = (
  cafeName: string,
  products: ProductForCafeSeo[]
) => {
  const categories = getOrderedCategories(
    products.flatMap((product) => (product.category ? [product.category] : []))
  )
    .filter((category) => category !== "그 외")
    .slice(0, MAX_LISTED_CATEGORIES);

  const countText = products.length > 0 ? ` ${products.length}종` : "";
  const categoryText =
    categories.length > 0 ? `(${categories.join(", ")} 등)` : "";
  const menu = `${cafeName} 전체 메뉴${countText}${categoryText}`;
  const { hasPrice: priced, hasNutrition } = cafeCoverage(products);

  if (!hasNutrition) {
    const facts = priced ? "의 가격과" : " 목록과";
    return truncate(
      `${menu}${facts} 사용자 후기를 확인하세요. ${cafeNoNutritionText(cafeName)}`
    );
  }

  const facts = priced
    ? "의 가격, 칼로리, 당류, 카페인 등 영양 정보"
    : "의 칼로리, 당류, 카페인 등 영양 정보";
  return truncate(`${menu}${facts}와 사용자 후기를 한곳에서 확인하세요.`);
};

type ProductForDescription = Pick<
  Doc<"products">,
  "name" | "description" | "price" | "nutritions" | "isActive"
> &
  Partial<Pick<Doc<"products">, "externalCategory">>;

/**
 * The name plus the variant label when the cafe sells same-name variants,
 * e.g. "아메리카노 (ICE)", so their titles and descriptions differ.
 */
export const productDisplayName = (product: {
  name: string;
  variantLabel?: string;
}) =>
  product.variantLabel
    ? `${product.name} (${product.variantLabel})`
    : product.name;

/**
 * Whole cakes are named like characters ("패딩 베어"), so searchers can't tell
 * what the result is: " 홀케이크" from the cafe's own category.
 */
const cakeKindSuffix = (productName: string, externalCategory?: string) => {
  const category = externalCategory?.trim();
  return category?.endsWith("케이크") && !productName.includes("케이크")
    ? ` ${category}`
    : "";
};

type ProductForTitle = Pick<
  Doc<"products">,
  "price" | "nutritions" | "externalCategory"
>;

/**
 * "투썸플레이스 패딩 베어 홀케이크 가격·칼로리 | 잔점": cafe first, like the
 * searches that land here ("투썸 패딩베어", "팀홀튼 딥라떼 칼로리"), then the
 * facts the page really has, so the result says what a click will show.
 */
export const productTitle = (
  productName: string,
  cafeName?: string,
  product?: ProductForTitle
) => {
  const kind = cakeKindSuffix(productName, product?.externalCategory);
  const labels = [
    product && hasPrice(product) ? "가격" : undefined,
    typeof product?.nutritions?.calories === "number" ? "칼로리" : undefined,
    typeof product?.nutritions?.caffeine === "number" ? "카페인" : undefined,
  ].filter(Boolean);
  const labelText = labels.length > 0 ? ` ${labels.join("·")}` : "";
  const subject = cafeName ? `${cafeName} ${productName}` : productName;
  return `${subject}${kind}${labelText} | 잔점`;
};

const formatNumber = (value: number) => value.toLocaleString("ko-KR");

/**
 * "스타벅스 카페 아메리카노: 4,700원 · 10kcal · 카페인 150mg. <official text>"
 * Facts people search for come first; the official description fills the rest.
 */
export const productDescription = (
  product: ProductForDescription,
  cafeName?: string
) => {
  const nutritions = product.nutritions;
  const kind = cakeKindSuffix(product.name, product.externalCategory);
  // A whole cake's calories are for the whole cake; give its weight.
  const cakeWeight =
    kind && typeof nutritions?.servingSize === "number"
      ? `(${formatNumber(nutritions.servingSize)}${nutritions.servingSizeUnit || "g"})`
      : "";
  const facts = [
    product.price ? `${formatNumber(product.price)}원` : undefined,
    typeof nutritions?.calories === "number"
      ? `${formatNumber(nutritions.calories)}${nutritions.caloriesUnit || "kcal"}${cakeWeight}`
      : undefined,
    typeof nutritions?.caffeine === "number"
      ? `카페인 ${formatNumber(nutritions.caffeine)}${nutritions.caffeineUnit || "mg"}`
      : undefined,
    typeof nutritions?.sugar === "number"
      ? `당류 ${formatNumber(nutritions.sugar)}${nutritions.sugarUnit || "g"}`
      : undefined,
  ].filter(Boolean);

  const subject = `${cafeName ? `${cafeName} ` : ""}${product.name}${kind}${
    product.isActive === false ? "(단종)" : ""
  }`;
  const factText = facts.length > 0 ? `: ${facts.join(" · ")}.` : ".";
  // Same wording as the product page, so "<메뉴> 칼로리" searchers learn
  // from the result itself that there is no official number.
  const nutritionNote = hasNutritionFacts(product)
    ? ""
    : " 공식 사이트에 영양 정보가 공개되지 않은 메뉴예요.";
  const tail = product.description
    ? ` ${product.description}`
    : " 후기를 확인하세요.";

  return truncate(`${subject}${factText}${nutritionNote}${tail}`);
};
