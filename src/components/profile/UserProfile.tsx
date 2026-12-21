import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { api } from "../../../convex/_generated/api";
import { ProfileHeader } from "./ProfileHeader";
import { ProfileReviews } from "./ProfileReviews";
import { ProfileStats } from "./ProfileStats";

/** A user's header, rating stats and reviews (/profile and /user/$handle). */
export function UserProfile({
  user,
  isCurrentUser,
}: {
  user: ComponentProps<typeof ProfileHeader>["user"];
  isCurrentUser: boolean;
}) {
  const userId = user?._id ?? "";

  const {
    data: userReviews = [],
    isLoading: reviewsLoading,
    error: reviewsError,
  } = useQuery({
    ...convexQuery(api.reviews.getUserReviews, { userId }),
    enabled: !!userId,
  });

  const { data: userStats, isLoading: statsLoading } = useQuery({
    ...convexQuery(api.reviews.getUserStats, { userId }),
    enabled: !!userId,
  });

  return (
    <div className="container mx-auto max-w-4xl px-4 py-6">
      <ProfileHeader isCurrentUser={isCurrentUser} user={user} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <ProfileStats isLoading={statsLoading} userStats={userStats} />
        </div>

        <div className="lg:col-span-2">
          <ProfileReviews
            error={reviewsError}
            isCurrentUser={isCurrentUser}
            isLoading={reviewsLoading}
            userReviews={userReviews}
          />
        </div>
      </div>
    </div>
  );
}
