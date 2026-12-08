import { describe, expect, it } from "vitest";
import { getNutritionLevels, isFoodProduct } from "./nutritionLevel";

const paddingBear = {
  calories: 1720,
  caloriesUnit: "kcal",
  saturatedFat: 51,
  servingSize: 669,
  servingSizeUnit: "g",
  sugar: 95,
};

describe("isFoodProduct", () => {
  it("treats cake and bakery sections as food", () => {
    expect(
      isFoodProduct({ category: "그 외", externalCategory: "홀케이크" })
    ).toBe(true);
    expect(
      isFoodProduct({ category: "그 외", externalCategory: "FOOD", name: "x" })
    ).toBe(true);
  });

  it("keeps drink categories as drinks even with dessert words", () => {
    expect(
      isFoodProduct({
        category: "커피",
        name: "케이크 라떼",
        externalCategory: "커피",
      })
    ).toBe(false);
    expect(isFoodProduct(undefined)).toBe(false);
  });
});

describe("getNutritionLevels", () => {
  it("judges a whole cake per 100g instead of as one serving", () => {
    const { basis, levels } = getNutritionLevels(paddingBear, {
      category: "그 외",
      externalCategory: "홀케이크",
      name: "패딩 베어",
    });
    expect(basis).toBe("per100g");
    // 257kcal and 14.2g sugar per 100g
    expect(levels.calories?.text).toBe("보통");
    expect(levels.sugar?.text).toBe("보통");
  });

  it("still flags very dense cakes", () => {
    const { levels } = getNutritionLevels(
      {
        calories: 2611.2,
        servingSize: 640,
        servingSizeUnit: "g",
        sugar: 182.7,
      },
      { category: "그 외", externalCategory: "크리스마스 케이크" }
    );
    expect(levels.calories?.text).toBe("많음");
    expect(levels.sugar?.text).toBe("많음");
  });

  it("uses per-item food bands when the weight is unknown", () => {
    const { basis, levels } = getNutritionLevels(
      { calories: 373 },
      {
        category: "그 외",
        externalCategory: "푸드",
        name: "매머드 고메버터 플레인 스콘",
      }
    );
    expect(basis).toBe("serving");
    expect(levels.calories?.text).toBe("보통");
  });

  it("keeps drink bands for drinks, even when weighed in grams", () => {
    const { basis, levels } = getNutritionLevels(
      { calories: 334, servingSize: 310, servingSizeUnit: "g", caffeine: 150 },
      { category: "커피", externalCategory: "커피", name: "카페모카" }
    );
    expect(basis).toBe("serving");
    expect(levels.calories?.text).toBe("많음");
    expect(levels.caffeine).toEqual({ text: "보통", color: "neutral" });
  });

  it("returns no levels without nutrition data", () => {
    expect(getNutritionLevels(null).levels).toEqual({});
  });
});
