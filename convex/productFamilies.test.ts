import { describe, expect, it } from "vitest";
import {
  familyKey,
  groupFamilies,
  pickRepresentative,
  variantSummary,
} from "./productFamilies";

const product = (
  name: string,
  extra: Partial<{
    externalId: string;
    externalCategory: string;
    isActive: boolean;
    size: number;
    cafeId: string;
  }> = {}
) => ({
  cafeId: extra.cafeId ?? "ediya",
  name,
  externalId: extra.externalId ?? `x_${name}`,
  externalCategory: extra.externalCategory,
  isActive: extra.isActive,
  nutritions: extra.size
    ? { servingSize: extra.size, servingSizeUnit: "ml" }
    : undefined,
});

describe("familyKey", () => {
  it("groups Ediya sizes and temperatures", () => {
    const keys = [
      "(L) ICED 카페 아메리카노",
      "(EX) ICED 카페 아메리카노",
      "(L) HOT 카페 아메리카노",
      "(EX) HOT 카페 아메리카노",
    ].map((name) => familyKey(product(name)));
    expect(new Set(keys).size).toBe(1);
  });

  it("groups Starbucks iced and hot", () => {
    expect(familyKey(product("아이스 카페 라떼", { cafeId: "sb" }))).toBe(
      familyKey(product("카페 라떼", { cafeId: "sb" }))
    );
  });

  it("keeps decaf, other cafes and 아이스크림 apart", () => {
    const base = familyKey(product("(L) ICED 카페 아메리카노"));
    expect(
      familyKey(
        product("(L) ICED 카페 아메리카노", {
          externalId: "ediya_DECAF_(L) ICED 카페 아메리카노",
        })
      )
    ).not.toBe(base);
    expect(
      familyKey(product("(L) ICED 카페 아메리카노", { cafeId: "x" }))
    ).not.toBe(base);
    expect(familyKey(product("아이스크림 라떼"))).not.toBe(
      familyKey(product("크림 라떼"))
    );
  });
});

describe("pickRepresentative", () => {
  it("prefers active, iced, regular size", () => {
    const members = [
      product("(EX) ICED 카페 아메리카노", { size: 887 }),
      product("(L) HOT 카페 아메리카노", { size: 532 }),
      product("(L) ICED 카페 아메리카노", { size: 532 }),
      product("ICED 카페 아메리카노", { size: 300, isActive: false }),
    ];
    expect(pickRepresentative(members).name).toBe("(L) ICED 카페 아메리카노");
  });
});

describe("variantSummary", () => {
  it("names what differs", () => {
    expect(
      variantSummary([
        product("(L) ICED 카페 아메리카노", { size: 532 }),
        product("(EX) ICED 카페 아메리카노", { size: 887 }),
        product("(L) HOT 카페 아메리카노", { size: 532 }),
      ])
    ).toBe("HOT·ICE · 사이즈 2");
    expect(variantSummary([product("카페 라떼")])).toBeUndefined();
  });
});

describe("groupFamilies", () => {
  it("keeps the list order of each drink's first variant", () => {
    const families = groupFamilies([
      product("(L) HOT 카페 라떼", { size: 532 }),
      product("말차 라떼"),
      product("(L) ICED 카페 라떼", { size: 532 }),
    ]);
    expect(families.map((f) => f.representative.name)).toEqual([
      "(L) ICED 카페 라떼",
      "말차 라떼",
    ]);
  });
});
