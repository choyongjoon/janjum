import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  incompleteCrawlMessage,
  logCategoryCount,
  reportUnknownTabs,
} from "../../shared/crawlHealth";

const mismatchFile = () =>
  path.join(
    process.cwd(),
    "actors",
    "crawler",
    "crawler-outputs",
    "mismatches.txt"
  );

const readMismatches = () =>
  fs.existsSync(mismatchFile())
    ? fs.readFileSync(mismatchFile(), "utf-8").trim().split("\n")
    : [];

describe("crawlHealth", () => {
  let originalCwd: string;

  beforeEach(() => {
    originalCwd = process.cwd();
    process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "crawl-health-")));
  });

  afterEach(() => {
    process.chdir(originalCwd);
  });

  it("records an empty category but not a filled one", () => {
    logCategoryCount("oozy", "COLD BREW", 14);
    logCategoryCount("oozy", "COFFEE", 0);
    const lines = readMismatches();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("oozy\t");
    expect(lines[0]).toContain('"COFFEE" returned 0 products');
  });

  it("records site tabs the crawler doesn't know, ignoring spacing", () => {
    reportUnknownTabs(
      "theventi",
      ["커피", "버블티 / 티", "겨울 시즌", "커피"],
      ["커피", "버블티/티"]
    );
    const lines = readMismatches();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("겨울 시즌");
    expect(lines[0]).not.toContain("버블티");
  });

  it("records nothing when every tab is known", () => {
    reportUnknownTabs("paik", ["신메뉴", "커피"], ["커피", "신메뉴"]);
    expect(readMismatches()).toHaveLength(0);
  });

  it("refuses a crawl the site partly blocked, allowing a few failures", () => {
    expect(
      incompleteCrawlMessage({ requestsFailed: 109, requestsTotal: 231 })
    ).toContain("109 of 231 requests failed");
    expect(
      incompleteCrawlMessage({ requestsFailed: 2, requestsTotal: 231 })
    ).toBeUndefined();
    expect(
      incompleteCrawlMessage({ requestsFailed: 4, requestsTotal: 20 })
    ).toContain("4 of 20");
  });
});
