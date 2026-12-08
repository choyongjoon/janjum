import type { Nutritions } from "~/../../shared/nutritions";
import type { ProductKindInput } from "~/utils/nutritionLevel";
import { NutritionDialogButton } from "./NutritionDialogButton";
import { NutritionLevels } from "./NutritionLevels";

export interface NutritionInfoSectionProps {
  nutritions?: Nutritions | null;
  product?: ProductKindInput;
}

// Some crawlers store an empty object or only the serving size.
function hasNutrientValues(nutritions: Nutritions | null | undefined) {
  return Object.entries(nutritions ?? {}).some(
    ([key, value]) => key !== "servingSize" && typeof value === "number"
  );
}

export function NutritionInfoSection({
  nutritions,
  product,
}: NutritionInfoSectionProps) {
  if (!(nutritions && hasNutrientValues(nutritions))) {
    return (
      <div className="max-w-sm space-y-1">
        <h2 className="font-medium text-base text-base-content/80">
          영양 정보
        </h2>
        <p className="text-base-content/60 text-sm">
          공식 사이트에 영양 정보가 공개되지 않은 메뉴예요.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-sm space-y-2">
      <div className="flex justify-between">
        <h2 className="font-medium text-base text-base-content/80">
          영양 정보
        </h2>
        <NutritionDialogButton nutritions={nutritions} />
      </div>
      {/* Progress visualization */}
      <NutritionLevels nutritions={nutritions} product={product} />
    </div>
  );
}
