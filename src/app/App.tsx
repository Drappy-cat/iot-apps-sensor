import React from "react";
import { RouterProvider } from "react-router";
import { ThemeProvider } from "next-themes";
import { router } from "./routes";
import { DevPageSwitcher } from "./components/DevPageSwitcher";
import { ViewportProvider } from "./context/ViewportContext";
import { useViewportMetrics } from "./hooks/useViewportMetrics";
import { Monitor } from "lucide-react";
import "../styles/responsive.css";

function AppContent() {
  const { viewportMode, toggleViewportMode, isWeb, isTablet, isSimulatorBezel } = useViewportMetrics();
  const isDev = import.meta.env.DEV;

  const isMobile = viewportMode === "mobile";

  const getContainerMaxWidth = () => {
    if (isMobile) return "430px";
    if (isTablet) return "768px";
    return "100%";
  };

  return (
    <div
      style={{
        minHeight: "100dvh",
        width: "100%",
        background: isSimulatorBezel ? "var(--bg-body)" : "var(--bg-app)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        fontFamily: "'Inter', sans-serif",
        transition: "background 0.3s ease",
        padding: isSimulatorBezel ? "12px 12px 16px" : "0",
        overflowX: "clip",
        boxSizing: "border-box",
      }}
    >
      {/* Device Simulation Banner (Hanya di Mode Dev saat simulasi frame Mobile/Tablet di layar lebar) */}
      {isDev && isSimulatorBezel && (
        <div
          style={{
            width: "100%",
            maxWidth: getContainerMaxWidth(),
            marginBottom: "8px",
            padding: "6px 12px",
            background: "rgba(15, 23, 42, 0.9)",
            borderRadius: "12px",
            color: "#94A3B8",
            fontSize: "11px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "6px",
            boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
            border: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "#10B981",
                display: "inline-block",
                flexShrink: 0,
              }}
            />
            <span style={{ fontWeight: 600, color: "#F1F5F9" }}>
              {isMobile ? "📱 Frame Mobile (430px)" : "📱 Frame Tablet (768px)"}
            </span>
          </div>

          <button
            onClick={toggleViewportMode}
            title="Beralih ke tampilan Web Desktop lebar"
            style={{
              background: "rgba(56, 189, 248, 0.15)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              borderRadius: "6px",
              color: "#38BDF8",
              fontSize: "11px",
              padding: "3px 8px",
              cursor: "pointer",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "4px",
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            <Monitor size={12} /> Buka Web Mode (Full)
          </button>
        </div>
      )}

      {/* Main App Frame Container */}
      <div
        style={{
          width: "100%",
          maxWidth: isSimulatorBezel ? getContainerMaxWidth() : "100%",
          ...(isSimulatorBezel
            ? {
                height: "max(520px, min(860px, calc(100dvh - 68px)))",
                minHeight: "520px",
                transform: "translateZ(0)",
                borderRadius: "24px",
                overflow: "hidden",
                boxShadow: "0px 10px 40px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.06)",
                "--app-min-h": "max(520px, min(860px, calc(100dvh - 68px)))",
              }
            : {
                minHeight: "100dvh",
                borderRadius: "0px",
                overflowX: "clip",
                "--app-min-h": "100dvh",
              }),
          position: "relative",
          background: "var(--bg-app)",
          transition: "max-width 0.3s cubic-bezier(0.4, 0, 0.2, 1), border-radius 0.3s ease",
        } as React.CSSProperties}
      >
        {isSimulatorBezel ? (
          <>
            <div
              id="vigna-app-scroll-container"
              className="vigna-sim-scroll"
              style={{
                width: "100%",
                height: "100%",
                overflowY: "auto",
                overflowX: "hidden",
                position: "relative",
              }}
            >
              <RouterProvider router={router} />
            </div>
            {/* Slot BottomNav permanen di luar container scroll agar selalu stay di bawah frame */}
            <div
              id="allium-bottom-nav-slot"
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                zIndex: 100,
                pointerEvents: "none",
              }}
            />
          </>
        ) : (
          <RouterProvider router={router} />
        )}
      </div>

      {/* Tombol Navigasi Dev di luar frame mobile agar tidak menabrak elemen UI mobile */}
      <DevPageSwitcher />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <ViewportProvider>
        <AppContent />
      </ViewportProvider>
    </ThemeProvider>
  );
}
