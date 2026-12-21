import type { Id } from "convex/_generated/dataModel";
import { showToast } from "../../utils/toast";

export function ShareReviewButton({ reviewId }: { reviewId: Id<"reviews"> }) {
  return (
    <button
      className="btn btn-ghost btn-circle btn-xs"
      onClick={() => {
        const reviewUrl = `${window.location.origin}/review/${reviewId}`;
        navigator.clipboard
          .writeText(reviewUrl)
          .then(() => {
            showToast("후기 링크가 복사되었습니다!", "success");
          })
          .catch(() => {
            showToast("링크 복사에 실패했습니다.", "error");
          });
      }}
      title="후기 링크 복사"
      type="button"
    >
      <svg
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <title>Share review</title>
        <path
          d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.367 2.684 3 3 0 00-5.367-2.684z"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    </button>
  );
}
