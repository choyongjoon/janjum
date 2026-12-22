import { describe, expect, it } from "vitest";
import { deadlineLabel } from "./CafeEventList";

describe("deadlineLabel", () => {
  it("counts down the last week", () => {
    expect(deadlineLabel("2026-12-24", "2026-12-22")).toBe("D-2");
    expect(deadlineLabel("2026-12-22", "2026-12-22")).toBe("오늘 마감");
  });

  it("stays quiet for later, past or open-ended events", () => {
    expect(deadlineLabel("2027-01-18", "2026-12-22")).toBeUndefined();
    expect(deadlineLabel("2026-12-21", "2026-12-22")).toBeUndefined();
    expect(deadlineLabel(undefined, "2026-12-22")).toBeUndefined();
  });
});
