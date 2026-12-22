import type { Doc } from "convex/_generated/dataModel";

function CafeHeader({
  cafe,
  numProducts,
}: {
  cafe: Doc<"cafes"> & { imageUrl?: string };
  numProducts: number | undefined;
}) {
  return (
    <div className="bg-primary py-4 text-primary-content md:py-8">
      <div className="container mx-auto px-4">
        <div className="flex items-center gap-4 md:gap-6">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-content/20 md:h-20 md:w-20">
            <img
              alt={cafe.name}
              className="aspect-square w-full object-cover"
              height={80}
              loading="lazy"
              src={cafe.imageUrl}
              width={80}
            />
          </div>
          <div>
            <h1 className="break-keep font-bold text-2xl md:text-4xl">
              {cafe?.name}
            </h1>
            <p className="mt-1 text-sm opacity-90 md:mt-2 md:text-lg">
              {numProducts === undefined
                ? "로딩 중..."
                : `${numProducts}개의 상품`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CafeHeader;
