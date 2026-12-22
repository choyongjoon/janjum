/// <reference types="vite/client" />

import { ClerkProvider, useAuth } from "@clerk/tanstack-react-start";
import { auth as clerkAuth } from "@clerk/tanstack-react-start/server";
import type { ConvexQueryClient } from "@convex-dev/react-query";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useRouteContext,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type * as React from "react";
import { lazy, Suspense } from "react";
import { LazyPostHogProvider } from "~/components/analytics/LazyPostHogProvider";

const TanStackRouterDevtools = import.meta.env.DEV
  ? lazy(() =>
      import("@tanstack/react-router-devtools").then((res) => ({
        default: res.TanStackRouterDevtools,
      }))
    )
  : () => null;

import { NewUserRedirect } from "~/components/auth/NewUserRedirect";
import { BottomTabBar } from "~/components/BottomTabBar";
import { DefaultCatchBoundary } from "~/components/DefaultCatchBoundary.js";
import { Footer } from "~/components/Footer";
import { NavBar } from "~/components/NavBar";
import { NotFound } from "~/components/NotFound.js";
import { usePostHogIdentify } from "~/hooks/usePostHogIdentify";
import appCss from "~/styles/app.css?url";
import { seo } from "~/utils/seo";

// POST, not GET: Vercel's firewall (the previous host) denied GET /_serverFn/* requests that carry
// a `payload` query param, which broke every client-side navigation.
const fetchClerkAuth = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const auth = await clerkAuth();

    // If user is not authenticated, return null values
    if (!auth.userId) {
      return {
        userId: null,
        token: null,
      };
    }

    const token = await auth.getToken({ template: "convex" });

    return {
      userId: auth.userId,
      token,
    };
  } catch (_error) {
    // Handle session not found errors (e.g., after logout)
    return {
      userId: null,
      token: null,
    };
  }
});

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
  convexClient: ConvexReactClient;
  convexQueryClient: ConvexQueryClient;
}>()({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        // viewport-fit=cover makes env(safe-area-inset-bottom) work, so the
        // bottom tabs clear the iPhone home indicator.
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      ...seo({
        title: "잔점 | 카페 음료 모든 것을 한곳에!",
        description: "카페 음료 모든 것을 한곳에!",
      }),
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // Preconnect to Google Fonts for faster loading
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      // Font stylesheets linked directly (not via CSS @import) so the browser
      // discovers them in parallel with app.css instead of after it.
      // All five Noto Sans KR weights are in use (300–700).
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;600;700&display=swap",
      },
      // Sunflower is only used for the "잔점" logo text, so subset to those glyphs.
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Sunflower:wght@300&text=%EC%9E%94%EC%A0%90&display=swap",
      },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "32x32",
        href: "/favicon-32x32.png",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "16x16",
        href: "/favicon-16x16.png",
      },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "icon", href: "/favicon.ico" },
    ],
  }),
  beforeLoad: async (ctx) => {
    // The token is only needed during SSR, to authenticate server-side Convex
    // queries. In the browser, ConvexProviderWithClerk supplies it, so skip the
    // server round trip that would otherwise delay every client navigation.
    if (typeof document !== "undefined") {
      return { userId: null, token: null };
    }

    // Don't let an auth lookup failure take down the whole page; fall back to
    // signed-out and let ClerkProvider resolve the session on the client.
    const { userId, token } = await fetchClerkAuth().catch(() => ({
      userId: null,
      token: null,
    }));

    // During SSR only (the only time serverHttpClient exists),
    // set the Clerk auth token to make HTTP queries with.
    if (token) {
      ctx.context.convexQueryClient.serverHttpClient?.setAuth(token);
    }

    return {
      userId,
      token,
    };
  },
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  component: RootComponent,
});

function RootComponent() {
  const context = useRouteContext({ from: Route.id });
  return (
    <LazyPostHogProvider>
      {/* prefetchUI={false}: skip loading Clerk UI bundles (the app only uses Clerk
          hooks and control components, never the prebuilt UI) */}
      <ClerkProvider prefetchUI={false}>
        <ConvexProviderWithClerk
          client={context.convexClient}
          useAuth={useAuth}
        >
          <PostHogUserIdentifier />
          <RootDocument>
            <Outlet />
          </RootDocument>
        </ConvexProviderWithClerk>
      </ClerkProvider>
    </LazyPostHogProvider>
  );
}

/**
 * Component that handles PostHog user identification
 * Must be inside PostHog and Clerk providers
 */
function PostHogUserIdentifier() {
  usePostHogIdentify();
  return null;
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <NavBar />
        <main className="flex-1">
          <NewUserRedirect>{children}</NewUserRedirect>
        </main>
        <Footer />
        <BottomTabBar />
        <Suspense>
          <TanStackRouterDevtools position="bottom-right" />
        </Suspense>
        <Scripts />
      </body>
    </html>
  );
}
