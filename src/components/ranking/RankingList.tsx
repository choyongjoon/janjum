import { Link } from "@tanstack/react-router";
import {
  RANKING_METRICS,
  type RankingMetric,
} from "../../../convex/menuRanking";
import {
  formatMetric,
  formatServingSize,
  type RankingEntry,
} from "../../utils/menuRankingText";

/**
 * The cafes in ranking order. Rank numbers stop where the chosen value is
 * missing; those cafes follow under "정보 없음" so a cafe that doesn't publish
 * it never looks like it ranks first or last.
 */
export function RankingList({
  entries,
  metric,
  metrics,
}: {
  entries: RankingEntry[];
  metric: RankingMetric;
  /** The values this page compares; the others aren't shown. */
  metrics: RankingMetric[];
}) {
  if (entries.length === 0) {
    return (
      <p className="mt-8 text-center text-base-content/60">
        이 온도로 파는 카페 정보가 아직 없어요.
      </p>
    );
  }

  const ranked = entries.filter((entry) => entry[metric] !== undefined);
  const missing = entries.filter((entry) => entry[metric] === undefined);
  const metricLabel =
    RANKING_METRICS.find((option) => option.key === metric)?.label ?? "";

  return (
    <div className="mt-4">
      <ol className="flex flex-col gap-2">
        {ranked.map((entry, index) => (
          <RankingRow
            entry={entry}
            key={entry.shortId}
            metric={metric}
            metrics={metrics}
            rank={index + 1}
          />
        ))}
      </ol>
      {missing.length > 0 && (
        <>
          <h2 className="mt-6 mb-2 font-semibold text-base-content/60 text-sm">
            {metricLabel} 정보 없음 ({missing.length})
          </h2>
          <ul className="flex flex-col gap-2">
            {missing.map((entry) => (
              <RankingRow
                entry={entry}
                key={entry.shortId}
                metric={metric}
                metrics={metrics}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function RankingRow({
  entry,
  metric,
  metrics,
  rank,
}: {
  entry: RankingEntry;
  metric: RankingMetric;
  metrics: RankingMetric[];
  rank?: number;
}) {
  const image = entry.imageUrl || entry.externalImageUrl;
  const details = [
    formatServingSize(entry),
    ...RANKING_METRICS.filter(
      (option) =>
        option.key !== metric &&
        metrics.includes(option.key) &&
        // Only shown when sorting by it: next to the price it's noise.
        option.key !== "pricePer100ml"
    ).map((option) => {
      const value = formatMetric(entry, option.key);
      return value ? `${option.label} ${value}` : undefined;
    }),
  ].filter(Boolean);

  return (
    <li>
      <Link
        className="flex items-center gap-3 rounded-box bg-base-100 p-3 shadow-sm transition-shadow hover:shadow-md"
        params={{ shortId: entry.shortId }}
        to="/product/$shortId"
      >
        <span
          className={`w-6 shrink-0 text-center font-bold ${rank && rank <= 3 ? "text-lg text-primary" : "text-base-content/50"}`}
        >
          {rank ?? "–"}
        </span>
        {image ? (
          <img
            alt=""
            className="h-14 w-14 shrink-0 rounded-lg object-cover"
            height={56}
            loading="lazy"
            src={image}
            width={56}
          />
        ) : (
          <div className="h-14 w-14 shrink-0 rounded-lg bg-base-200" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{entry.cafeName}</p>
          <p className="truncate text-base-content/70 text-sm">
            {entry.productName}
          </p>
          {details.length > 0 && (
            <p className="text-base-content/50 text-xs">
              {details.join(" · ")}
            </p>
          )}
        </div>
        <span className="shrink-0 text-right font-bold text-lg">
          {metric === "pricePer100ml" && entry.pricePer100ml !== undefined && (
            <span className="block font-normal text-base-content/60 text-xs">
              100ml당
            </span>
          )}
          {formatMetric(entry, metric) ?? (
            <span className="font-normal text-base-content/40 text-sm">
              정보 없음
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
