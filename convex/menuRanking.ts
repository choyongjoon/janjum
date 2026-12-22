/**
 * Pure helpers for the menu ranking pages (/ranking/$menu): the same drink
 * (아메리카노, 카페라떼, ...) compared across cafes by price, caffeine,
 * calories and sugar.
 *
 * Cafes name the same drink differently: "아이스 카페 아메리카노" (Starbucks),
 * "I-아메리카노" (Compose), "아메리카노(ICED)" (Paik's), "(L) ICED 카페
 * 아메리카노" (Ediya, which also lists a larger "(EX)" size and decaf copies),
 * "아이스 아메리카노 (라지/점보)" (The Venti), and Mega Coffee keeps the
 * temperature only in the externalId. Rather than scanning every product to
 * find them, the query looks up the exact names these patterns produce
 * (`candidateNameKeys`) through an index, then `pickCafeEntries` chooses one
 * drink per cafe for the temperature being shown.
 */

export type Temperature = "HOT" | "ICE";

export interface RankingTopic {
  /** Names the drink goes by, before temperature and size markers. */
  aliases: string[];
  /**
   * Values the page ranks by. Black coffee has next to no calories or sugar,
   * so ranking it by them says nothing.
   */
  metrics: RankingMetric[];
  name: string;
  slug: string;
}

const BLACK_COFFEE_METRICS: RankingMetric[] = [
  "price",
  "pricePer100ml",
  "caffeine",
];
const ALL_METRICS: RankingMetric[] = [
  "price",
  "pricePer100ml",
  "caffeine",
  "calories",
  "sugar",
];

export const RANKING_TOPICS: RankingTopic[] = [
  {
    slug: "americano",
    metrics: BLACK_COFFEE_METRICS,
    name: "아메리카노",
    aliases: ["아메리카노", "카페 아메리카노"],
  },
  {
    slug: "cafe-latte",
    metrics: ALL_METRICS,
    name: "카페라떼",
    aliases: ["카페라떼", "카페 라떼", "라떼"],
  },
  {
    slug: "vanilla-latte",
    metrics: ALL_METRICS,
    name: "바닐라라떼",
    aliases: ["바닐라라떼", "바닐라 라떼"],
  },
  {
    slug: "cold-brew",
    metrics: BLACK_COFFEE_METRICS,
    name: "콜드브루",
    aliases: ["콜드브루", "콜드 브루", "콜드브루 오리지널"],
  },
  {
    slug: "cold-brew-latte",
    metrics: ALL_METRICS,
    name: "콜드브루 라떼",
    aliases: ["콜드브루 라떼", "콜드 브루 라떼"],
  },
];

export const findRankingTopic = (slug: string) =>
  RANKING_TOPICS.find((topic) => topic.slug === slug);

/** The topic's metrics with their labels, in display order. */
export const topicMetrics = (topic: Pick<RankingTopic, "metrics">) =>
  RANKING_METRICS.filter((metric) => topic.metrics.includes(metric.key));

const WHITESPACE = /\s+/g;

/** Same as productSearch's normalizeSearchText: the `nameKey` column. */
export const toNameKey = (name: string) =>
  name.toLowerCase().replace(WHITESPACE, "");

// Markers written before or after the drink's name, as they appear in
// nameKey form (lowercase, no spaces).
const TEMPERATURE_PREFIXES: [string, Temperature | undefined][] = [
  ["", undefined],
  ["hot", "HOT"],
  ["핫", "HOT"],
  ["h-", "HOT"],
  ["ice", "ICE"],
  ["iced", "ICE"],
  ["아이스", "ICE"],
  ["i-", "ICE"],
];
const TEMPERATURE_SUFFIXES: [string, Temperature][] = [
  ["(hot)", "HOT"],
  ["(ice)", "ICE"],
  ["(iced)", "ICE"],
];
// Ediya: "(L) ICED 카페 아메리카노", "(EX) 콜드브루".
const EDIYA_SIZE_PREFIXES = ["(l)", "(ex)"];
const EDIYA_TEMPERATURES = ["", "hot", "iced"];
// The Venti: "아이스 아메리카노 (라지/점보)", "핫 아메리카노 (라지)".
const SIZE_SUFFIXES = ["(라지)", "(라지/점보)"];
const SIZE_PREFIX_PATTERN = /^\((?:l|ex)\)/;

