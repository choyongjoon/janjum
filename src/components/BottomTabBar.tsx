import { Link, useLocation } from "@tanstack/react-router";
import { Authenticated, Unauthenticated } from "convex/react";
import { type ReactNode, useState } from "react";
import { SignInModal } from "./auth/SignInModal";

const icon = (path: string) => (
  <svg
    aria-hidden="true"
    className="h-5 w-5"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2}
    viewBox="0 0 24 24"
  >
    <path d={path} />
  </svg>
);

const ICONS = {
  home: icon("M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"),
  ranking: icon("M6 20V10M12 20V4M18 20v-7"),
  new: icon("M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z"),
  events: icon("M4 7h16v13H4zM4 11h16M8 3v4M16 3v4"),
  reviews: icon("M4 5h16v11H8l-4 4z"),
};

const TABS = [
  { to: "/", label: "홈", icon: ICONS.home, exact: true },
  { to: "/ranking", label: "순위", icon: ICONS.ranking },
  { to: "/new", label: "신상품", icon: ICONS.new },
  { to: "/events", label: "이벤트", icon: ICONS.events },
] as const;

const tabClass = (active: boolean) =>
  `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${
    active ? "text-primary" : "text-base-content/60"
  }`;

function TabContent({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <>
      {children}
      <span>{label}</span>
    </>
  );
}

/**
 * Phone-only tabs fixed to the bottom of the screen, so 순위, 신상품 and
 * 이벤트 are reachable from every page, not only from the home page.
 */
export function BottomTabBar() {
  const pathname = useLocation().pathname;
  const [showSignIn, setShowSignIn] = useState(false);
  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <nav
      aria-label="주요 메뉴"
      className="fixed inset-x-0 bottom-0 z-30 border-base-300 border-t bg-base-100 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {TABS.map((tab) => {
          const active = isActive(tab.to, "exact" in tab && tab.exact);
          return (
            <li className="flex flex-1" key={tab.to}>
              <Link
                aria-current={active ? "page" : undefined}
                className={tabClass(active)}
                to={tab.to}
              >
                <TabContent label={tab.label}>{tab.icon}</TabContent>
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <Authenticated>
            <Link
              aria-current={isActive("/profile") ? "page" : undefined}
              className={tabClass(isActive("/profile"))}
              to="/profile"
            >
              <TabContent label="내 후기">{ICONS.reviews}</TabContent>
            </Link>
          </Authenticated>
          <Unauthenticated>
            <button
              className={tabClass(false)}
              onClick={() => setShowSignIn(true)}
              type="button"
            >
              <TabContent label="내 후기">{ICONS.reviews}</TabContent>
            </button>
          </Unauthenticated>
        </li>
      </ul>
      <SignInModal isOpen={showSignIn} onClose={() => setShowSignIn(false)} />
    </nav>
  );
}
