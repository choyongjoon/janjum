import { SignOutButton } from "@clerk/tanstack-react-start";
import { Link } from "@tanstack/react-router";

interface User {
  _id: string;
  handle: string;
  imageUrl?: string;
  name: string;
}

interface ProfileHeaderProps {
  isCurrentUser?: boolean;
  user?: User | null;
}

export function ProfileHeader({
  user,
  isCurrentUser = false,
}: ProfileHeaderProps) {
  if (!user) {
    return null;
  }

  return (
    <div className="card mb-6 bg-base-100 shadow-md">
      <div className="card-body">
        <div className="flex flex-wrap items-center gap-4">
          {user.imageUrl && (
            <div className="avatar">
              <div className="h-16 w-16 rounded-full">
                <img
                  alt={user.name || "프로필"}
                  className="h-full w-full object-cover"
                  height={64}
                  src={user.imageUrl}
                  width={64}
                />
              </div>
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-bold text-2xl">
              {user.name || "사용자"}
            </h1>
            <p className="text-base-content/60 text-sm">@{user.handle}</p>
          </div>
          {isCurrentUser && (
            <div className="flex w-full gap-2 sm:w-auto">
              <Link
                className="btn btn-outline btn-sm flex-1 sm:flex-none"
                to="/settings"
              >
                프로필 수정
              </Link>
              <SignOutButton>
                <button
                  className="btn btn-ghost btn-sm flex-1 sm:flex-none"
                  type="button"
                >
                  로그아웃
                </button>
              </SignOutButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
