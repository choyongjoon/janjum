import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AuthWrapper } from "~/components/auth/AuthWrapper";
import { LoadingSpinner } from "~/components/auth/LoadingSpinner";
import { UserProfile } from "~/components/profile/UserProfile";
import { seo } from "~/utils/seo";
import { api } from "../../convex/_generated/api";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: seo({ title: "내 프로필 | 잔점", noindex: true }),
  }),
  component: AuthenticatedProfilePage,
});

function AuthenticatedProfilePage() {
  return (
    <AuthWrapper>
      <ProfilePage />
    </AuthWrapper>
  );
}

function ProfilePage() {
  const { data: currentUser } = useQuery(convexQuery(api.users.current, {}));

  // Until the user arrives, the stats and reviews queries can't start, and the
  // page said "통계를 불러올 수 없습니다" and "아직 작성한 후기가 없습니다".
  if (currentUser === undefined) {
    return <LoadingSpinner />;
  }

  // Signed in to Clerk, but the Convex user isn't created yet (the Clerk
  // webhook makes it) or creating it failed.
  if (currentUser === null) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="text-center">
          <p className="mb-2 font-semibold">계정 정보를 불러오지 못했습니다.</p>
          <p className="text-base-content/70 text-sm">
            방금 가입했다면 잠시 후 새로고침해 주세요.
          </p>
        </div>
      </div>
    );
  }

  return <UserProfile isCurrentUser user={currentUser} />;
}
