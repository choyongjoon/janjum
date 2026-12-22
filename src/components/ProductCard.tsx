import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";

import type { Doc } from "../../convex/_generated/dataModel";
import { RatingSummary } from "../components/RatingSummary";
import { formatPrice, productCardMeta } from "../utils/productCardMeta";

type ReviewStats = ComponentProps<typeof RatingSummary>["reviewStats"];

export function ProductCard({
  product,
  priority = false,
  fetchPriority = "auto",
  reviewStats,
  variantSummary,
}: {
  product: Doc<"products"> & {
    cafeName?: string;
    imageUrl?: string;
  };
  priority?: boolean;
  fetchPriority?: "high" | "auto";
  // Provided by the list container via a single batched stats query
  // (useProductReviewStats) instead of one query per card.
  reviewStats?: ReviewStats;
  /** "HOT·ICE · 사이즈 2" when the card stands for several variants. */
  variantSummary?: string;
}) {
  const { isActive } = product;
  const price = formatPrice(product.price);
  const meta = productCardMeta(product.nutritions);
  // Cards only show ratings that exist: "첫 리뷰를 남겨보세요" on every card
  // crowded out the numbers people compare menus by.
  // The link's name: what the card is and costs, not every line on it
  // ("스타벅스 스팀 우유, 4,500원").
  const linkName = [
    [product.cafeName, product.name].filter(Boolean).join(" "),
    isActive ? undefined : "단종",
    price,
    meta,
    variantSummary,
  ]
    .filter(Boolean)
    .join(", ");
  const showRating = reviewStats !== undefined && reviewStats.totalReviews > 0;

  return (
    <Link
      aria-label={linkName}
      // Long menus (이디야 500+) render every card for crawlers; the browser
      // skips laying out and painting the ones off screen until scrolled to.
      className="card bg-base-100 shadow-md transition-shadow [contain-intrinsic-size:auto_320px] [content-visibility:auto] hover:shadow-lg"
      key={product._id}
      params={{ shortId: product.shortId }}
      to="/product/$shortId"
    >
      <figure className="">
        <img
          alt=""
          className="aspect-square w-full object-cover"
          fetchPriority={fetchPriority}
          height={300}
          loading={priority ? "eager" : "lazy"}
          src={product.imageUrl || product.externalImageUrl}
          width={300}
        />
      </figure>
      <div className="card-body overflow-hidden p-2 md:p-4">
        {product.cafeName && (
          <p className="text-base-content/60 text-sm">{product.cafeName}</p>
        )}
        {!isActive && (
          <div className="badge badge-soft badge-warning badge-sm">단종</div>
        )}
        <div className="flex items-start justify-between gap-2">
          <h3
            className={`card-title break-keep ${isActive ? "" : "text-base-content/50"}`}
          >
            {product.name}
          </h3>
        </div>
        {variantSummary && (
          <p className="text-base-content/60 text-xs">{variantSummary}</p>
        )}
        {(price || meta) && (
          <div className="tabular-nums">
            {price && (
              <p className="font-semibold text-base text-base-content">
                {price}
              </p>
            )}
            {meta && <p className="text-base-content/70 text-sm">{meta}</p>}
          </div>
        )}
        {showRating && <RatingSummary reviewStats={reviewStats} />}
      </div>
    </Link>
  );
}
