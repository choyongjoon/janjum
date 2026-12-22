import { describe, expect, it } from "vitest";
import { compareSearchRows, coreNameKey, searchRank } from "./searchRanking";

describe("coreNameKey", () => {
  it("reads past size and temperature markers", () => {
    expect(coreNameKey("(l)iced카페라떼")).toBe("카페라떼");
    expect(coreNameKey("(ex)말차라떼")).toBe("말차라떼");
    expect(coreNameKey("아이스말차라떼")).toBe("말차라떼");
    expect(coreNameKey("i-아메리카노")).toBe("아메리카노");
    expect(coreNameKey("아메리카노(라지/점보)")).toBe("아메리카노");
    expect(coreNameKey("아이스크림라떼")).toBe("아이스크림라떼");
  });
});

describe("searchRank", () => {
  it("puts the drink itself before longer names", () => {
    expect(searchRank("(ex)말차라떼", "말차라떼")).toBe(0);
    expect(searchRank("말차라떼프라페", "말차라떼")).toBe(1);
    expect(searchRank("제주말차라떼", "말차라떼")).toBe(2);
    expect(searchRank("아이스크림", "아이스크림")).toBe(0);
  });
});

describe("compareSearchRows", () => {
  it("no longer lets Ediya size prefixes lead the list", () => {
    const rows = [
      "(ex)말차라떼",
      "(l)말차쉐이크",
      "말차",
      "제주말차라떼",
      "말차라떼",
    ]
      .map((nameKey) => ({ nameKey }))
      .sort((a, b) => compareSearchRows(a, b, "말차"));
    expect(rows.map((row) => row.nameKey)).toEqual([
      "말차",
      "(ex)말차라떼",
      "말차라떼",
      "(l)말차쉐이크",
      "제주말차라떼",
    ]);
  });
});
