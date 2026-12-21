// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { buildSearchRow } from "./productSearch";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SECRET = "test-secret";

function setup() {
  return convexTest(schema, modules);
}

type TestConvex = ReturnType<typeof setup>;

// Inserts a cafe with `count` new products. Products are added later than
// the bulk-import window, newest first by index.
async function createCafeWithProducts(
  t: TestConvex,
  slug: string,
  count: number,
  newestAddedAt: number
) {
  return await t.run(async (ctx) => {
    const cafeId = await ctx.db.insert("cafes", { name: slug, slug });
    for (let index = 0; index < count; index += 1) {
      await ctx.db.insert("products", {
        cafeId,
        name: `${slug}-${index}`,
        externalId: `${slug}-${index}`,
        externalUrl: "https://example.com",
        addedAt: newestAddedAt - index,
        updatedAt: 0,
        shortId: `${slug}-${index}`,
        isActive: true,
      });
    }
    return cafeId;
  });
}

describe("recent products by cafe", () => {
  it("caps each cafe at perCafe products and pages the rest", async () => {
    const t = setup();
    const later = Date.now() + 2 * ONE_DAY_MS;
    const bigCafe = await createCafeWithProducts(t, "big", 6, later);
    await createCafeWithProducts(t, "small", 2, later + 100);

    const grouped = await t.query(api.products.getRecentByCafe, {
      perCafe: 4,
    });
    expect(grouped.totalCount).toBe(8);
    expect(
      grouped.cafes.map((cafe) => [
        cafe.cafeName,
        cafe.products.length,
        cafe.totalCount,
      ])
    ).toEqual([
      ["small", 2, 2],
      ["big", 4, 6],
    ]);

    const rest = await t.query(api.products.getRecent, {
      cafeId: bigCafe,
      offset: 4,
      limit: 8,
    });
    expect(rest.totalCount).toBe(6);
    expect(rest.products.map((product) => product.name)).toEqual([
      "big-4",
      "big-5",
    ]);
  });
});

describe("upload into a new external category", () => {
  beforeEach(() => {
    vi.stubEnv("CONVEX_UPLOAD_SECRET", SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const crawled = (name: string, externalCategory: string) => ({
    name,
    nameEn: "",
    externalId: name,
    externalUrl: "https://example.com",
    externalCategory,
    externalImageUrl: "",
    description: "",
    category: null,
    price: null,
  });

  it("dates products in a new category to the cafe creation", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "카페", slug: "cafe" })
    );
    await t.mutation(api.dataUploader.uploadProductsFromJson, {
      cafeSlug: "cafe",
      uploadSecret: SECRET,
      products: [crawled("아메리카노", "COFFEE")],
    });

    await t.mutation(api.dataUploader.uploadProductsFromJson, {
      cafeSlug: "cafe",
      uploadSecret: SECRET,
      products: [
        crawled("아메리카노", "COFFEE"),
        crawled("카페라떼", "COFFEE"),
        crawled("크루아상", "BREAD"),
      ],
    });

    const { cafe, products } = await t.run(async (ctx) => ({
      cafe: await ctx.db.get(cafeId),
      products: await ctx.db.query("products").collect(),
    }));
    const addedAt = (name: string) =>
      products.find((product) => product.name === name)?.addedAt;
    expect(addedAt("크루아상")).toBe(Math.floor(cafe?._creationTime ?? 0));
    expect(addedAt("카페라떼")).toBeGreaterThan(cafe?._creationTime ?? 0);
  });
});

describe("repeat uploads", () => {
  beforeEach(() => {
    vi.stubEnv("CONVEX_UPLOAD_SECRET", SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const crawled = (name: string) => ({
    name,
    nameEn: "",
    externalId: name,
    externalUrl: "https://example.com",
    externalCategory: "COFFEE",
    externalImageUrl: "",
    description: "",
    category: null,
    price: 4500,
    nutritions: { calories: 10, sugar: null },
  });

  it("leaves unchanged products alone and still removes missing ones", async () => {
    const t = setup();
    await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "카페", slug: "cafe" })
    );
    const upload = (products: ReturnType<typeof crawled>[]) =>
      t.mutation(api.dataUploader.uploadProductsFromJson, {
        cafeSlug: "cafe",
        uploadSecret: SECRET,
        products,
      });

    await upload([crawled("아메리카노"), crawled("카페라떼")]);
    const before = await t.run((ctx) => ctx.db.query("products").collect());

    const result = await upload([crawled("아메리카노")]);
    expect(result).toMatchObject({
      created: 0,
      updated: 0,
      unchanged: 1,
      removed: 1,
      removedProducts: ["카페라떼"],
    });

    const after = await t.run((ctx) => ctx.db.query("products").collect());
    const americano = (products: typeof before) =>
      products.find((product) => product.name === "아메리카노");
    expect(americano(after)?.updatedAt).toBe(americano(before)?.updatedAt);
    expect(after.find((product) => product.name === "카페라떼")?.isActive).toBe(
      false
    );

    const revived = await upload([
      crawled("아메리카노"),
      { ...crawled("카페라떼"), price: 5000 },
    ]);
    expect(revived).toMatchObject({ updated: 1, unchanged: 1, removed: 0 });
  });

  // Twosome's crawler stopped finding nutrition data in October, but the
  // stored values stayed (an absent field can't be patched away), so every
  // upload counted ~186 products as "updated" without changing them.
  it("does not count a value the crawl no longer has as a change", async () => {
    const t = setup();
    await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "카페", slug: "cafe" })
    );
    const upload = (products: Record<string, unknown>[]) =>
      t.mutation(api.dataUploader.uploadProductsFromJson, {
        cafeSlug: "cafe",
        uploadSecret: SECRET,
        products: products as ReturnType<typeof crawled>[],
      });

    await upload([{ ...crawled("아메리카노"), description: "진한 커피" }]);
    const withoutData = {
      ...crawled("아메리카노"),
      nameEn: null,
      description: null,
      price: null,
      nutritions: null,
    };

    for (let run = 0; run < 2; run += 1) {
      const result = await upload([withoutData]);
      expect(result).toMatchObject({ updated: 0, unchanged: 1 });
    }

    const [stored] = await t.run((ctx) => ctx.db.query("products").collect());
    expect(stored).toMatchObject({
      description: "진한 커피",
      price: 4500,
      nutritions: { calories: 10 },
    });
  });
});

