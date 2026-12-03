import { useState, useEffect, lazy, Suspense } from "react";
import { useNavigate, useLocation } from "react-router";
import {
  Bell,
  Droplets,
  Sprout,
  Activity,
  Wifi,
  Sparkles,
  RefreshCw,
  Camera,
  Waves,
  Usb,
  ChevronRight,
  Thermometer,
  Zap,
  FlaskConical,
  Layers,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import logoImg from "../../assets/logo.png";
import { BottomNav } from "../components/BottomNav";
import { getActiveUser } from "../utils/authHelper";
import { useSensorData } from "../hooks/useSensorData";
import { hapticMedium, hapticSuccess, hapticWarning } from "../services/hapticsService";
import { evaluateSensorAlerts } from "../services/localNotificationService";

const FieldCameraCard = lazy(() =>
  import("../components/FieldCameraCard").then((m) => ({ default: m.FieldCameraCard }))
);

export function DashboardScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state as { fromAuthTransition?: boolean; welcomeName?: string } | null) || null;
  const fromAuthTransition = Boolean(navState?.fromAuthTransition);

  const activeUser = getActiveUser();
  const [toastMessage, setToastMessage] = useState<string | null>(() =>
    fromAuthTransition
      ? `Selamat datang, ${navState?.welcomeName || activeUser.namaLengkap}!`
      : null
  );
  // Tunda render komponen kamera berat 1 frame agar animasi transisi masuk ke Dashboard selalu 60fps & ringan
  const [mountCameraCard, setMountCameraCard] = useState<boolean>(() => !fromAuthTransition);
  const [showEntryCurtain, setShowEntryCurtain] = useState<boolean>(fromAuthTransition);

  useEffect(() => {
    if (mountCameraCard) return;
    const t = setTimeout(() => setMountCameraCard(true), 160);
    return () => clearTimeout(t);
  }, [mountCameraCard]);

  useEffect(() => {
    if (!showEntryCurtain) return;
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    const t = setTimeout(() => setShowEntryCurtain(false), 400);
    return () => clearTimeout(t);
  }, [showEntryCurtain]);

  const {
    sensorData,
    analysis,
    connectionStatus,
    setpoint,
    setSetpoint,
    irrigationOn,
    fertilizerOn,
    toggleIrrigation,
    toggleFertilizer,
    sensorMode,
    updateSensorMode,
  } = useSensorData();

  const decrement = () => {
    hapticMedium();
    setSetpoint((p) => Math.max(20, p - 5));
  };
  const increment = () => {
    hapticMedium();
    setSetpoint((p) => Math.min(95, p + 5));
  };

  const handleBlockedAction = () => {
    hapticWarning();
    setToastMessage("Akses Ditolak: Peran Viewer hanya dapat memantau data.");
  };

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Evaluate critical soil alerts whenever sensor data changes
  useEffect(() => {
    evaluateSensorAlerts(sensorData);
  }, [sensorData]);

  // Format today's date in Indonesian
  const todayStr = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

  return (
    <motion.div
      initial={fromAuthTransition ? { opacity: 0, y: 12 } : { opacity: 0.96 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      style={{
        minHeight: "var(--app-min-h, 100dvh)",
        background: "var(--bg-app)",
        fontFamily: "'Inter', sans-serif",
        paddingBottom: "calc(88px + env(safe-area-inset-bottom, 0px))",
        position: "relative",
        overflowX: "clip",
        willChange: "opacity, transform",
      }}
    >
      {/* Tirai transisi mulus lanjutan dari Login / QR Scan (mengikuti frame Mobile/Tablet/Web) */}
      {showEntryCurtain && (
        <motion.div
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(155deg, #064E3B 0%, #065F46 40%, #047857 75%, #10B981 100%)",
            zIndex: 9998,
            pointerEvents: "none",
            willChange: "opacity",
          }}
        />
      )}
      {/* Top App Bar */}
      <div
        className="vigna-topbar"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          padding: "16px 16px 14px",
          background: "var(--bg-card)",
          boxShadow: "var(--glow-card)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px 10px", flexWrap: "wrap", minWidth: 0, flex: "1 1 0" }}>
          <img
            src={logoImg}
            alt="ALLIUM SMART"
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "50%",
              border: "2px solid #22C55E",
              boxShadow: "0 2px 8px rgba(34, 197, 94, 0.3)",
              objectFit: "cover",
              flexShrink: 0,
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <span style={{ fontSize: "clamp(16px, 4.4vw, 18px)", fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.4px", lineHeight: 1.15 }}>
              ALLIUM SMART
            </span>
            <span style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 500 }}>
              Beranda Pemantauan
            </span>
          </div>
          {activeUser.role !== "admin" && (
            <span
              style={{
                background: activeUser.role === "operator" ? "#DCFCE7" : "#FEE2E2",
                color: activeUser.role === "operator" ? "#16A34A" : "#EF4444",
                fontSize: "10.5px",
                fontWeight: 700,
                padding: "2px 7px",
                borderRadius: "6px",
                textTransform: "uppercase",
                flexShrink: 0,
              }}
            >
              Mode {activeUser.role}
            </span>
          )}

          {/* Connection status pill */}
          <span
            onClick={() => navigate("/settings")}
            title="Klik untuk konfigurasi Firebase"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "5px",
              padding: "2px 8px",
              borderRadius: "12px",
              fontSize: "10.5px",
              fontWeight: 600,
              cursor: "pointer",
              flexShrink: 0,
              whiteSpace: "nowrap",
              background:
                connectionStatus === "live"
                  ? "rgba(34, 197, 94, 0.15)"
                  : connectionStatus === "demo"
                  ? "rgba(245, 158, 11, 0.15)"
                  : "rgba(239, 68, 68, 0.15)",
              color:
                connectionStatus === "live"
                  ? "#16A34A"
                  : connectionStatus === "demo"
                  ? "#D97706"
                  : "#DC2626",
            }}
          >
            <span
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                background:
                  connectionStatus === "live"
                    ? "#22C55E"
                    : connectionStatus === "demo"
                    ? "#F59E0B"
                    : "#EF4444",
              }}
            />
            {connectionStatus === "live"
              ? "Firebase Live"
              : connectionStatus === "demo"
              ? "Mode Demo"
              : "Offline"}
          </span>
        </div>

        <button
          onClick={() => navigate("/notifications")}
          style={{
            background: "var(--bg-hover)",
            border: "none",
            borderRadius: "12px",
            width: "40px",
            height: "40px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            position: "relative",
            flexShrink: 0,
          }}
        >
          <Bell size={20} color="var(--text-primary)" strokeWidth={1.8} />
          <span
            style={{
              position: "absolute",
              top: "8px",
              right: "8px",
              width: "8px",
              height: "8px",
              background: "#F97316",
              borderRadius: "50%",
              border: "2px solid white",
            }}
          />
        </button>
      </div>

      <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: "14px" }}>
        {/* Offline USB Serial Monitoring Shortcut Banner */}
        <motion.div
          whileTap={{ scale: 0.98 }}
          onClick={() => navigate("/offline")}
          style={{
            background: "var(--bg-card)",
            borderRadius: "16px",
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: "var(--glow-card)",
            border: "1px solid var(--border-subtle)",
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "rgba(59, 130, 246, 0.12)",
                color: "#2563EB",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Usb size={18} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-heading)" }}>
                  Monitoring Offline USB
                </span>
                <span
                  style={{
                    fontSize: "9px",
                    fontWeight: 700,
                    padding: "1px 5px",
                    borderRadius: "4px",
                    background: "#DCFCE7",
                    color: "#16A34A",
                  }}
                >
                  NEW
                </span>
              </div>
              <p style={{ fontSize: "11px", color: "var(--text-muted)", margin: "1px 0 0" }}>
                Baca sensor via kabel USB tanpa koneksi internet
              </p>
            </div>
          </div>
          <ChevronRight size={18} color="var(--text-muted)" />
        </motion.div>

        {/* Hero Card - Real-time Soil Moisture & Condition */}
        <div
          className="no-invert"
          style={{
            background: "linear-gradient(135deg, #1D4ED8 0%, #3B82F6 60%, #60A5FA 100%)",
            borderRadius: "24px",
            padding: "24px 20px 20px",
            color: "white",
            position: "relative",
            overflow: "hidden",
            boxShadow: "var(--glow-primary)",
          }}
        >
          {/* Background decoration */}
          <div
            style={{
              position: "absolute",
              top: "-20px",
              right: "-20px",
              width: "130px",
              height: "130px",
              background: "rgba(255,255,255,0.08)",
              borderRadius: "50%",
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: "-40px",
              left: "-30px",
              width: "160px",
              height: "160px",
              background: "rgba(255,255,255,0.05)",
              borderRadius: "50%",
            }}
          />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p style={{ fontSize: "13px", fontWeight: 400, opacity: 0.85, marginBottom: "4px" }}>
                Kelembaban Tanah (Real-time)
              </p>
              <div style={{ display: "flex", alignItems: "flex-start", gap: "4px" }}>
                <span style={{ fontSize: "clamp(42px, 13vw, 62px)", fontWeight: 800, lineHeight: 1, letterSpacing: "-2px" }}>
                  {sensorData.moisture.toFixed(1)}
                </span>
                <span style={{ fontSize: "clamp(20px, 6vw, 28px)", fontWeight: 600, marginTop: "6px", opacity: 0.9 }}>%</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "6px", flexWrap: "wrap" }}>
                <Activity size={15} style={{ opacity: 0.85, flexShrink: 0 }} />
                <span style={{ fontSize: "clamp(12px, 3.4vw, 14px)", fontWeight: 500, opacity: 0.9 }}>
                  Tingkat Keasaman: pH {sensorData.ph.toFixed(1)} ({analysis.phStatus})
                </span>
              </div>
            </div>

            {/* Soil / Plant Health Animated Icon */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", marginTop: "4px", flexShrink: 0 }}>
              <div
                style={{
                  background: "rgba(255,255,255,0.15)",
                  borderRadius: "20px",
                  padding: "clamp(10px, 3.2vw, 16px)",
                  backdropFilter: "blur(4px)",
                }}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={analysis.moistureStatus}
                    initial={{ opacity: 0, scale: 0.5, rotate: -20 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={{ opacity: 0, scale: 0.5, rotate: 20 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                  >
                    {analysis.moistureStatus === "OPTIMAL" && (
                      <Sprout size={36} color="white" strokeWidth={1.8} />
                    )}
                    {analysis.moistureStatus === "KERING" && (
                      <Droplets size={36} color="#FDE047" strokeWidth={1.8} />
                    )}
                    {analysis.moistureStatus === "BASAH" && (
                      <Waves size={36} color="#BAE6FD" strokeWidth={1.8} />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Bottom Row */}
          <div style={{ marginTop: "16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", gap: "8px", minWidth: 0 }}>
              <span
                style={{
                  background: "rgba(255,255,255,0.15)",
                  borderRadius: "8px",
                  padding: "4px 10px",
                  fontSize: "12px",
                  fontWeight: 400,
                  opacity: 0.85,
                }}
              >
                {todayStr}
              </span>
            </div>
            <span
              style={{
                background: analysis.fertilityScore >= 75 ? "#22C55E" : "#F97316",
                color: "white",
                borderRadius: "20px",
                padding: "5px 14px",
                fontSize: "12px",
                fontWeight: 700,
                flexShrink: 0,
                boxShadow: analysis.fertilityScore >= 75 ? "var(--glow-success)" : "var(--glow-warning)",
              }}
            >
              {analysis.fertilityScore >= 75 ? "✓ Kondisi Stabil" : "⚠ Perlu Perhatian"}
            </span>
          </div>
        </div>

        {/* AI Soil Intelligence Card (Replaces Fuzzy Logic) */}
        <div
          style={{
            background: "var(--bg-ai-card)",
            borderRadius: "16px",
            padding: "18px",
            border: "1px solid var(--border-ai-card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
            <div
              className="no-invert"
              style={{
                background: "#3B82F6",
                borderRadius: "8px",
                width: "28px",
                height: "28px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <span style={{ color: "white", fontSize: "13px", fontWeight: 800 }}>AI</span>
            </div>
            <span style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-ai-title)" }}>
              Transparansi AI Kesuburan Tanah
            </span>
          </div>
          <p style={{ fontSize: "13.5px", fontWeight: 400, color: "var(--text-ai-desc)", lineHeight: "1.55" }}>
            Sensor membaca kelembaban{" "}
            <span style={{ fontWeight: 700, background: "var(--bg-ai-badge)", borderRadius: "4px", padding: "1px 5px" }}>
              {analysis.moistureStatus}
            </span>{" "}
            dan pH tanah{" "}
            <span style={{ fontWeight: 700, background: "var(--bg-ai-badge)", borderRadius: "4px", padding: "1px 5px" }}>
              {analysis.phStatus} ({sensorData.ph.toFixed(1)})
            </span>.
            <br />
            Keputusan inferensi: <strong>Irigasi {irrigationOn ? "ON" : "OFF"}</strong>, <strong>Dosis Nutrisi {fertilizerOn ? "ON" : "OFF"}</strong>.
          </p>
          <div
            style={{
              marginTop: "10px",
              display: "flex",
              gap: "6px",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                background: "var(--bg-ai-pill)",
                color: "var(--text-ai-desc)",
                borderRadius: "6px",
                padding: "3px 10px",
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              {analysis.ruleActive}
            </span>
            <span
              style={{
                background: "var(--bg-ai-pill)",
                color: "var(--text-ai-desc)",
                borderRadius: "6px",
                padding: "3px 10px",
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              Skor Kesuburan: {analysis.fertilityScore}%
            </span>
            <span
              style={{
                background: "var(--bg-ai-pill)",
                color: "var(--text-ai-desc)",
                borderRadius: "6px",
                padding: "3px 10px",
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              Confidence: {analysis.confidence}%
            </span>
          </div>
        </div>

        {/* Setpoint Control Card */}
        <div
          style={{
            background: "var(--bg-card)",
            borderRadius: "16px",
            padding: "18px",
            boxShadow: "var(--glow-card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
            <Droplets size={18} color="#3B82F6" strokeWidth={2} />
            <span style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary)" }}>
              Atur Target Kelembaban Tanah
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <motion.button
              whileTap={activeUser.role !== "viewer" ? { scale: 0.85 } : {}}
              onClick={activeUser.role !== "viewer" ? decrement : handleBlockedAction}
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                background: "var(--bg-hover)",
                border: "none",
                cursor: activeUser.role === "viewer" ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 300,
                color: "var(--text-muted)",
                opacity: activeUser.role === "viewer" ? 0.45 : 1,
              }}
            >
              −
            </motion.button>
            <div style={{ textAlign: "center" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "center" }}>
                <div style={{ position: "relative", height: "48px", width: "64px" }}>
                  <AnimatePresence mode="popLayout">
                    <motion.div
                      key={setpoint}
                      initial={{ opacity: 0, y: -15, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 15, scale: 0.9 }}
                      transition={{ type: "spring", stiffness: 400, damping: 25 }}
                      style={{
                        position: "absolute",
                        width: "100%",
                        fontSize: "48px",
                        fontWeight: 800,
                        color: "var(--text-primary)",
                        letterSpacing: "-2px",
                        lineHeight: "48px",
                      }}
                    >
                      {setpoint}
                    </motion.div>
                  </AnimatePresence>
                </div>
                <span style={{ fontSize: "22px", fontWeight: 600, color: "var(--text-muted)", marginTop: "2px" }}>
                  %
                </span>
              </div>
              <p style={{ fontSize: "12px", color: "var(--icon-muted)", marginTop: "4px" }}>
                Target Ambang Irigasi
              </p>
            </div>
            <motion.button
              whileTap={activeUser.role !== "viewer" ? { scale: 0.85 } : {}}
              onClick={activeUser.role !== "viewer" ? increment : handleBlockedAction}
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                background: activeUser.role === "viewer" ? "var(--bg-hover)" : "#3B82F6",
                border: "none",
                cursor: activeUser.role === "viewer" ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 300,
                color: activeUser.role === "viewer" ? "var(--text-muted)" : "white",
                boxShadow: activeUser.role === "viewer" ? "none" : "var(--glow-primary)",
                opacity: activeUser.role === "viewer" ? 0.45 : 1,
              }}
            >
              +
            </motion.button>
          </div>
        </div>

        {/* Sensor Parameters Grid - Mode Fokus (2 Parameter) vs Mode Lengkap (NPK 7-in-1) */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px", flexWrap: "wrap", gap: "6px" }}>
            <p style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
              Parameter Sensor Tanah
            </p>
            <div
              style={{
                display: "flex",
                gap: "4px",
                background: "var(--bg-hover)",
                padding: "2px",
                borderRadius: "10px",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <button
                onClick={() => {
                  hapticMedium();
                  updateSensorMode("focused");
                }}
                style={{
                  background: sensorMode === "focused" ? "var(--bg-card)" : "transparent",
                  color: sensorMode === "focused" ? "#2563EB" : "var(--text-muted)",
                  border: "none",
                  borderRadius: "8px",
                  padding: "3px 8px",
                  fontSize: "10.5px",
                  fontWeight: sensorMode === "focused" ? 700 : 500,
                  cursor: "pointer",
                  boxShadow: sensorMode === "focused" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                }}
              >
                Fokus (2)
              </button>
              <button
                onClick={() => {
                  hapticMedium();
                  updateSensorMode("full_npk");
                }}
                style={{
                  background: sensorMode === "full_npk" ? "var(--bg-card)" : "transparent",
                  color: sensorMode === "full_npk" ? "#059669" : "var(--text-muted)",
                  border: "none",
                  borderRadius: "8px",
                  padding: "3px 8px",
                  fontSize: "10.5px",
                  fontWeight: sensorMode === "full_npk" ? 700 : 500,
                  cursor: "pointer",
                  boxShadow: sensorMode === "full_npk" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                }}
              >
                NPK 7-in-1
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
            {/* Kelembaban Tanah */}
            <div
              style={{
                background: "var(--bg-card)",
                borderRadius: "18px",
                padding: "14px",
                boxShadow: "var(--glow-card)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                border: "1px solid var(--border-card)",
                minWidth: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", minWidth: 0 }}>
                  Kelembaban Tanah
                </span>
                <div
                  style={{
                    background: "#EFF6FF",
                    borderRadius: "10px",
                    padding: "6px",
                    color: "#2563EB",
                    flexShrink: 0,
                  }}
                >
                  <Droplets size={16} />
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                <span style={{ fontSize: "clamp(22px, 6vw, 26px)", fontWeight: 800, color: "var(--text-primary)" }}>
                  {sensorData.moisture.toFixed(1)}
                </span>
                <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--icon-muted)" }}>%</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "4px", marginTop: "2px" }}>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "6px",
                    background:
                      analysis.moistureStatus === "OPTIMAL"
                        ? "rgba(34, 197, 94, 0.15)"
                        : "rgba(249, 115, 22, 0.15)",
                    color: analysis.moistureStatus === "OPTIMAL" ? "#16A34A" : "#EA580C",
                  }}
                >
                  {analysis.moistureStatus === "OPTIMAL" ? "Optimal" : analysis.moistureStatus === "KERING" ? "Kering" : "Basah"}
                </span>
                <span style={{ fontSize: "10.5px", color: "var(--icon-muted)" }}>50 - 80%</span>
              </div>
            </div>

            {/* pH Tanah */}
            <div
              style={{
                background: "var(--bg-card)",
                borderRadius: "18px",
                padding: "14px",
                boxShadow: "var(--glow-card)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                border: "1px solid var(--border-card)",
                minWidth: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)" }}>
                  pH Tanah
                </span>
                <div
                  style={{
                    background: "#ECFDF5",
                    borderRadius: "10px",
                    padding: "6px",
                    color: "#059669",
                  }}
                >
                  <Activity size={16} />
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                <span style={{ fontSize: "26px", fontWeight: 800, color: "var(--text-primary)" }}>
                  {sensorData.ph.toFixed(1)}
                </span>
                <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--icon-muted)" }}>pH</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "2px" }}>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "6px",
                    background:
                      analysis.phStatus === "NETRAL"
                        ? "rgba(34, 197, 94, 0.15)"
                        : "rgba(249, 115, 22, 0.15)",
                    color:
                      analysis.phStatus === "NETRAL"
                        ? "#16A34A"
                        : analysis.phStatus === "ASAM"
                        ? "#EA580C"
                        : "#2563EB",
                  }}
                >
                  {sensorData.ph < 6 ? "Masam" : sensorData.ph > 7.5 ? "Basa" : "Netral (Ideal)"}
                </span>
                <span style={{ fontSize: "10.5px", color: "var(--icon-muted)" }}>6.0 - 7.0</span>
              </div>
            </div>

            {sensorMode === "full_npk" && (
              <>
                {/* Suhu Tanah */}
                <div
                  style={{
                    background: "var(--bg-card)",
                    borderRadius: "18px",
                    padding: "16px",
                    boxShadow: "var(--glow-card)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    border: "1px solid var(--border-card)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)" }}>
                      Suhu Tanah
                    </span>
                    <div style={{ background: "#E0F2FE", borderRadius: "10px", padding: "6px", color: "#0284C7" }}>
                      <Thermometer size={16} />
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                    <span style={{ fontSize: "26px", fontWeight: 800, color: "var(--text-primary)" }}>
                      {(sensorData.temperature ?? 26.8).toFixed(1)}
                    </span>
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--icon-muted)" }}>°C</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "2px" }}>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background: (sensorData.temperature ?? 26.8) <= 32 ? "rgba(34, 197, 94, 0.15)" : "rgba(249, 115, 22, 0.15)",
                        color: (sensorData.temperature ?? 26.8) <= 32 ? "#16A34A" : "#EA580C",
                      }}
                    >
                      {(sensorData.temperature ?? 26.8) <= 32 ? "Ideal" : "Panas"}
                    </span>
                    <span style={{ fontSize: "10.5px", color: "var(--icon-muted)" }}>20 - 30°C</span>
                  </div>
                </div>

                {/* Konduktivitas EC */}
                <div
                  style={{
                    background: "var(--bg-card)",
                    borderRadius: "18px",
                    padding: "16px",
                    boxShadow: "var(--glow-card)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    border: "1px solid var(--border-card)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)" }}>
                      Konduktivitas EC
                    </span>
                    <div style={{ background: "#FEF3C7", borderRadius: "10px", padding: "6px", color: "#D97706" }}>
                      <Zap size={16} />
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                    <span style={{ fontSize: "26px", fontWeight: 800, color: "var(--text-primary)" }}>
                      {sensorData.ec ?? 1350}
                    </span>
                    <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--icon-muted)" }}>µS/cm</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "2px" }}>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background:
                          (sensorData.ec ?? 1350) >= 700 && (sensorData.ec ?? 1350) <= 2000
                            ? "rgba(34, 197, 94, 0.15)"
                            : "rgba(249, 115, 22, 0.15)",
                        color:
                          (sensorData.ec ?? 1350) >= 700 && (sensorData.ec ?? 1350) <= 2000
                            ? "#16A34A"
                            : "#EA580C",
                      }}
                    >
                      {(sensorData.ec ?? 1350) >= 700 && (sensorData.ec ?? 1350) <= 2000 ? "Optimal" : "Perhatian"}
                    </span>
                    <span style={{ fontSize: "10.5px", color: "var(--icon-muted)" }}>800-2000</span>
                  </div>
                </div>

                {/* Nitrogen (N) */}
                <div
                  style={{
                    background: "var(--bg-card)",
                    borderRadius: "18px",
                    padding: "16px",
                    boxShadow: "var(--glow-card)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    border: "1px solid var(--border-card)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)" }}>
                      Nitrogen (N)
                    </span>
                    <div style={{ background: "#F3E8FF", borderRadius: "10px", padding: "6px", color: "#7C3AED" }}>
                      <FlaskConical size={16} />
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                    <span style={{ fontSize: "26px", fontWeight: 800, color: "var(--text-primary)" }}>
                      {sensorData.nitrogen ?? 48}
                    </span>
                    <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--icon-muted)" }}>mg/kg</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "2px" }}>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background: (sensorData.nitrogen ?? 48) >= 30 ? "rgba(34, 197, 94, 0.15)" : "rgba(249, 115, 22, 0.15)",
                        color: (sensorData.nitrogen ?? 48) >= 30 ? "#16A34A" : "#EA580C",
                      }}
                    >
                      {(sensorData.nitrogen ?? 48) >= 30 ? "Cukup" : "Rendah"}
                    </span>
                    <span style={{ fontSize: "10.5px", color: "var(--icon-muted)" }}>&gt;30 mg/kg</span>
                  </div>
                </div>

                {/* Fosfor (P) */}
                <div
                  style={{
                    background: "var(--bg-card)",
                    borderRadius: "18px",
                    padding: "16px",
                    boxShadow: "var(--glow-card)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    border: "1px solid var(--border-card)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)" }}>
                      Fosfor (P)
                    </span>
                    <div style={{ background: "#FCE7F3", borderRadius: "10px", padding: "6px", color: "#DB2777" }}>
                      <Sparkles size={16} />
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                    <span style={{ fontSize: "26px", fontWeight: 800, color: "var(--text-primary)" }}>
                      {sensorData.phosphorus ?? 35}
                    </span>
                    <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--icon-muted)" }}>mg/kg</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "2px" }}>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background: (sensorData.phosphorus ?? 35) >= 20 ? "rgba(34, 197, 94, 0.15)" : "rgba(249, 115, 22, 0.15)",
                        color: (sensorData.phosphorus ?? 35) >= 20 ? "#16A34A" : "#EA580C",
                      }}
                    >
                      {(sensorData.phosphorus ?? 35) >= 20 ? "Cukup" : "Rendah"}
                    </span>
                    <span style={{ fontSize: "10.5px", color: "var(--icon-muted)" }}>&gt;20 mg/kg</span>
                  </div>
                </div>

                {/* Kalium (K) - Full width span */}
                <div
                  style={{
                    gridColumn: "1 / -1",
                    background: "var(--bg-card)",
                    borderRadius: "18px",
                    padding: "14px 16px",
                    boxShadow: "var(--glow-card)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "10px",
                    border: "1px solid var(--border-card)",
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, flex: "1 1 180px" }}>
                    <div style={{ background: "#DCFCE7", borderRadius: "10px", padding: "8px", color: "#15803D", flexShrink: 0 }}>
                      <Layers size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)", display: "block" }}>
                        Kalium (K) — Pembentukan Buah & Daya Tahan
                      </span>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "4px", marginTop: "2px" }}>
                        <span style={{ fontSize: "24px", fontWeight: 800, color: "var(--text-primary)" }}>
                          {sensorData.potassium ?? 115}
                        </span>
                        <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--icon-muted)" }}>mg/kg</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "3px 10px",
                        borderRadius: "6px",
                        background: (sensorData.potassium ?? 115) >= 70 ? "rgba(34, 197, 94, 0.15)" : "rgba(249, 115, 22, 0.15)",
                        color: (sensorData.potassium ?? 115) >= 70 ? "#16A34A" : "#EA580C",
                        display: "inline-block",
                      }}
                    >
                      {(sensorData.potassium ?? 115) >= 70 ? "Cukup (Optimal)" : "Rendah"}
                    </span>
                    <span style={{ fontSize: "10.5px", color: "var(--icon-muted)", display: "block", marginTop: "4px" }}>
                      Target &gt; 70 mg/kg
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Actuators Grid */}
        <div>
          <p style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "10px" }}>
            Status Aktuator & Irigasi
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
            {/* Pompa Irigasi Tetes */}
            <div
              onClick={activeUser.role !== "viewer" ? () => { hapticSuccess(); toggleIrrigation(); } : handleBlockedAction}
              style={{
                background: "var(--bg-card)",
                borderRadius: "16px",
                padding: "18px 14px",
                boxShadow: "var(--glow-card)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "10px",
                border: `1.5px solid ${irrigationOn ? "#D1FAE5" : "var(--bg-hover)"}`,
                cursor: activeUser.role !== "viewer" ? "pointer" : "default",
                transition: "border-color 0.3s",
              }}
            >
              <div
                className="no-invert"
                style={{
                  background: irrigationOn ? "#F0FDF4" : "var(--bg-app)",
                  borderRadius: "14px",
                  width: "52px",
                  height: "52px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transition: "background 0.3s",
                }}
              >
                <Droplets size={26} color={irrigationOn ? "#22C55E" : "var(--text-muted)"} strokeWidth={1.8} />
              </div>
              <span style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)", textAlign: "center" }}>
                Irigasi Tetes
              </span>
              <span
                className="no-invert"
                style={{
                  background: irrigationOn ? "#22C55E" : "var(--text-muted)",
                  color: "white",
                  borderRadius: "20px",
                  padding: "4px 16px",
                  fontSize: "12px",
                  fontWeight: 700,
                  boxShadow: irrigationOn ? "var(--glow-success)" : "none",
                  transition: "all 0.3s",
                }}
              >
                {irrigationOn ? "ON" : "OFF"}
              </span>
            </div>

            {/* Pengkondisi / Dosing pH */}
            <div
              onClick={activeUser.role !== "viewer" ? () => { hapticSuccess(); toggleFertilizer(); } : handleBlockedAction}
              style={{
                background: "var(--bg-card)",
                borderRadius: "16px",
                padding: "18px 14px",
                boxShadow: "var(--glow-card)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "10px",
                border: `1.5px solid ${fertilizerOn ? "#FFEDD5" : "var(--bg-hover)"}`,
                cursor: activeUser.role !== "viewer" ? "pointer" : "default",
                transition: "border-color 0.3s",
              }}
            >
              <div
                className="no-invert"
                style={{
                  background: fertilizerOn ? "#FFF7ED" : "var(--bg-app)",
                  borderRadius: "14px",
                  width: "52px",
                  height: "52px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transition: "background 0.3s",
                }}
              >
                <Activity size={26} color={fertilizerOn ? "#F97316" : "var(--text-muted)"} strokeWidth={1.8} />
              </div>
              <span style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)", textAlign: "center" }}>
                Dosing Pengatur pH
              </span>
              <span
                className="no-invert"
                style={{
                  background: fertilizerOn ? "#F97316" : "var(--text-muted)",
                  color: "white",
                  borderRadius: "20px",
                  padding: "4px 16px",
                  fontSize: "12px",
                  fontWeight: 700,
                  boxShadow: fertilizerOn ? "var(--glow-warning)" : "none",
                  transition: "all 0.3s",
                }}
              >
                {fertilizerOn ? "ON" : "OFF"}
              </span>
            </div>
          </div>
        </div>

        {/* Fitur Akses Kamera Lapangan Langsung (di bagian bawah - Lazy loaded agar awal masuk ringan) */}
        {mountCameraCard ? (
          <Suspense
            fallback={
              <div
                style={{
                  background: "var(--bg-card)",
                  borderRadius: "20px",
                  padding: "20px",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  color: "var(--text-muted)",
                  fontSize: "12.5px",
                }}
              >
                <Camera size={18} color="#3B82F6" />
                <span>Menyiapkan modul Kamera Lapangan...</span>
              </div>
            }
          >
            <FieldCameraCard sensorData={sensorData} />
          </Suspense>
        ) : (
          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "20px",
              padding: "20px",
              border: "1px solid var(--border-subtle)",
              height: "120px",
            }}
          />
        )}
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            className="no-invert"
            initial={{ opacity: 0, y: 50, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 50, x: "-50%" }}
            style={{
              position: "fixed",
              bottom: "95px",
              left: "50%",
              background: toastMessage.startsWith("Selamat datang")
                ? "rgba(236, 253, 245, 0.96)"
                : "rgba(254, 226, 226, 0.9)",
              border: toastMessage.startsWith("Selamat datang")
                ? "1.5px solid #6EE7B7"
                : "1.5px solid #FCA5A5",
              borderRadius: "14px",
              padding: "12px 20px",
              display: "flex",
              alignItems: "center",
              gap: "10px",
              boxShadow: toastMessage.startsWith("Selamat datang")
                ? "0px 8px 24px rgba(16, 185, 129, 0.22)"
                : "0px 8px 24px rgba(239, 68, 68, 0.2)",
              backdropFilter: "blur(8px)",
              zIndex: 999,
              width: "max-content",
              maxWidth: "90%",
            }}
          >
            <div
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: toastMessage.startsWith("Selamat datang") ? "#10B981" : "#EF4444",
              }}
            />
            <span
              style={{
                fontSize: "13px",
                fontWeight: 700,
                color: toastMessage.startsWith("Selamat datang") ? "#065F46" : "#991B1B",
              }}
            >
              {toastMessage}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <BottomNav />
    </motion.div>
  );
}