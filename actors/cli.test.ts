// Flags that could make the next upload soft-remove most of a cafe's menu.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const TIMEOUT_MS = 30_000;

describe("actor command lines", () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "janjum-cli-"));
    file = path.join(dir, "mega-products-2026-01-01.json");
    const products = ["아메리카노", "카페라떼", "녹차"].map((name) => ({
      name,
      externalCategory: "음료",
      category: null,
    }));
    fs.writeFileSync(file, JSON.stringify(products));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true });
  });

  const run = (script: string, ...args: string[]) =>
    spawnSync("node_modules/.bin/tsx", [script, ...args], {
      encoding: "utf8",
      timeout: TIMEOUT_MS,
    });

  it(
    "categorize --limit keeps the products it doesn't process",
    () => {
      const { status } = run(
        "actors/categorizer/categorize.ts",
        "--file",
        file,
        "--limit",
        "1"
      );
      expect(status).toBe(0);
      const written = JSON.parse(fs.readFileSync(file, "utf8"));
      expect(written).toHaveLength(3);
      expect(written[0].category).not.toBeNull();
      expect(written[2].category).toBeNull();
    },
    TIMEOUT_MS
  );

  it(
    "upload --file refuses to run without exactly one cafe",
    () => {
      const { status, stdout } = run(
        "actors/uploader/upload.ts",
        "--dry-run",
        "--file",
        file
      );
      expect(status).toBe(1);
      expect(stdout).toContain("--file needs exactly one cafe");
    },
    TIMEOUT_MS
  );
});
