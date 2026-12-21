import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AuthWrapper } from "~/components/auth/AuthWrapper";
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

  return <UserProfile isCurrentUser user={currentUser} />;
}