/** Every nameKey a cafe might use for a drink whose bare nameKey is `base`. */
export function nameKeyVariants(base: string): string[] {
  const keys = new Set<string>();
  for (const [prefix] of TEMPERATURE_PREFIXES) {
    keys.add(`${prefix}${base}`);
    for (const size of SIZE_SUFFIXES) {
      keys.add(`${prefix}${base}${size}`);
    }
  }
  for (const [suffix] of TEMPERATURE_SUFFIXES) {
    keys.add(`${base}${suffix}`);
  }
  for (const size of EDIYA_SIZE_PREFIXES) {
    for (const temperature of EDIYA_TEMPERATURES) {
      keys.add(`${size}${temperature}${base}`);
    }
  }
  return [...keys];
}

/** Every nameKey a cafe might use for `topic`. */
export function candidateNameKeys(topic: RankingTopic): string[] {
  return [
    ...new Set(
      topic.aliases.flatMap((alias) => nameKeyVariants(toNameKey(alias)))
    ),
  ];
}

// "mega_HOT_아메리카노", "mega_ICE_아메리카노"
const TEMPERATURE_IN_EXTERNAL_ID = /(?:^|[_-])(hot|ice)(?:[_-]|$)/i;
const DECAF_IN_EXTERNAL_ID = /(?:^|_)decaf(?:_|$)/i;

/** The temperature written in a product's name or externalId, if any. */
export function temperatureOf(product: {
  externalId: string;
  name: string;
}): Temperature | undefined {
  const key = toNameKey(product.name).replace(SIZE_PREFIX_PATTERN, "");
  for (const [prefix, temperature] of TEMPERATURE_PREFIXES) {
    if (prefix && temperature && key.startsWith(prefix)) {
      return temperature;
    }
  }
  for (const [suffix, temperature] of TEMPERATURE_SUFFIXES) {
    if (key.endsWith(suffix)) {
      return temperature;
    }
  }
  const match = product.externalId.match(TEMPERATURE_IN_EXTERNAL_ID);
  return match ? (match[1].toUpperCase() as Temperature) : undefined;
}

/**
 * Ediya lists a decaf copy of each coffee under the same name; only its
 * externalId and menu section say so.
 */
export const isDecaf = (product: {
  externalCategory?: string;
  externalId: string;
}) =>
  product.externalCategory?.toUpperCase() === "DECAF" ||
  DECAF_IN_EXTERNAL_ID.test(product.externalId);

export interface RankingCandidate {
  cafeId: string;
  externalCategory?: string;
  externalId: string;
  isActive?: boolean;
  name: string;
  price?: number;
  servingSize?: number;
  shortId: string;
}

export interface RankingPick<T extends RankingCandidate> {
  product: T;
  /** The drink's temperature, or undefined when the cafe doesn't say. */
  temperature?: Temperature;
}

const bySizeThenPrice = <T extends RankingCandidate>(a: T, b: T) => {
  const sizeA = a.servingSize ?? Number.POSITIVE_INFINITY;
  const sizeB = b.servingSize ?? Number.POSITIVE_INFINITY;
  if (sizeA !== sizeB) {
    return sizeA - sizeB;
  }
  const hasPriceA = a.price === undefined ? 1 : 0;
  const hasPriceB = b.price === undefined ? 1 : 0;
  if (hasPriceA !== hasPriceB) {
    return hasPriceA - hasPriceB;
  }
  return a.shortId.localeCompare(b.shortId);
};

/**
 * One drink per cafe for `wanted`.
 *
 * A name without a temperature means the other one when the cafe also lists
 * the drink with a marker (Starbucks "카페 아메리카노" next to "아이스 카페
 * 아메리카노" is the hot one). When no row of the cafe has a marker, the
 * drink is shown for both temperatures. Decaf copies and discontinued rows are
 * left out; of the rest the smallest size is the cafe's regular drink (Ediya
 * "(L)" rather than "(EX)").
 */
