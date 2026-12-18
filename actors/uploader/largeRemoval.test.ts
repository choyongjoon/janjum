import { describe, expect, it } from "vitest";
import { largeRemovalMessage } from "./uploader";

describe("largeRemovalMessage", () => {
  it("ignores a few removals from a large menu", () => {
    // Tim Hortons on 2026-12-18: 4 created, 3 updated, 212 unchanged, 5 removed.
    expect(
      largeRemovalMessage({ removed: 5, unchanged: 212, updated: 3 })
    ).toBeUndefined();
  });

  it("ignores fewer than 5 removals", () => {
    expect(
      largeRemovalMessage({ removed: 4, unchanged: 4, updated: 0 })
    ).toBeUndefined();
  });

  it("reports a large share of the menu disappearing", () => {
    expect(
      largeRemovalMessage({
        removed: 53,
        removedProducts: ["아메리카노", "라떼"],
        unchanged: 218,
        updated: 0,
      })
    ).toBe("crawl dropped 53 of 271 products (20%), e.g. 아메리카노, 라떼");
  });
});
