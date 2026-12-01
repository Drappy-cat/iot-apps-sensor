import { useEffect, useState } from "react";
import { useViewport } from "../context/ViewportContext";

/**
 * Shared responsive viewport metrics combining user simulator selection
 * (Mobile / Tablet / Web) with actual browser viewport dimensions.
 */
export function useViewportMetrics() {
  const vp = useViewport();
  const [windowWidth, setWindowWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1024
  );

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isWeb = vp.viewportMode === "web";
  const isTablet = vp.viewportMode === "tablet";
  const isNarrowViewport = windowWidth <= 520;
  const isSimulatorBezel = !isWeb && !isNarrowViewport;
  const isCompactNav = !isWeb || windowWidth <= 680;
  const isCompactScreen = !isWeb || windowWidth <= 640;

  return {
    ...vp,
    windowWidth,
    isWeb,
    isTablet,
    isNarrowViewport,
    isSimulatorBezel,
    isCompactNav,
    isCompactScreen,
  };
}
