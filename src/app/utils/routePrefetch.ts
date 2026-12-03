/**
 * Lightweight on-demand route chunk loaders & prefetcher so tab switches
 * trigger instant, jank-free page transitions without bloats on initial load.
 */

const prefetched = new Set<string>();

export const routeLoaders: Record<string, () => Promise<unknown>> = {
  "/login": () => import("../screens/LoginScreen"),
  "/register": () => import("../screens/RegisterScreen"),
  "/forgot-password": () => import("../screens/ForgotPasswordScreen"),
  "/dashboard": () => import("../screens/DashboardScreen"),
  "/analytics": () => import("../screens/AnalyticsScreen"),
  "/offline": () => import("../screens/OfflineMonitoringScreen"),
  "/schedule": () => import("../screens/ScheduleScreen"),
  "/valve-log": () => import("../screens/ScheduleScreen"),
  "/settings": () => import("../screens/SettingsScreen"),
  "/notifications": () => import("../screens/NotificationScreen"),
};

export function prefetchRoute(path: string): void {
  const loader = routeLoaders[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
}

export function prefetchPrimaryTabs(): void {
  const tabs = ["/dashboard", "/analytics", "/offline", "/schedule", "/settings"];
  tabs.forEach(prefetchRoute);
}
