import { convexQuery } from "@convex-dev/react-query";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type { Id } from "convex/_generated/dataModel";
import type { Nutritions } from "shared/nutritions";
import { NutritionInfoSection } from "~/components/NutritionInfoSection";
import { RatingSummary } from "~/components/RatingSummary";
import { staticConvexQuery } from "~/utils/staticConvexQuery";
import { api } from "../../convex/_generated/api";
import { BackLink } from "../components/BackLink";
import { ExternalLinkIcon } from "../components/icons/ExternalLinkIcon";
import { JsonLd } from "../components/JsonLd";
import { ReviewSection } from "../components/reviews/ReviewSection";
import {
  productFamilyQuery,
  VariantSelector,
} from "../components/VariantSelector";
import { canonicalLink, DEFAULT_OG_IMAGE, seo } from "../utils/seo";
import {
  productDescription,
  productDisplayName,
  productTitle,
} from "../utils/seoDescriptions";
import { productJsonLd } from "../utils/structuredData";

// Same-name variants (HOT/ICE, sizes) get their label in titles and text.
const withDisplayName = <T extends { name: string; variantLabel?: string }>(
  product: T
): T => ({ ...product, name: productDisplayName(product) });

const canonicalShortId = (
  product: { shortId: string; canonicalShortId?: string } | null | undefined
) => product?.canonicalShortId ?? product?.shortId;

export const Route = createFileRoute("/product/$shortId")({
  component: ProductPage,
  loader: async (opts) => {
    const product = await opts.context.queryClient.ensureQueryData(
      staticConvexQuery(api.products.getByShortId, {
        shortId: opts.params.shortId,
      })
    );
    if (!product) {
      throw notFound();
    }
    const [cafe] = await Promise.all([
      opts.context.queryClient.ensureQueryData(
        staticConvexQuery(api.cafes.getById, { cafeId: product.cafeId })
      ),
      // In the server-rendered HTML so crawlers find every variant's page.
      opts.context.queryClient.ensureQueryData(productFamilyQuery(product._id)),
    ]);
    return { product, cafe };
  },
  head: ({ loaderData }) => ({
    meta: [
      ...seo({
        title: productTitle(
          loaderData?.product ? productDisplayName(loaderData.product) : "상품",
          loaderData?.cafe?.name,
          loaderData?.product ?? undefined
        ),
        description: loaderData?.product
          ? productDescription(
              withDisplayName(loaderData.product),
              loaderData.cafe?.name
            )
          : undefined,
        image:
          loaderData?.product?.imageUrl ||
          loaderData?.product?.externalImageUrl ||
          DEFAULT_OG_IMAGE,
        path: `/product/${canonicalShortId(loaderData?.product)}`,
      }),
    ],
    // A discontinued duplicate of an active drink points at the active page.
    links: loaderData?.product
      ? canonicalLink(`/product/${canonicalShortId(loaderData.product)}`)
      : [],
  }),
  notFoundComponent: () => <ProductNotFound />,
});

/** The price with the cup size beside it, so the price can be judged at once. */
function ProductPrice({
  price,
  nutritions,
}: {
  price?: number;
  nutritions?: Nutritions;
}) {
  const size =
    nutritions?.servingSize && nutritions.servingSize > 0
      ? `${nutritions.servingSize.toLocaleString("ko-KR")}${nutritions.servingSizeUnit ?? ""}`
      : undefined;
  const sizeText = size && (
    <span className="ml-2 font-normal text-base-content/60 text-sm">
      {size}
    </span>
  );

  if (typeof price !== "number" || price <= 0) {
    return (
      <p className="mt-3 text-base-content/50 text-sm">
        가격 정보 없음{sizeText}
      </p>
    );
  }

  return (
    <p className="mt-3 font-semibold text-base-content text-xl tabular-nums">
      {price.toLocaleString("ko-KR")}
      <span className="ml-0.5 font-normal text-base text-base-content/70">
        원
      </span>
      {sizeText}
    </p>
  );
}

function ProductNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-base-200">
      <div className="text-center">
        <h1 className="mb-4 font-bold text-2xl">상품을 찾을 수 없습니다</h1>
        <Link className="btn btn-primary" to="/">
          홈으로 돌아가기
        </Link>
      </div>
    </div>
  );
}

