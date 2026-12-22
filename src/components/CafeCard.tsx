import { Link } from "@tanstack/react-router";
import type { Doc } from "convex/_generated/dataModel";

export function CafeCard({
  cafe,
}: {
  cafe: Doc<"cafes"> & { imageUrl?: string };
}) {
  return (
    <Link
      className="card cursor-pointer bg-base-100 shadow-sm transition-all duration-200 hover:bg-base-300 hover:shadow-lg"
      params={{ slug: cafe.slug }}
      to="/cafe/$slug"
    >
      <figure className="">
        <img
          alt={cafe.name}
          className="aspect-square w-full object-cover"
          height={200}
          loading="lazy"
          src={cafe.imageUrl}
          width={200}
        />
      </figure>
      <div className="card-body items-center px-1 py-4 text-center">
        <h3 className="card-title break-keep text-lg">{cafe.name}</h3>
      </div>
    </Link>
  );
}
