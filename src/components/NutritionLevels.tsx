import type { Nutritions } from "~/../../shared/nutritions";
import {
  getNutritionLevels,
  type ProductKindInput,
} from "~/utils/nutritionLevel";

export interface NutritionLevelsProps {
  nutritions?: Nutritions | null;
  product?: ProductKindInput;
}

// Literal class names so Tailwind's source scan generates them
// (a `progress-${color}` template would be dropped from the bundle)
const progressColorClasses: Record<string, string> = {
  success: "progress-success",
  warning: "progress-warning",
  error: "progress-error",
  neutral: "progress-neutral",
};

// Convert nutrition level to progress percentage
function levelTextToProgressValue(levelText: string): number {
  switch (levelText) {
    case "거의 없음":
      return 5;
    case "적음":
      return 35;
    case "보통":
      return 65;
    case "많음":
      return 95;
    default:
      return 0;
  }
}

const numberFormat = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 1,
});

function formatAmount(value: number | undefined, unit: string | undefined) {
  if (value === undefined) {
    return "";
  }
  return `${numberFormat.format(value)}${unit ?? ""}`;
}

export function NutritionLevels({ nutritions, product }: NutritionLevelsProps) {
  if (!nutritions) {
    return null;
  }

  const { basis, levels } = getNutritionLevels(nutritions, product);

  const nutritionItems = [
    {
      key: "calories",
      label: "칼로리",
      level: levels.calories,
      amount: formatAmount(
        nutritions.calories,
        nutritions.caloriesUnit || "kcal"
      ),
    },
    {
      key: "carbohydrates",
      label: "탄수화물",
      level: levels.carbohydrates,
      amount: formatAmount(
        nutritions.carbohydrates,
        nutritions.carbohydratesUnit || "g"
      ),
    },
    {
      key: "sugar",
      label: "당류",
      level: levels.sugar,
      amount: formatAmount(nutritions.sugar, nutritions.sugarUnit || "g"),
    },
    {
      key: "saturatedFat",
      label: "포화지방",
      level: levels.saturatedFat,
      amount: formatAmount(
        nutritions.saturatedFat,
        nutritions.saturatedFatUnit || "g"
      ),
    },
    {
      key: "caffeine",
      label: "카페인",
      level: levels.caffeine,
      amount: formatAmount(
        nutritions.caffeine,
        nutritions.caffeineUnit || "mg"
      ),
    },
  ];

  return (
    <div className="space-y-2">
      {nutritionItems.flatMap(({ key, label, level, amount }) => {
        if (!level) {
          return [];
        }

        const progressValue = levelTextToProgressValue(level.text);
        const progressColorClass = progressColorClasses[level.color] ?? "";

        return (
          <div className="flex items-center gap-2 text-sm" key={key}>
            <div className="w-16 shrink-0 text-right text-base-content/70">
              {label}
            </div>
            <progress
              aria-label={`${label} ${level.text}`}
              className={`progress min-w-12 flex-1 ${progressColorClass}`}
              max="100"
              value={progressValue}
            />
            <div className="w-14 shrink-0 text-base-content/60">
              {level.text}
            </div>
            <div className="w-20 shrink-0 text-right font-medium tabular-nums">
              {amount}
            </div>
          </div>
        );
      })}
      {basis === "serving" && (
        <p className="text-base-content/60 text-xs">
          많고 적음은 1회 제공량 기준이에요.
          {levels.caffeine && " 카페인 막대는 좋고 나쁨 없이 양만 보여 줘요."}
        </p>
      )}
      {basis === "per100g" && (
        <p className="text-base-content/60 text-xs">
          수치는 전체 {formatAmount(nutritions.servingSize, "g")} 기준, 많고
          적음은 100g당 기준이에요.
        </p>
      )}
    </div>
  );
}