describe("recent products since", () => {
  it("only returns products added on or after `since`", async () => {
    const t = setup();
    const later = Date.now() + 2 * ONE_DAY_MS;
    await createCafeWithProducts(t, "cafe", 3, later);

    const recent = await t.query(api.products.getRecent, {
      since: later - 1,
    });
    expect(recent.totalCount).toBe(2);
    expect(recent.products.map((product) => product.name)).toEqual([
      "cafe-0",
      "cafe-1",
    ]);
  });
});

describe("orphaned product images", () => {
  beforeEach(() => {
    vi.stubEnv("CONVEX_UPLOAD_SECRET", SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const storeImage = (t: TestConvex) =>
    t.run((ctx) => ctx.storage.store(new Blob(["image"])));

  const crawled = (imageStorageId: string) => ({
    name: "아메리카노",
    nameEn: "",
    externalId: "americano",
    externalUrl: "https://example.com",
    externalCategory: "COFFEE",
    externalImageUrl: "https://example.com/a.png",
    description: "",
    category: null,
    price: 4500,
    imageStorageId,
  });

  it("deletes the image an upload replaces", async () => {
    const t = setup();
    await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "카페", slug: "cafe" })
    );
    const oldImage = await storeImage(t);
    const newImage = await storeImage(t);
    const upload = (imageStorageId: string) =>
      t.mutation(api.dataUploader.uploadProductsFromJson, {
        cafeSlug: "cafe",
        uploadSecret: SECRET,
        products: [crawled(imageStorageId)],
      });

    await upload(oldImage);
    await upload(newImage);

    const { oldFile, newFile } = await t.run(async (ctx) => ({
      oldFile: await ctx.storage.getUrl(oldImage),
      newFile: await ctx.storage.getUrl(newImage),
    }));
    expect(oldFile).toBeNull();
    expect(newFile).not.toBeNull();
  });

  it("only deletes unreferenced images after a failed upload", async () => {
    const t = setup();
    await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "카페", slug: "cafe" })
    );
    const used = await storeImage(t);
    const orphan = await storeImage(t);
    await t.mutation(api.dataUploader.uploadProductsFromJson, {
      cafeSlug: "cafe",
      uploadSecret: SECRET,
      products: [crawled(used)],
    });

    const result = await t.mutation(
      api.storage.deleteUnreferencedProductImages,
      { storageIds: [used, orphan], uploadSecret: SECRET }
    );
    expect(result).toEqual({ deleted: 1, kept: 1 });
    const usedUrl = await t.run((ctx) => ctx.storage.getUrl(used));
    expect(usedUrl).not.toBeNull();
  });

  it("keeps an image another product still uses", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "카페", slug: "cafe" })
    );
    const shared = await storeImage(t);
    const replacement = await storeImage(t);
    const insertProduct = (externalId: string) =>
      t.run((ctx) =>
        ctx.db.insert("products", {
          cafeId,
          name: externalId,
          externalId,
          externalUrl: "https://example.com",
          addedAt: 0,
          updatedAt: 0,
          shortId: externalId,
          isActive: true,
          imageStorageId: shared,
        })
      );
    const first = await insertProduct("first");
    const second = await insertProduct("second");
    await insertProduct("third");
    const isStored = async () =>
      (await t.run((ctx) => ctx.storage.getUrl(shared))) !== null;

    await t.mutation(api.products.updateImage, {
      productId: first,
      storageId: replacement,
      uploadSecret: SECRET,
    });
    expect(await isStored()).toBe(true);

    await t.mutation(api.products.deleteProduct, {
      productId: second,
      uploadSecret: SECRET,
    });
    expect(await isStored()).toBe(true);
  });

  it("lists every storage file exactly once across pages", async () => {
    const t = setup();
    const stored = [
      await storeImage(t),
      await storeImage(t),
      await storeImage(t),
    ];

    const listed: string[] = [];
    let cursor: string | undefined;
    let hasMore = true;
    while (hasMore) {
      const page = await t.query(api.storage.getAllStorageFiles, {
        cursor,
        limit: 2,
        uploadSecret: SECRET,
      });
      listed.push(...page.files);
      cursor = page.nextCursor ?? undefined;
      hasMore = page.hasMore;
    }
    expect([...listed].sort()).toEqual([...stored].sort());
  });
});

