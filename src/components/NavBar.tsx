import { Link, useLocation } from "@tanstack/react-router";
import { Authenticated, Unauthenticated } from "convex/react";
import { useState } from "react";
import { SignInModal } from "./auth/SignInModal";
import { BookmarkIcon } from "./icons/BookmarkIcon";
import { SearchIcon } from "./icons/SearchIcon";
import { UserIcon } from "./icons/UserIcon";

const HEADER_LINKS = [
  { to: "/ranking", label: "순위" },
  { to: "/new", label: "신상품" },
  { to: "/events", label: "이벤트" },
] as const;

export function NavBar() {
  const [showSignIn, setShowSignIn] = useState(false);

  const isBlog = useLocation().pathname.startsWith("/blog");

  return (
    <div
      className="navbar bg-primary text-primary-content shadow-sm"
      data-theme={isBlog ? "wireframe" : ""}
    >
      <div className="navbar-start">
        {/* Phones get the same links from the bottom tabs. */}
        <nav aria-label="주요 메뉴" className="hidden gap-1 md:flex">
          {HEADER_LINKS.map((link) => (
            <Link
              activeProps={{
                "aria-current": "page",
                className: "bg-primary-content/20",
              }}
              className="btn btn-ghost btn-sm"
              key={link.to}
              to={link.to}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="navbar-center">
        <Link className="btn btn-ghost font-sunflower text-xl" to="/">
          잔점
        </Link>
      </div>
      <div className="navbar-end">
        <Link
          aria-label="검색"
          className="btn btn-ghost btn-circle"
          to="/search"
        >
          <SearchIcon />
        </Link>
        <Authenticated>
          <Link
            aria-label="내 프로필"
            className="btn btn-ghost btn-circle ml-2"
            to="/profile"
          >
            <BookmarkIcon />
          </Link>
        </Authenticated>
        <Unauthenticated>
          <button
            aria-label="로그인"
            className="btn btn-ghost btn-circle"
            onClick={() => setShowSignIn(true)}
            type="button"
          >
            <UserIcon />
          </button>
        </Unauthenticated>

        <SignInModal isOpen={showSignIn} onClose={() => setShowSignIn(false)} />
      </div>
    </div>
  );
}
