import { describe, expect, it } from "vitest";
import {
  candidateNameKeys,
  findRankingTopic,
  pickCafeEntries,
  pricePer100ml,
  RANKING_TOPICS,
  type RankingCandidate,
  sortRankingEntries,
  temperatureOf,
  toNameKey,
} from "./menuRanking";
import { normalizeSearchText } from "./productSearch";

const americano = findRankingTopic("americano");
if (!americano) {
  throw new Error("americano topic missing");
}

let nextId = 0;
const product = (
  cafeId: string,
  name: string,
  overrides: Partial<RankingCandidate> = {}
): RankingCandidate => {
  nextId += 1;
  return {
    cafeId,
    name,
    externalId: `${cafeId}_${nextId}`,
    shortId: `s${nextId}`,
    ...overrides,
  };
};

const pickedNames = (
  products: RankingCandidate[],
  temperature: "HOT" | "ICE"
) =>
  pickCafeEntries(products, temperature)
    .map((pick) => `${pick.product.cafeId}:${pick.product.name}`)
    .sort();

describe("toNameKey", () => {
  it("matches the nameKey column written by productSearch", () => {
    for (const name of [
      "(L) ICED 카페 아메리카노",
      "아이스 아메리카노 (라지/점보)",
    ]) {
      expect(toNameKey(name)).toBe(normalizeSearchText(name));
    }
  });
});

describe("candidateNameKeys", () => {
  it("covers how each cafe writes the drink's name", () => {
    const keys = new Set(candidateNameKeys(americano));
    for (const name of [
      "아메리카노", // Mega Coffee (temperature in externalId), Twosome
      "카페 아메리카노", // Starbucks
      "아이스 카페 아메리카노", // Starbucks
      "I-아메리카노", // Compose
      "H-아메리카노",
      "아메리카노(ICED)", // Paik's
      "아메리카노(HOT)",
      "(L) ICED 카페 아메리카노", // Ediya
      "(EX) HOT 카페 아메리카노",
      "아이스 아메리카노 (라지/점보)", // The Venti
      "핫 아메리카노 (라지)",
    ]) {
      expect(keys.has(toNameKey(name)), name).toBe(true);
    }
  });

  it("leaves out other drinks that contain the name", () => {
    const keys = new Set(candidateNameKeys(americano));
    for (const name of [
      "디카페인 아메리카노",
      "꿀아메리카노",
      "스타벅스 1호점 카페 아메리카노",
      "I-빅포즈 아메리카노",
    ]) {
      expect(keys.has(toNameKey(name)), name).toBe(false);
    }
  });

  it("stays a bounded number of index lookups per page", () => {
    for (const topic of RANKING_TOPICS) {
      expect(candidateNameKeys(topic).length).toBeLessThan(120);
    }
  });
});

describe("temperatureOf", () => {
  it.each([
    ["I-아메리카노", "x", "ICE"],
    ["아메리카노(HOT)", "x", "HOT"],
    ["(L) ICED 카페 아메리카노", "x", "ICE"],
    ["핫 아메리카노 (라지)", "x", "HOT"],
    ["아메리카노", "mega_ICE_아메리카노", "ICE"],
    ["아메리카노", "tomntoms_51", undefined],
  ])("%s / %s", (name, externalId, expected) => {
    expect(temperatureOf({ name, externalId })).toBe(expected);
  });
});

describe("pickCafeEntries", () => {
  it("reads an unmarked name as the other temperature when the cafe marks one", () => {
    const products = [
      product("starbucks", "카페 아메리카노"),
      product("starbucks", "아이스 카페 아메리카노"),
    ];
    expect(pickedNames(products, "ICE")).toEqual([
      "starbucks:아이스 카페 아메리카노",
    ]);
    expect(pickedNames(products, "HOT")).toEqual(["starbucks:카페 아메리카노"]);
  });

  it("shows a cafe without temperature markers for both", () => {
    const products = [product("twosome", "아메리카노")];
    expect(pickedNames(products, "ICE")).toEqual(["twosome:아메리카노"]);
    expect(pickedNames(products, "HOT")).toEqual(["twosome:아메리카노"]);
  });

  it("skips a cafe that only sells the other temperature", () => {
    const products = [product("paik", "빽사이즈 아메리카노(ICED)")];
    expect(pickedNames(products, "HOT")).toEqual([]);
  });

  it("drops decaf copies and picks the regular size", () => {
    const products = [
      product("ediya", "(EX) ICED 카페 아메리카노", {
        externalId: "ediya_COFFEE_(EX) ICED 카페 아메리카노",
        servingSize: 670,
      }),
      product("ediya", "(L) ICED 카페 아메리카노", {
        externalId: "ediya_DECAF_(L) ICED 카페 아메리카노",
        externalCategory: "DECAF",
        servingSize: 520,
      }),
      product("ediya", "(L) ICED 카페 아메리카노", {
        externalId: "ediya_COFFEE_(L) ICED 카페 아메리카노",
        externalCategory: "COFFEE",
        servingSize: 520,
        price: 3200,
      }),
    ];
    const [pick] = pickCafeEntries(products, "ICE");
    expect(pick.product.price).toBe(3200);
    expect(pick.temperature).toBe("ICE");
  });

  it("ignores discontinued products", () => {
    const products = [product("mega", "아메리카노", { isActive: false })];
    expect(pickCafeEntries(products, "ICE")).toEqual([]);
  });
});

describe("sortRankingEntries", () => {
  const entries = [
    { cafeName: "메가커피", price: 2000, caffeine: 236 },
    { cafeName: "스타벅스", price: 4700, caffeine: 150 },
    { cafeName: "우지커피", price: 2000 },
    { cafeName: "매머드커피", caffeine: 243 },
  ];

  it("puts the cheapest first and missing prices last", () => {
    expect(
      sortRankingEntries(entries, "price").map((entry) => entry.cafeName)
    ).toEqual(["메가커피", "우지커피", "스타벅스", "매머드커피"]);
  });

  it("puts the most caffeine first", () => {
    expect(
      sortRankingEntries(entries, "caffeine").map((entry) => entry.cafeName)
    ).toEqual(["매머드커피", "메가커피", "스타벅스", "우지커피"]);
  });
});

describe("pricePer100ml", () => {
  it("puts a big cheap cup and a small dear one on the same scale", () => {
    expect(
      pricePer100ml({ price: 1800, servingSize: 591, servingSizeUnit: "ml" })
    ).toBeCloseTo(304.6, 1);
    expect(
      pricePer100ml({ price: 4700, servingSize: 355, servingSizeUnit: "mL " })
    ).toBeCloseTo(1323.9, 1);
  });

  it("is undefined without a price or a size in ml", () => {
    expect(pricePer100ml({ servingSize: 355, servingSizeUnit: "ml" })).toBe(
      undefined
    );
    expect(pricePer100ml({ price: 4700 })).toBeUndefined();
    expect(
      pricePer100ml({ price: 4700, servingSize: 300, servingSizeUnit: "g" })
    ).toBeUndefined();
  });
});
