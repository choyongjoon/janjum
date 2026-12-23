import { RATING_TEXTS, RATING_VALUES } from "shared/ratings";

interface RatingStarsProps {
  onRatingChange?: (rating: number) => void;
  rating: number;
  readonly?: boolean;
  showLabel?: boolean;
  size?: "sm" | "md" | "lg";
}

export function RatingButtonGroup({
  rating,
  onRatingChange,
}: RatingStarsProps) {
  return (
    // Seven equal columns across the form, so "강력 추천" fits on a phone
    // instead of overflowing a fixed 40px button.
    <div className="join flex w-full">
      {RATING_VALUES.map((value) => (
        <input
          aria-label={RATING_TEXTS[value]}
          checked={rating === value}
          className={`join-item btn h-auto min-h-11 min-w-0 flex-1 whitespace-normal px-0.5 py-1 text-xs leading-tight sm:text-sm ${
            rating === value ? "btn-primary" : "btn-outline"
          }`}
          key={value}
          name="review-rating"
          onChange={() => onRatingChange?.(value)}
          type="radio"
        />
      ))}
    </div>
  );
}
