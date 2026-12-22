import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import {
  type RankingMetric,
  type RankingTopic,
  sortRankingEntries,
  topicMetrics,
} from "../../convex/menuRanking";

export type MenuRanking = NonNullable<
  FunctionReturnType<typeof api.rankings.getMenuRanking>
>;
export type RankingEntry = MenuRanking["ice"][number];

const wholeNumber = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 0,
});
const oneDecimal = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 1,
});

/** A metric's value with its unit, or undefined when the cafe doesn't say. */
export function formatMetric(
  entry: Partial<Record<RankingMetric, number>>,
  metric: RankingMetric
): string | undefined {
  const value = entry[metric];
  if (value === undefined) {
    return;
  }
  switch (metric) {
    case "price":
    case "pricePer100ml":
      return `${wholeNumber.format(value)}원`;
    case "caffeine":
      return `${wholeNumber.format(value)}mg`;
    case "calories":
      return `${wholeNumber.format(value)}kcal`;
    case "sugar":
      return `${oneDecimal.format(value)}g`;
    default:
      return;
  }
}

export const formatServingSize = (entry: RankingEntry) =>
  entry.servingSize
    ? `${wholeNumber.format(entry.servingSize)}${entry.servingSizeUnit ?? ""}`
    : undefined;

/** Distinct cafes on either temperature's list. */
export const rankedCafeCount = (ranking: MenuRanking) =>
  new Set([...ranking.ice, ...ranking.hot].map((entry) => entry.cafeSlug)).size;

/**
 * "가격·카페인" or "가격·카페인·칼로리·당류". 100ml당 가격 is another way to
 * sort by price, not another value, so titles leave it out.
 */
export const metricSummary = (topic: Pick<RankingTopic, "metrics">) =>
  topicMetrics(topic)
    .filter((metric) => metric.key !== "pricePer100ml")
    .map((metric) => metric.label)
    .join("·");

/** The page's <title> and JSON-LD name (the h1 is just "아메리카노 순위"). */
export const rankingTitle = (topic: Pick<RankingTopic, "metrics" | "name">) =>
  `카페 ${topic.name} ${metricSummary(topic)} 순위`;

/**
 * Meta description from the iced list (what most people order): how many
 * cafes, the cheapest, and the strongest.
 */
export function rankingDescription(
  topic: Pick<RankingTopic, "metrics" | "name">,
  ranking: MenuRanking | null | undefined
): string {
  const menuName = topic.name;
  const generic = `프랜차이즈 카페 ${menuName}의 ${metricSummary(topic)}를 한눈에 비교하세요.`;
  if (!ranking) {
    return generic;
  }
  const entries = ranking.ice.length > 0 ? ranking.ice : ranking.hot;
  const facts: string[] = [];
  const [cheapest] = sortRankingEntries(entries, "price");
  if (cheapest?.price !== undefined) {
    facts.push(
      `가장 저렴한 곳은 ${cheapest.cafeName} ${formatMetric(cheapest, "price")}`
    );
  }
  const [strongest] = sortRankingEntries(entries, "caffeine");
  if (strongest?.caffeine !== undefined) {
    facts.push(
      `카페인이 가장 많은 곳은 ${strongest.cafeName} ${formatMetric(strongest, "caffeine")}`
    );
  }
  return [
    `${rankedCafeCount(ranking)}개 카페 ${menuName} 비교.`,
    ...(facts.length > 0 ? [`${facts.join(", ")}.`] : []),
    ...(topic.metrics.includes("calories")
      ? ["칼로리·당류 순위도 확인하세요."]
      : []),
  ].join(" ");
}
