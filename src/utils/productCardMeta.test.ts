import { describe, expect, it } from "vitest";
import { formatPrice, productCardMeta } from "./productCardMeta";

describe("productCardMeta", () => {
  it("joins size and calories", () => {
    expect(
      productCardMeta({
        servingSize: 355,
        servingSizeUnit: "ml",
        calories: 210,
      })
    ).toBe("355ml · 210kcal");
  });

  it("keeps whichever value the cafe publishes", () => {
    expect(productCardMeta({ calories: 1720.4 })).toBe("1,720kcal");
    expect(productCardMeta({ servingSize: 591, servingSizeUnit: "ml" })).toBe(
      "591ml"
    );
    expect(productCardMeta({ calories: 0 })).toBe("0kcal");
  });

  it("is undefined without size or calories", () => {
    expect(productCardMeta(undefined)).toBeUndefined();
    expect(productCardMeta({ servingSize: 0 })).toBeUndefined();
  });
});

describe("formatPrice", () => {
  it("formats known prices only", () => {
    expect(formatPrice(5200)).toBe("5,200원");
    expect(formatPrice(0)).toBeUndefined();
    expect(formatPrice(undefined)).toBeUndefined();
  });
});
