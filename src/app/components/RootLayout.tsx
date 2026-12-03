import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { BottomNav } from "./BottomNav";
import { prefetchPrimaryTabs } from "../utils/routePrefetch";

const TAB_ROUTES = new Set([
  "/dashboard",
  "/analytics",
  "/offline",
  "/schedule",
  "/valve-log",
  "/settings",
]);

function RouteLoadingFallback() {
  return (
    <div
      style={{
        minHeight: "var(--app-min-h, 100dvh)",
        background: "var(--bg-app)",
        position: "relative",
      }}
    >
      <div className="allium-route-bar" />
    </div>
  );
}

/**
 * Persistent shell hosting lightweight GPU-composited route transitions
 * and keeping BottomNav pinned cleanly outside scrollable page content.
 */
export function RootLayout() {
  const location = useLocation();
  const normalizedPath =
    location.pathname.length > 1 && location.pathname.endsWith("/")
      ? location.pathname.slice(0, -1)
      : location.pathname;

  const showBottomNav = TAB_ROUTES.has(normalizedPath);
  const fromAuthTransition = Boolean((location.state as any)?.fromAuthTransition);
  const disableEnterAnimation = normalizedPath === "/" || fromAuthTransition;

  // Reset active scroll container cleanly on page change
  useEffect(() => {
    const simScroll = document.getElementById("vigna-app-scroll-container");
    if (simScroll) {
      simScroll.scrollTop = 0;
    } else if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [normalizedPath]);

  // Warm up primary navbar chunks once user lands inside the main app
  useEffect(() => {
    if (!showBottomNav) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (win.requestIdleCallback) {
      const id = win.requestIdleCallback(() => prefetchPrimaryTabs(), { timeout: 1500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = setTimeout(prefetchPrimaryTabs, 900);
    return () => clearTimeout(timer);
  }, [showBottomNav]);

  return (
    <>
      <Suspense fallback={<RouteLoadingFallback />}>
        <div
          key={normalizedPath}
          className={disableEnterAnimation ? undefined : "allium-page-enter"}
          style={{ minHeight: "var(--app-min-h, 100dvh)" }}
        >
          <Outlet />
        </div>
      </Suspense>

      {showBottomNav && <BottomNav />}
    </>
  );
}