describe("product canonical for discontinued duplicates", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function insertProduct(
    t: TestConvex,
    cafeId: Id<"cafes">,
    shortId: string,
    name: string,
    isActive: boolean,
    { externalId = shortId, addedAt = 0, legacyRow = false } = {}
  ) {
    await t.run(async (ctx) => {
      const productId = await ctx.db.insert("products", {
        cafeId,
        name,
        externalId,
        externalUrl: "https://example.com",
        addedAt,
        updatedAt: 0,
        shortId,
        isActive,
      });
      // legacyRow: a search row written before variantKey existed.
      const { variantKey: _variantKey, ...legacy } = buildSearchRow(productId, {
        cafeId,
        name,
        isActive,
      });
      await ctx.db.insert(
        "productSearch",
        legacyRow
          ? legacy
          : buildSearchRow(productId, { cafeId, name, isActive })
      );
    });
  }

  it("points a discontinued duplicate at the active product", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "c", slug: "c" })
    );
    await insertProduct(t, cafeId, "old", "HOT 아메리카노", false);
    await insertProduct(t, cafeId, "new", "H-아메리카노", true);
    await insertProduct(t, cafeId, "gone", "시즌 라떼", false);

    const old = await t.query(api.products.getByShortId, { shortId: "old" });
    const active = await t.query(api.products.getByShortId, { shortId: "new" });
    const gone = await t.query(api.products.getByShortId, { shortId: "gone" });

    expect(old?.canonicalShortId).toBe("new");
    expect(active?.canonicalShortId).toBe("new");
    expect(gone?.canonicalShortId).toBe("gone");
  });

  it("labels HOT/ICE variants and keeps each as its own page", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "mega", slug: "mega" })
    );
    await insertProduct(t, cafeId, "hot", "아메리카노", true, {
      externalId: "mega_HOT_아메리카노",
    });
    await insertProduct(t, cafeId, "ice", "아메리카노", true, {
      externalId: "mega_ICE_아메리카노",
    });

    const hot = await t.query(api.products.getByShortId, { shortId: "hot" });
    const ice = await t.query(api.products.getByShortId, { shortId: "ice" });

    expect([hot?.canonicalShortId, hot?.variantLabel]).toEqual(["hot", "HOT"]);
    expect([ice?.canonicalShortId, ice?.variantLabel]).toEqual(["ice", "ICE"]);
  });

  it("points discontinued copies at the oldest copy", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "c", slug: "c" })
    );
    await insertProduct(t, cafeId, "first", "사과 생크림 와플", false, {
      addedAt: 1,
    });
    await insertProduct(t, cafeId, "second", "사과생크림와플", false, {
      addedAt: 2,
    });

    const second = await t.query(api.products.getByShortId, {
      shortId: "second",
    });
    expect(second?.canonicalShortId).toBe("first");
    expect(second?.canonicalIsActive).toBe(false);
  });

  it("still finds siblings while some search rows lack variantKey", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "c", slug: "c" })
    );
    await insertProduct(t, cafeId, "old", "HOT 아메리카노", false, {
      legacyRow: true,
    });
    await insertProduct(t, cafeId, "new", "H-아메리카노", true);

    const old = await t.query(api.products.getByShortId, { shortId: "old" });
    const active = await t.query(api.products.getByShortId, { shortId: "new" });

    expect(old?.canonicalShortId).toBe("new");
    expect(active?.canonicalShortId).toBe("new");
  });

  it("backfill adds variantKey to old search rows", async () => {
    const t = setup();
    const cafeId = await t.run((ctx) =>
      ctx.db.insert("cafes", { name: "c", slug: "c" })
    );
    await insertProduct(t, cafeId, "old", "HOT 아메리카노", false, {
      legacyRow: true,
    });

    vi.stubEnv("CONVEX_UPLOAD_SECRET", SECRET);
    await t.mutation(api.productSearch.backfill, {
      paginationOpts: { numItems: 100, cursor: null },
      uploadSecret: SECRET,
    });

    const rows = await t.run((ctx) => ctx.db.query("productSearch").collect());
    expect(rows.map((row) => row.variantKey)).toEqual(["hot:아메리카노"]);
  });
});
