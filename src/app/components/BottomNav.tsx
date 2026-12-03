import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useLocation } from "react-router";
import { Home, BarChart2, Cpu, Zap, Settings } from "lucide-react";
import { motion } from "motion/react";
import { hapticLight } from "../services/hapticsService";
import { useViewportMetrics } from "../hooks/useViewportMetrics";
import { prefetchRoute } from "../utils/routePrefetch";

const navItems = [
  { icon: Home, label: "Beranda", path: "/dashboard" },
  { icon: BarChart2, label: "Riwayat", path: "/analytics" },
  { icon: Cpu, label: "Pantauan", path: "/offline" },
  { icon: Zap, label: "Log Valve", path: "/schedule" },
  { icon: Settings, label: "Pengaturan", path: "/settings" },
];

export function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isWeb, isSimulatorBezel, isCompactNav } = useViewportMetrics();
  const [slotEl, setSlotEl] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (isSimulatorBezel) {
      setSlotEl(document.getElementById("allium-bottom-nav-slot"));
    } else {
      setSlotEl(null);
    }
  }, [isSimulatorBezel]);

  const useFloatingDock = isWeb && !isCompactNav;
  const inBezelPortal = Boolean(isSimulatorBezel && slotEl);

  const navContent = (
    <div
      style={{
        position: inBezelPortal ? "relative" : "fixed",
        bottom: inBezelPortal ? "auto" : useFloatingDock ? "16px" : 0,
        left: inBezelPortal ? "auto" : useFloatingDock ? "50%" : 0,
        transform: inBezelPortal ? "none" : useFloatingDock ? "translateX(-50%)" : "none",
        width: inBezelPortal ? "100%" : useFloatingDock ? "calc(100% - 32px)" : "100%",
        maxWidth: inBezelPortal ? "100%" : useFloatingDock ? "640px" : "100%",
        background: "var(--bg-card)",
        border: useFloatingDock ? "1px solid var(--border-subtle)" : "none",
        borderTop: useFloatingDock ? "1px solid var(--border-subtle)" : "1px solid var(--bg-hover)",
        borderRadius: useFloatingDock ? "24px" : 0,
        boxShadow: useFloatingDock ? "0px 12px 36px rgba(0,0,0,0.12), 0 0 0 1px rgba(255,255,255,0.05)" : "0px -2px 12px rgba(0,0,0,0.06)",
        display: "flex",
        justifyContent: "space-around",
        alignItems: "center",
        padding: useFloatingDock
          ? "10px 16px"
          : isSimulatorBezel
          ? "8px 4px 12px"
          : "8px 4px calc(10px + env(safe-area-inset-bottom, 0px))",
        zIndex: 100,
        fontFamily: "'Inter', sans-serif",
        backdropFilter: "blur(12px)",
        transition: "all 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
        boxSizing: "border-box",
        pointerEvents: "auto",
      }}
    >
      {navItems.map(({ icon: Icon, label, path }) => {
        const isActive =
          location.pathname === path ||
          (path === "/schedule" && location.pathname === "/valve-log");
        return (
          <motion.button
            key={path}
            whileTap={{ scale: 0.85 }}
            onMouseEnter={() => prefetchRoute(path)}
            onPointerDown={() => prefetchRoute(path)}
            onClick={() => { hapticLight(); navigate(path); }}
            style={{
              display: "flex",
              flexDirection: useFloatingDock ? "row" : "column",
              alignItems: "center",
              justifyContent: "center",
              flex: useFloatingDock ? "0 1 auto" : "1 1 0",
              minWidth: 0,
              gap: useFloatingDock ? "8px" : "3px",
              background: useFloatingDock && isActive ? "rgba(59, 130, 246, 0.1)" : "none",
              border: "none",
              cursor: "pointer",
              padding: useFloatingDock ? "6px 14px" : "4px 2px",
              borderRadius: useFloatingDock ? "12px" : "0",
              position: "relative",
              transition: "background 0.2s ease",
            }}
          >
            <motion.div
              animate={{
                color: isActive ? "#3B82F6" : "var(--icon-muted)",
                y: useFloatingDock ? 0 : isActive ? -3 : 0,
                scale: isActive ? 1.12 : 1,
              }}
              transition={{
                type: "spring",
                stiffness: 400,
                damping: 15,
              }}
            >
              <Icon size={useFloatingDock ? 20 : 21} strokeWidth={isActive ? 2.5 : 1.8} />
            </motion.div>
            
            <motion.span
              animate={{
                color: isActive ? "#3B82F6" : "var(--icon-muted)",
                opacity: isActive ? 1 : 0.8,
              }}
              transition={{ duration: 0.3 }}
              style={{
                fontSize: useFloatingDock ? "13px" : "clamp(10px, 2.7vw, 11px)",
                fontWeight: isActive ? 600 : 400,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: "100%",
              }}
            >
              {label}
            </motion.span>
          </motion.button>
        );
      })}
    </div>
  );

  if (inBezelPortal && slotEl) {
    return createPortal(navContent, slotEl);
  }

  return navContent;
}
