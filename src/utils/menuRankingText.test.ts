import { describe, expect, it } from "vitest";
import {
  formatMetric,
  type MenuRanking,
  metricSummary,
  type RankingEntry,
  rankingDescription,
} from "./menuRankingText";

const entry = (
  cafeName: string,
  values: Partial<RankingEntry> = {}
): RankingEntry => ({
  cafeName,
  cafeSlug: cafeName,
  productName: "아메리카노",
  shortId: cafeName,
  imageUrl: undefined,
  externalImageUrl: undefined,
  temperature: undefined,
  price: undefined,
  servingSize: undefined,
  servingSizeUnit: undefined,
  caffeine: undefined,
  calories: undefined,
  sugar: undefined,
  pricePer100ml: undefined,
  ...values,
});

describe("rankingDescription", () => {
  it("names the cheapest and strongest iced drink", () => {
    const ranking: MenuRanking = {
      slug: "americano",
      ice: [
        entry("메가커피", { price: 2000, caffeine: 236 }),
        entry("매머드커피", { caffeine: 243 }),
        entry("스타벅스", { price: 4700, caffeine: 150 }),
      ],
      hot: [entry("팀홀튼", { price: 3500 })],
    };
    expect(
      rankingDescription(
        { name: "아메리카노", metrics: ["price", "caffeine"] },
        ranking
      )
    ).toBe(
      "4개 카페 아메리카노 비교. 가장 저렴한 곳은 메가커피 2,000원, 카페인이 가장 많은 곳은 매머드커피 243mg."
    );
  });

  it("skips facts no cafe publishes", () => {
    const ranking: MenuRanking = {
      slug: "vanilla-latte",
      ice: [entry("우지커피")],
      hot: [],
    };
    expect(
      rankingDescription(
        {
          name: "바닐라라떼",
          metrics: ["price", "caffeine", "calories", "sugar"],
        },
        ranking
      )
    ).toBe("1개 카페 바닐라라떼 비교. 칼로리·당류 순위도 확인하세요.");
  });
});

describe("formatMetric", () => {
  it("rounds and adds units", () => {
    expect(formatMetric({ caffeine: 185.81 }, "caffeine")).toBe("186mg");
    expect(formatMetric({ sugar: 36.94 }, "sugar")).toBe("36.9g");
    expect(formatMetric({}, "price")).toBeUndefined();
    expect(formatMetric({ pricePer100ml: 304.6 }, "pricePer100ml")).toBe(
      "305원"
    );
  });
});

describe("metricSummary", () => {
  it("leaves the per-100ml sort out of titles", () => {
    expect(
      metricSummary({ metrics: ["price", "pricePer100ml", "caffeine"] })
    ).toBe("가격·카페인");
  });
});
