import { Link } from "@tanstack/react-router";
import { RANKING_TOPICS } from "../../../convex/menuRanking";

/** Links to the ranking pages, e.g. on the home page and under a ranking. */
export function RankingTopicLinks({
  currentSlug,
  title = "다른 메뉴 순위",
}: {
  currentSlug?: string;
  title?: string;
}) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-bold text-lg">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {RANKING_TOPICS.filter((topic) => topic.slug !== currentSlug).map(
          (topic) => (
            <Link
              className="btn btn-sm btn-outline"
              key={topic.slug}
              params={{ menu: topic.slug }}
              to="/ranking/$menu"
            >
              {topic.name} 순위
            </Link>
          )
        )}
      </div>
    </section>
  );
}
