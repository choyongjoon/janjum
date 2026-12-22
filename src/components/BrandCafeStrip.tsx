import { Link } from "@tanstack/react-router";
import type { Doc } from "convex/_generated/dataModel";

/** Logos that fit a phone screen before the row needs scrolling. */
const EAGER_LOGOS = 6;

/**
 * Every cafe as one row of logos that scrolls sideways, right under the home
 * search box, so picking a cafe needs no scrolling down the page.
 */
export function BrandCafeStrip({
  cafes,
}: {
  cafes: (Doc<"cafes"> & { imageUrl?: string })[];
}) {
  return (
    <nav aria-label="브랜드 카페" className="container mx-auto px-4 pt-4">
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:flex-wrap md:justify-center md:overflow-visible md:px-0">
        {cafes.map((cafe, index) => (
          <li className="shrink-0" key={cafe._id}>
            <Link
              className="flex w-16 flex-col items-center gap-1 rounded-box p-1 text-center hover:bg-base-300"
              params={{ slug: cafe.slug }}
              to="/cafe/$slug"
            >
              <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl bg-white shadow-sm">
                {cafe.imageUrl && (
                  <img
                    alt=""
                    className="h-full w-full object-contain p-1"
                    height={56}
                    loading={index < EAGER_LOGOS ? "eager" : "lazy"}
                    src={cafe.imageUrl}
                    width={56}
                  />
                )}
              </span>
              <span className="line-clamp-2 break-keep text-xs leading-tight">
                {cafe.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
