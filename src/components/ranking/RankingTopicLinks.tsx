import { Link } from "@tanstack/react-router";
import { RANKING_TOPICS, topicMetrics } from "../../../convex/menuRanking";

/** Cards linking to the ranking pages, on the home page and under a ranking. */
export function RankingTopicLinks({
  currentSlug,
  title,
}: {
  currentSlug?: string;
  title: string;
}) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-bold text-lg">{title}</h2>
        <Link
          className="link link-hover text-base-content/60 text-sm"
          to="/ranking"
        >
          전체 보기
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {RANKING_TOPICS.filter((topic) => topic.slug !== currentSlug).map(
          (topic) => (
            <li key={topic.slug}>
              <Link
                className="flex h-full items-center justify-between gap-2 rounded-box bg-base-100 p-4 shadow-sm transition-shadow hover:shadow-md"
                params={{ menu: topic.slug }}
                to="/ranking/$menu"
              >
                <div className="min-w-0">
                  <p className="font-bold">{topic.name}</p>
                  <p className="break-keep text-base-content/60 text-xs">
                    {topicMetrics(topic)
                      .map((metric) => metric.label)
                      .join(" · ")}
                  </p>
                </div>
                <span aria-hidden="true" className="text-base-content/40">
                  ›
                </span>
              </Link>
            </li>
          )
        )}
      </ul>
    </section>
  );
}
