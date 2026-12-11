import { Link } from "@tanstack/react-router";
import { RANKING_TOPICS } from "../../../convex/menuRanking";

/** Cards linking to the ranking pages, on the home page and under a ranking. */
export function RankingTopicLinks({
  currentSlug,
  title,
  wide = false,
}: {
  currentSlug?: string;
  title: string;
  /** Five across on wide screens (home); otherwise always two per row. */
  wide?: boolean;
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
      <ul className={`grid grid-cols-2 gap-3 ${wide ? "md:grid-cols-5" : ""}`}>
        {RANKING_TOPICS.filter((topic) => topic.slug !== currentSlug).map(
          (topic) => (
            <li key={topic.slug}>
              <Link
                className="flex h-full items-center justify-between gap-2 rounded-box bg-base-100 p-4 shadow-sm transition-shadow hover:shadow-md"
                params={{ menu: topic.slug }}
                to="/ranking/$menu"
              >
                <span className="break-keep font-bold">{topic.name}</span>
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
