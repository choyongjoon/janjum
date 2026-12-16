import { describe, expect, it } from "vitest";
import {
  cafeDescription,
  cafeNoNutritionText,
  cafeTitle,
  MAX_DESCRIPTION_LENGTH,
  productDescription,
  productDisplayName,
  productTitle,
} from "./seoDescriptions";

describe("productDescription", () => {
  it("leads with price and nutrition facts", () => {
    expect(
      productDescription(
        {
          name: "카페 아메리카노",
          price: 4700,
          nutritions: { calories: 10, caffeine: 150 },
          description: "진한 에스프레소에 물을 더한 커피",
          isActive: true,
        },
        "스타벅스"
      )
    ).toBe(
      "스타벅스 카페 아메리카노: 4,700원 · 10kcal · 카페인 150mg. 진한 에스프레소에 물을 더한 커피"
    );
  });

  it("marks discontinued products and falls back without facts", () => {
    expect(
      productDescription({ name: "딸기 라떼", isActive: false }, "메가커피")
    ).toBe(
      "메가커피 딸기 라떼(단종). 공식 사이트에 영양 정보가 공개되지 않은 메뉴예요. 후기를 확인하세요."
    );
  });

  it("names whole cakes and gives the weight their calories are for", () => {
    expect(
      productDescription(
        {
          name: "패딩 베어",
          externalCategory: "홀케이크",
          price: 39_000,
          nutritions: {
            calories: 1720,
            sugar: 95,
            servingSize: 669,
            servingSizeUnit: "g",
          },
          isActive: true,
        },
        "투썸플레이스"
      )
    ).toBe(
      "투썸플레이스 패딩 베어 홀케이크: 39,000원 · 1,720kcal(669g) · 당류 95g. 후기를 확인하세요."
    );
  });

  it("truncates long official descriptions", () => {
    const result = productDescription({
      name: "라떼",
      description: "가".repeat(300),
    });
    expect(result.length).toBe(MAX_DESCRIPTION_LENGTH);
    expect(result.endsWith("…")).toBe(true);
  });
});

describe("cafeDescription", () => {
  it("includes menu size and main categories in display order", () => {
    expect(
      cafeDescription("스타벅스", [
        { category: "에이드", nutritions: { calories: 120 } },
        { category: "커피" },
        { category: "커피" },
        { category: "그 외" },
        { category: undefined },
      ])
    ).toBe(
      "스타벅스 전체 메뉴 5종(커피, 에이드 등)의 칼로리, 당류, 카페인 등 영양 정보와 사용자 후기를 한곳에서 확인하세요."
    );
  });

  it("mentions prices only when the menu has them", () => {
    expect(
      cafeDescription("스타벅스", [
        { category: "커피", price: 4700, nutritions: { calories: 10 } },
      ])
    ).toBe(
      "스타벅스 전체 메뉴 1종(커피 등)의 가격, 칼로리, 당류, 카페인 등 영양 정보와 사용자 후기를 한곳에서 확인하세요."
    );
  });

  it("says when the cafe publishes no nutrition", () => {
    expect(
      cafeDescription("차백도", [{ category: "차" }, { category: "스무디" }])
    ).toBe(
      "차백도 전체 메뉴 2종(차, 스무디 등) 목록과 사용자 후기를 확인하세요. 차백도는 공식 홈페이지에 메뉴별 칼로리·카페인·당류 등 영양성분을 공개하지 않습니다."
    );
  });
});

describe("cafeNoNutritionText", () => {
  it("picks 은/는 by the last syllable", () => {
    expect(cafeNoNutritionText("차백도").startsWith("차백도는 ")).toBe(true);
    expect(cafeNoNutritionText("팀홀튼").startsWith("팀홀튼은 ")).toBe(true);
  });
});

describe("cafeTitle", () => {
  it("promises only the facts the menu has", () => {
    const priced = { price: 4700, nutritions: { calories: 10 } };
    expect(cafeTitle("스타벅스", [priced])).toBe(
      "스타벅스 메뉴·가격·칼로리 | 잔점"
    );
    expect(cafeTitle("이디야", [{ nutritions: { caffeine: 100 } }])).toBe(
      "이디야 메뉴 칼로리·카페인·당류 | 잔점"
    );
    // 1 of 3 priced is not "가격" yet.
    expect(cafeTitle("할리스", [priced, {}, {}])).toBe(
      "할리스 메뉴 칼로리·카페인·당류 | 잔점"
    );
    expect(cafeTitle("차백도", [{}, {}])).toBe(
      "차백도 메뉴 2종 (칼로리 미공개) | 잔점"
    );
  });
});

describe("productTitle", () => {
  it("leads with the cafe and lists the facts the page has", () => {
    expect(
      productTitle("아메리카노", "스타벅스", {
        price: 4700,
        nutritions: { calories: 10, caffeine: 150 },
      })
    ).toBe("스타벅스 아메리카노 가격·칼로리·카페인 | 잔점");
    expect(productTitle("망고 포멜로 사고", "차백도", {})).toBe(
      "차백도 망고 포멜로 사고 | 잔점"
    );
  });

  it("says a character-named whole cake is a cake", () => {
    expect(
      productTitle("패딩 베어", "투썸플레이스", {
        externalCategory: "홀케이크",
        price: 39_000,
        nutritions: { calories: 1720 },
      })
    ).toBe("투썸플레이스 패딩 베어 홀케이크 가격·칼로리 | 잔점");
    expect(
      productTitle("딸기 케이크", "투썸플레이스", {
        externalCategory: "홀케이크",
      })
    ).toBe("투썸플레이스 딸기 케이크 | 잔점");
  });
});

describe("productDisplayName", () => {
  it("adds the variant label when there is one", () => {
    expect(
      productDisplayName({ name: "아메리카노", variantLabel: "ICE" })
    ).toBe("아메리카노 (ICE)");
    expect(productDisplayName({ name: "아메리카노" })).toBe("아메리카노");
  });
});
