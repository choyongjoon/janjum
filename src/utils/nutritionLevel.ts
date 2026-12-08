import type { Nutritions } from "~/../../shared/nutritions";

type NutritionLevelText = "거의 없음" | "적음" | "보통" | "많음";

interface NutritionLevel {
  color: string;
  text: NutritionLevelText;
}

interface NutritionLevelMap {
  caffeine?: NutritionLevel;
  calories?: NutritionLevel;
  carbohydrates?: NutritionLevel;
  saturatedFat?: NutritionLevel;
  sugar?: NutritionLevel;
}

type LeveledNutrient = keyof NutritionLevelMap;
type Ranges = readonly [number, number, number];

/**
 * What the levels were measured against:
 * - "serving": the listed values as they are (one drink or one item)
 * - "per100g": food weighed in grams, scaled to 100g so a 669g whole cake is
 *   compared on density, not on its size
 */
export type NutritionBasis = "serving" | "per100g";

export interface ProductKindInput {
  category?: string | null;
  externalCategory?: string | null;
  name?: string | null;
}

// Per drink. Tuned for café drinks (a 355ml latte is ~200kcal).
const drinkRanges: Record<LeveledNutrient, Ranges> = {
  calories: [50, 150, 300],
  carbohydrates: [10, 25, 50],
  sugar: [5, 20, 40],
  saturatedFat: [1, 3, 6],
  caffeine: [30, 80, 150],
};

// Per 100g of food. Sugar and saturated fat follow the UK FSA front-of-pack
// "traffic light" bands (low ≤5g / high >22.5g sugar, low ≤1.5g / high >5g
// saturated fat); calories and carbohydrates use bands that separate typical
// café food (salad ~100, sandwich ~230, bread ~300, cookie ~450kcal/100g).
const foodPer100gRanges: Record<LeveledNutrient, Ranges> = {
  calories: [100, 250, 350],
  carbohydrates: [5, 20, 45],
  sugar: [0.5, 5, 22.5],
  saturatedFat: [0.1, 1.5, 5],
  caffeine: drinkRanges.caffeine,
};

// Per item, for food whose weight is not published.
const foodPerServingRanges: Record<LeveledNutrient, Ranges> = {
  calories: [100, 300, 500],
  carbohydrates: [15, 40, 70],
  sugar: [5, 15, 30],
  saturatedFat: [1.5, 5, 10],
  caffeine: drinkRanges.caffeine,
};

const DRINK_CATEGORIES = new Set([
  "커피",
  "차",
  "블렌디드",
  "스무디",
  "주스",
  "에이드",
]);

// Matches food menu sections (externalCategory) and food item names. Drink
// categories are checked first, so "케이크 라떼" in 커피 stays a drink.
const FOOD_PATTERN =
  /케이크|베이커리|브레드|빵|bread|푸드|food|deli|dessert|디저트|샌드위치|도넛|마카롱|스낵|샐러드|프레즐|피자|핫도그|멜트|팀빗|쿠키|스콘|와플|떡볶이|어묵|크로플|베이글|머핀|토스트|타르트|마들렌|휘낭시에|브라우니|카스텔라|라이스도그/i;

// Caffeine is about how much you take in, so it is never scaled per 100g.
const SCALED_NUTRIENTS: LeveledNutrient[] = [
  "calories",
  "carbohydrates",
  "sugar",
  "saturatedFat",
];

const restrictiveColors: Record<NutritionLevelText, string> = {
  "거의 없음": "success",
  적음: "success",
  보통: "warning",
  많음: "error",
};

export function isFoodProduct(product: ProductKindInput | undefined): boolean {
  if (!product) {
    return false;
  }
  if (product.category && DRINK_CATEGORIES.has(product.category)) {
    return false;
  }
  return FOOD_PATTERN.test(
    `${product.externalCategory ?? ""} ${product.name ?? ""}`
  );
}

function getNutritionLevel(
  nutrient: LeveledNutrient,
  value: number | null | undefined,
  ranges: Ranges
): NutritionLevel | undefined {
  if (value === null || value === undefined) {
    return;
  }

  const color = (text: NutritionLevelText) =>
    nutrient === "caffeine" ? "neutral" : restrictiveColors[text];

  if (value <= ranges[0]) {
    return { text: "거의 없음", color: color("거의 없음") };
  }
  if (value <= ranges[1]) {
    return { text: "적음", color: color("적음") };
  }
  if (value <= ranges[2]) {
    return { text: "보통", color: color("보통") };
  }
  return { text: "많음", color: color("많음") };
}

function gramWeight(nutritions: Nutritions): number | undefined {
  const { servingSize, servingSizeUnit } = nutritions;
  if (!servingSize || servingSize <= 0) {
    return;
  }
  return servingSizeUnit?.trim().toLowerCase() === "g"
    ? servingSize
    : undefined;
}

/**
 * Levels for the nutrition bars. Drinks are judged per serving; food is judged
 * per 100g when its weight is known (so whole cakes are not always "많음"), or
 * per item with food bands otherwise.
 */
export function getNutritionLevels(
  nutritions: Nutritions | null | undefined,
  product?: ProductKindInput
): { basis: NutritionBasis; levels: NutritionLevelMap } {
  if (!nutritions) {
    return { basis: "serving", levels: {} };
  }

  const food = isFoodProduct(product);
  const grams = food ? gramWeight(nutritions) : undefined;
  const basis: NutritionBasis = grams ? "per100g" : "serving";
  let ranges = drinkRanges;
  if (food) {
    ranges = grams ? foodPer100gRanges : foodPerServingRanges;
  }

  const levels: NutritionLevelMap = {};
  for (const nutrient of Object.keys(drinkRanges) as LeveledNutrient[]) {
    const raw = nutritions[nutrient];
    const value =
      grams && raw != null && SCALED_NUTRIENTS.includes(nutrient)
        ? (raw / grams) * 100
        : raw;
    levels[nutrient] = getNutritionLevel(nutrient, value, ranges[nutrient]);
  }
  return { basis, levels };
}
