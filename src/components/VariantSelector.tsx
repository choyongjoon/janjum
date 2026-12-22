import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Id } from "convex/_generated/dataModel";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../convex/_generated/api";

export const productFamilyQuery = (productId: Id<"products">) =>
  staticConvexQuery(api.products.getFamily, { productId });

interface Member {
  name: string;
  servingSize?: number;
  servingSizeUnit?: string;
  shortId: string;
  temperature?: "HOT" | "ICE";
}

const label = (member: Member, showTemperature: boolean, showSize: boolean) =>
  [
    showTemperature ? member.temperature : undefined,
    showSize && member.servingSize
      ? `${member.servingSize.toLocaleString("ko-KR")}${member.servingSizeUnit ?? ""}`
      : undefined,
  ]
    .filter(Boolean)
    .join(" ") || member.name;

/**
 * Links to the drink's other sizes and temperatures. Each variant keeps its
 * own page; this is how people (and crawlers) move between them now that
 * lists show one card per drink.
 */
export function VariantSelector({
  productId,
  shortId,
}: {
  productId: Id<"products">;
  shortId: string;
}) {
  const { data: members } = useQuery(productFamilyQuery(productId));
  if (!members || members.length < 2) {
    return null;
  }
  const showTemperature =
    new Set(members.map((member) => member.temperature)).size > 1;
  const showSize =
    new Set(members.map((member) => member.servingSize)).size > 1;
  const order = (member: Member) =>
    `${member.temperature === "HOT" ? 1 : 0}-${String(member.servingSize ?? 0).padStart(6, "0")}`;
  const sorted = [...members].sort((a, b) => order(a).localeCompare(order(b)));

  return (
    <nav aria-label="사이즈·온도" className="mt-4 flex flex-wrap gap-2">
      {sorted.map((member) =>
        member.shortId === shortId ? (
          <span
            aria-current="page"
            className="btn btn-primary btn-sm no-animation"
            key={member.shortId}
          >
            {label(member, showTemperature, showSize)}
          </span>
        ) : (
          <Link
            className="btn btn-outline btn-sm"
            key={member.shortId}
            params={{ shortId: member.shortId }}
            to="/product/$shortId"
          >
            {label(member, showTemperature, showSize)}
          </Link>
        )
      )}
    </nav>
  );
}