function ProductPage() {
  const { shortId } = Route.useParams();

  const { data: product } = useSuspenseQuery(
    staticConvexQuery(api.products.getByShortId, {
      shortId,
    })
  );

  const { data: cafe } = useSuspenseQuery(
    staticConvexQuery(api.cafes.getById, {
      cafeId: product?.cafeId as Id<"cafes">,
    })
  );

  // Reviews change between syncs, so they stay out of the CDN-cached HTML:
  // fetched in the browser and kept live through a Convex subscription.
  const { data: reviewStats } = useQuery({
    ...convexQuery(api.reviews.getProductStats, {
      productId: product?._id as Id<"products">,
    }),
    enabled: Boolean(product?._id),
  });

  if (!product) {
    return <ProductNotFound />;
  }

  const { isActive } = product;

  return (
    <div className="min-h-screen bg-base-200">
      <JsonLd data={productJsonLd(withDisplayName(product), cafe)} />
      {/* Product Details */}
      <div className="container mx-auto px-4 py-8">
        {/* Back Link */}
        {cafe && <BackLink to={`/cafe/${cafe.slug}`}>{cafe.name}</BackLink>}
        <div className="grid gap-8 lg:grid-cols-2">
          {/* Product Image */}
          <div className="flex justify-center">
            <div className="w-full max-w-md">
              <img
                alt={product.name}
                className="aspect-square w-full object-cover"
                height={448}
                loading="eager"
                src={product.imageUrl || product.externalImageUrl}
                width={448}
              />
            </div>
          </div>

          {/* Product Information */}
          <div className="space-y-6">
            <div>
              <div className="mb-2 flex items-start justify-between gap-4">
                <h1
                  className={`break-keep font-bold text-3xl ${isActive ? "" : "text-base-content/50"}`}
                >
                  {product.name}
                  {product.variantLabel && (
                    <span className="ml-2 align-middle font-medium text-base-content/60 text-xl">
                      {product.variantLabel}
                    </span>
                  )}
                </h1>
                {!isActive && (
                  <div className="badge badge-soft badge-warning badge-lg shrink-0">
                    단종
                  </div>
                )}
              </div>
              {!isActive &&
                product.canonicalIsActive !== false &&
                product.canonicalShortId &&
                product.canonicalShortId !== product.shortId && (
                  <Link
                    className="link link-primary mb-2 inline-block"
                    params={{ shortId: product.canonicalShortId }}
                    to="/product/$shortId"
                  >
                    현재 판매 중인 메뉴 보기
                  </Link>
                )}
              {product.nameEn && (
                <p className="mb-4 text-base-content/70 text-lg">
                  {product.nameEn}
                </p>
              )}
              <ProductPrice
                nutritions={product.nutritions}
                price={product.price}
              />
              <VariantSelector
                productId={product._id}
                shortId={product.shortId}
              />
              {/* Rating Display */}
              {/* Reviews load in the browser after the cached HTML. While they
                  do (or if the live connection never opens), keep the row's
                  height without a skeleton that could look stuck. */}
              {reviewStats ? (
                <RatingSummary className="mt-4" reviewStats={reviewStats} />
              ) : (
                <div aria-hidden="true" className="mt-4 h-6" />
              )}
            </div>

            {/* Description */}
            {product.description && (
              <p className="whitespace-pre-wrap break-keep text-base-content/80">
                {product.description}
              </p>
            )}

            {/* Nutrition Information Section */}
            <NutritionInfoSection
              nutritions={product.nutritions}
              product={product}
            />

            {/* Product Metadata */}

            <div className="space-y-2 text-right text-sm">
              <div>
                <span className="text-base-content/60">등록일: </span>
                <span className="inline-block w-21">
                  {new Date(product.addedAt).toLocaleDateString("ko-KR")}
                </span>
              </div>
              <div>
                <span className="text-base-content/60">최종 수정일: </span>
                <span className="inline-block w-21">
                  {new Date(product.updatedAt).toLocaleDateString("ko-KR")}
                </span>
              </div>
              {product.removedAt && (
                <div>
                  <span className="text-base-content/60">단종일: </span>
                  <span className="inline-block w-21">
                    {new Date(product.removedAt).toLocaleDateString("ko-KR")}
                  </span>
                </div>
              )}
            </div>

            {/* External Link */}
            {product.externalUrl && (
              <div className="flex gap-4">
                <a
                  className="btn btn-primary btn-block"
                  href={product.externalUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  공식 사이트에서 보기
                  <ExternalLinkIcon />
                  <span className="sr-only">(새 창)</span>
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Reviews Section */}
        <div className="mt-16">
          <div className="divider" />
          <ReviewSection productId={product._id} />
        </div>
      </div>
    </div>
  );
}