export function pickCafeEntries<T extends RankingCandidate>(
  products: T[],
  wanted: Temperature
): RankingPick<T>[] {
  const byCafe = new Map<string, T[]>();
  for (const product of products) {
    if (product.isActive === false || isDecaf(product)) {
      continue;
    }
    const rows = byCafe.get(product.cafeId);
    if (rows) {
      rows.push(product);
    } else {
      byCafe.set(product.cafeId, [product]);
    }
  }

  const picks: RankingPick<T>[] = [];
  for (const rows of byCafe.values()) {
    const marked = rows.map((product) => ({
      product,
      marker: temperatureOf(product),
    }));
    const hasIce = marked.some((row) => row.marker === "ICE");
    const hasHot = marked.some((row) => row.marker === "HOT");
    const resolved = marked.map(({ product, marker }) => {
      if (marker) {
        return { product, temperature: marker };
      }
      if (hasIce && !hasHot) {
        return { product, temperature: "HOT" as const };
      }
      if (hasHot && !hasIce) {
        return { product, temperature: "ICE" as const };
      }
      return { product, temperature: undefined };
    });

    const exact = resolved.filter((row) => row.temperature === wanted);
    const pool =
      exact.length > 0
        ? exact
        : resolved.filter((row) => row.temperature === undefined);
    const best = pool.sort((a, b) => bySizeThenPrice(a.product, b.product))[0];
    if (best) {
      picks.push(best);
    }
  }
  return picks;
}

export type RankingMetric =
  | "price"
  | "pricePer100ml"
  | "caffeine"
  | "calories"
  | "sugar";

export const RANKING_METRICS: {
  key: RankingMetric;
  label: string;
  order: "asc" | "desc";
  /** Button text: which end of the ranking comes first. */
  sortLabel: string;
}[] = [
  { key: "price", label: "가격", order: "asc", sortLabel: "가격 낮은 순" },
  {
    key: "pricePer100ml",
    label: "100ml당 가격",
    order: "asc",
    sortLabel: "100ml당 가격 낮은 순",
  },
  {
    key: "caffeine",
    label: "카페인",
    order: "desc",
    sortLabel: "카페인 많은 순",
  },
  {
    key: "calories",
    label: "칼로리",
    order: "asc",
    sortLabel: "칼로리 낮은 순",
  },
  { key: "sugar", label: "당류", order: "asc", sortLabel: "당류 낮은 순" },
];

/**
 * Price per 100ml, so a 591ml cup and a 355ml cup compare fairly. Undefined
 * unless the cafe publishes both the price and a size in ml (a size in g
 * can't be compared).
 */
export function pricePer100ml(entry: {
  price?: number;
  servingSize?: number;
  servingSizeUnit?: string;
}): number | undefined {
  const { price, servingSize, servingSizeUnit } = entry;
  if (
    price === undefined ||
    price <= 0 ||
    servingSize === undefined ||
    servingSize <= 0 ||
    servingSizeUnit?.trim().toLowerCase() !== "ml"
  ) {
    return;
  }
  return (price * 100) / servingSize;
}

/**
 * Entries ordered by `metric`; entries without that value go last, by cafe
 * name, so a cafe that publishes no prices never ranks first.
 */
export function sortRankingEntries<
  T extends { cafeName: string } & Partial<Record<RankingMetric, number>>,
>(entries: T[], metric: RankingMetric): T[] {
  const order = RANKING_METRICS.find((m) => m.key === metric)?.order ?? "asc";
  return [...entries].sort((a, b) => {
    const valueA = a[metric];
    const valueB = b[metric];
    if (valueA === undefined || valueB === undefined) {
      if (valueA !== valueB) {
        return valueA === undefined ? 1 : -1;
      }
      return a.cafeName.localeCompare(b.cafeName, "ko");
    }
    if (valueA !== valueB) {
      return order === "asc" ? valueA - valueB : valueB - valueA;
    }
    return a.cafeName.localeCompare(b.cafeName, "ko");
  });
}
