import { logger } from "../../shared/logger";
import type {
  dailyStandardNutritions,
  Nutritions,
} from "../../shared/nutritions";

export type NutrientKey = keyof typeof dailyStandardNutritions | "caffeine";

// Label prefix, field and unit. Units are fixed per nutrient rather than read
// from the label, because sites mislabel them (cholesterol "g" next to
// milligram values). Match in order: 트랜스지방 and 포화지방 before 지방.
export const NUTRIENT_LABELS: readonly [string, NutrientKey, string][] = [
  ["열량", "calories", "kcal"],
  ["탄수화물", "carbohydrates", "g"],
  ["당류", "sugar", "g"],
  ["단백질", "protein", "g"],
  ["트랜스지방", "transFat", "g"],
  ["포화지방", "saturatedFat", "g"],
  ["지방", "fat", "g"],
  ["나트륨", "natrium", "mg"],
  ["콜레스테롤", "cholesterol", "mg"],
  ["카페인", "caffeine", "mg"],
];

// ================================================
// SHARED NUTRITION PATTERNS
// ================================================

export const NUTRITION_PATTERNS = {
  servingSize: /(\d+)\s*(ml|mL|ML|g|gram)/i,
  calories: /(\d+(?:\.\d+)?)\s*(kcal|칼로리|열량)/i,
  protein: /단백질.*?(\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?\s*(g|gram)?/i,
  fat: /지방.*?(\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?\s*(g|gram)?/i,
  carbohydrates: /탄수화물.*?(\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?\s*(g|gram)?/i,
  sugar: /당류.*?(\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?\s*(g|gram|%)?/i,
  sodium: /나트륨.*?(\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?\s*(mg|milligram)?/i,
  caffeine: /카페인.*?(\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?\s*(mg|milligram)?/i,
} as const;

// ================================================
// SHARED PARSING FUNCTIONS
// ================================================

export function parseNutritionValue(
  match: RegExpMatchArray | null
): number | null {
  if (!match?.[1]) {
    return null;
  }
  const value = Number.parseFloat(match[1]);
  return Number.isNaN(value) ? null : value;
}

export function parseNutritionValueFromText(
  text: string | null
): number | null {
  if (!text || text.trim() === "" || text.trim() === "-") {
    return null;
  }
  const parsed = Number.parseFloat(text.trim());
  return Number.isNaN(parsed) ? null : parsed;
}

// ================================================
// NUTRITION DATA EXTRACTION
// ================================================

export interface NutritionMatches {
  caffeine: RegExpMatchArray | null;
  calories: RegExpMatchArray | null;
  carbohydrates: RegExpMatchArray | null;
  fat: RegExpMatchArray | null;
  protein: RegExpMatchArray | null;
  servingSize: RegExpMatchArray | null;
  sodium: RegExpMatchArray | null;
  sugar: RegExpMatchArray | null;
}

export interface NutritionValues {
  caffeine: number | null;
  calories: number | null;
  carbohydrates: number | null;
  fat: number | null;
  protein: number | null;
  servingSize: number | null;
  sodium: number | null;
  sugar: number | null;
}

export function parseNutritionMatches(nutritionText: string): NutritionMatches {
  return {
    servingSize: nutritionText.match(NUTRITION_PATTERNS.servingSize),
    calories: nutritionText.match(NUTRITION_PATTERNS.calories),
    protein: nutritionText.match(NUTRITION_PATTERNS.protein),
    fat: nutritionText.match(NUTRITION_PATTERNS.fat),
    carbohydrates: nutritionText.match(NUTRITION_PATTERNS.carbohydrates),
    sugar: nutritionText.match(NUTRITION_PATTERNS.sugar),
    sodium: nutritionText.match(NUTRITION_PATTERNS.sodium),
    caffeine: nutritionText.match(NUTRITION_PATTERNS.caffeine),
  };
}

export function parseNutritionValues(
  matches: NutritionMatches
): NutritionValues {
  return {
    servingSize: parseNutritionValue(matches.servingSize),
    calories: parseNutritionValue(matches.calories),
    protein: parseNutritionValue(matches.protein),
    fat: parseNutritionValue(matches.fat),
    carbohydrates: parseNutritionValue(matches.carbohydrates),
    sugar: parseNutritionValue(matches.sugar),
    sodium: parseNutritionValue(matches.sodium),
    caffeine: parseNutritionValue(matches.caffeine),
  };
}

// ================================================
// SERVING SIZE UTILITIES
// ================================================

export function getServingSizeUnit(
  matches: NutritionMatches,
  hasValue: boolean
): string | null {
  if (!hasValue) {
    return null;
  }
  const unitText = matches.servingSize?.[2]?.toLowerCase();
  return unitText?.includes("ml") ? "ml" : "g";
}

// ================================================
// NUTRITION VALIDATION
// ================================================

export function hasAnyNutritionData(values: NutritionValues): boolean {
  return (
    values.servingSize !== null ||
    values.calories !== null ||
    values.protein !== null ||
    values.fat !== null
  );
}

export function hasNutritionKeywords(text: string): boolean {
  return (
    text.includes("칼로리") ||
    text.includes("kcal") ||
    text.includes("단백질") ||
    text.includes("지방") ||
    text.includes("탄수화물") ||
    text.includes("당류") ||
    text.includes("나트륨") ||
    text.includes("카페인") ||
    text.includes("영양") ||
    text.includes("성분")
  );
}

// ================================================
// NUTRITION OBJECT CREATION
// ================================================

export function createNutritionObject(
  values: NutritionValues,
  matches: NutritionMatches
): Nutritions {
  return {
    servingSize: values.servingSize ?? undefined,
    servingSizeUnit:
      getServingSizeUnit(matches, values.servingSize !== null) ?? undefined,
    calories: values.calories ?? undefined,
    caloriesUnit: values.calories === null ? undefined : "kcal",
    carbohydrates: values.carbohydrates ?? undefined,
    carbohydratesUnit: values.carbohydrates === null ? undefined : "g",
    sugar: values.sugar ?? undefined,
    sugarUnit: values.sugar === null ? undefined : "g",
    protein: values.protein ?? undefined,
    proteinUnit: values.protein === null ? undefined : "g",
    fat: values.fat ?? undefined,
    fatUnit: values.fat === null ? undefined : "g",
    transFat: undefined,
    transFatUnit: undefined,
    saturatedFat: undefined,
    saturatedFatUnit: undefined,
    natrium: values.sodium ?? undefined,
    natriumUnit: values.sodium === null ? undefined : "mg",
    cholesterol: undefined,
    cholesterolUnit: undefined,
    caffeine: values.caffeine ?? undefined,
    caffeineUnit: values.caffeine === null ? undefined : "mg",
  };
}

// ================================================
// MAIN EXTRACTION FUNCTION
// ================================================

export function extractNutritionFromText(
  nutritionText: string
): Nutritions | null {
  try {
    const matches = parseNutritionMatches(nutritionText);
    const values = parseNutritionValues(matches);

    if (hasAnyNutritionData(values)) {
      return createNutritionObject(values, matches);
    }
  } catch (error) {
    logger.debug(
      "Failed to extract nutrition data from text:",
      error as Record<string, unknown>
    );
  }
  return null;
}
