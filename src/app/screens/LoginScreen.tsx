import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router";
import logoImg from "../../assets/logo.png";
import { Eye, EyeOff, QrCode, KeyRound, RefreshCw, CheckCircle2, Smartphone, Wifi, ShieldCheck, Moon, Sun, AlertCircle, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { motion, AnimatePresence } from "motion/react";
import { useThemeTransition } from "../hooks/useThemeTransition";
import { loginUser, seedDefaultUsers, setActiveUser } from "../utils/authHelper";

type LoginTab = "password" | "qrcode";
type QrStatus = "waiting" | "scanning" | "scanned" | "success";

/* ── Generate random session token for QR ── */
const genToken = () =>
  `gh-${Math.random().toString(36).slice(2, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

const QR_EXPIRE_SEC = 60;

export function LoginScreen() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useThemeTransition();
  const isDark = theme === "dark";
  const [activeTab, setActiveTab] = useState<LoginTab>("password");

  /* ── Password form state ── */
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authTransition, setAuthTransition] = useState<{
    name: string;
    method: "password" | "qrcode";
  } | null>(null);

  useEffect(() => {
    seedDefaultUsers();
    // Prefetch chunk DashboardScreen di background agar transisi 0ms tanpa delay
    const preloadTimer = setTimeout(() => {
      import("./DashboardScreen").catch(() => {});
    }, 350);
    return () => clearTimeout(preloadTimer);
  }, []);

  const triggerDashboardTransition = useCallback(
    (userName: string, method: "password" | "qrcode") => {
      setAuthTransition({ name: userName, method });
      setTimeout(() => {
        navigate("/dashboard", {
          replace: true,
          state: { fromAuthTransition: true, welcomeName: userName, authMethod: method },
        });
      }, 420);
    },
    [navigate]
  );

  const handleQrSuccess = useCallback(
    (userName: string) => {
      triggerDashboardTransition(userName, "qrcode");
    },
    [triggerDashboardTransition]
  );

  const handleLogin = () => {
    setError(null);
    if (!email || !password) {
      setError("Email dan kata sandi tidak boleh kosong!");
      return;
    }

    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      const res = loginUser(email, password);
      if (res.success && res.user) {
        triggerDashboardTransition(res.user.namaLengkap, "password");
      } else {
        setError(res.error || "Email atau kata sandi salah!");
      }
    }, 360);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      style={{
        minHeight: "var(--app-min-h, 100dvh)",
        background: "var(--bg-app)",
        fontFamily: "'Inter', sans-serif",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 clamp(14px, 4vw, 24px) 28px",
        boxSizing: "border-box",
        position: "relative",
        overflowX: "clip",
      }}
    >
      {/* ── SPLASH TO LOGIN TRANSITION (GPU opacity/transform ringan 60fps) ── */}
      <motion.div
        initial={{ opacity: 1, scale: 1.04 }}
        animate={{ opacity: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(155deg, #064E3B 0%, #065F46 30%, #047857 60%, #059669 85%, #10B981 100%)",
          zIndex: 100,
          pointerEvents: "none",
          willChange: "opacity, transform",
        }}
      />

      {/* ── AUTH SUCCESS -> DASHBOARD SMOOTH TRANSITION VEIL (Mengikuti Frame Mobile/Tablet/Web) ── */}
      <AnimatePresence>
        {authTransition && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(155deg, #064E3B 0%, #065F46 38%, #047857 72%, #10B981 100%)",
              zIndex: 9999,
              willChange: "opacity",
            }}
          >
            <div
              style={{
                position: "sticky",
                top: 0,
                height: "var(--app-min-h, 100dvh)",
                maxHeight: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "16px",
                padding: "24px",
                boxSizing: "border-box",
              }}
            >
              <motion.div
                initial={{ scale: 0.84, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  width: "84px",
                  height: "84px",
                  borderRadius: "50%",
                  background: "#FFFFFF",
                  padding: "3px",
                  boxShadow: "0 12px 32px rgba(0, 0, 0, 0.25), 0 0 0 4px rgba(52, 211, 153, 0.35)",
                }}
              >
                <img
                  src={logoImg}
                  alt="ALLIUM SMART"
                  style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.05 }}
                style={{ textAlign: "center", color: "#FFFFFF" }}
              >
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "rgba(255,255,255,0.16)", padding: "4px 12px", borderRadius: "20px", fontSize: "11px", fontWeight: 700, marginBottom: "8px" }}>
                  <CheckCircle2 size={13} color="#6EE7B7" />
                  <span>{authTransition.method === "qrcode" ? "Scan QR Berhasil" : "Login Terverifikasi"}</span>
                </div>
                <h2 style={{ fontSize: "20px", fontWeight: 800, margin: "0 0 4px" }}>
                  Selamat datang, {authTransition.name}
                </h2>
                <p style={{ fontSize: "12.5px", color: "rgba(255,255,255,0.8)", margin: 0 }}>
                  Memasuki Dashboard ALLIUM SMART...
                </p>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        initial={{ opacity: 0, scale: 0.5 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.5, duration: 0.4 }}
        onClick={(e) => toggleTheme(e)}
        style={{
          position: "absolute",
          top: "16px",
          right: "16px",
          background: "var(--bg-card)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "50%",
          width: "40px",
          height: "40px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          boxShadow: "var(--glow-card)",
          color: "var(--text-secondary)",
          zIndex: 99,
        }}
      >
        {isDark ? <Sun size={20} /> : <Moon size={20} />}
      </motion.button>

      {/* ── ERROR NOTIFICATION TOAST ── */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -40, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: -40, x: "-50%" }}
            style={{
              position: "absolute",
              top: "24px",
              left: "50%",
              background: "#FEF2F2",
              border: "1px solid #FCA5A5",
              borderRadius: "14px",
              padding: "12px 16px",
              display: "flex",
              alignItems: "center",
              gap: "10px",
              boxShadow: "var(--glow-warning)",
              zIndex: 50,
              width: "max-content",
              maxWidth: "90%",
            }}
          >
            <AlertCircle size={20} color="#EF4444" />
            <span style={{ fontSize: "13px", fontWeight: 600, color: "#991B1B", fontFamily: "'Inter', sans-serif" }}>
              {error}
            </span>
            <button
              onClick={() => setError(null)}
              style={{
                background: "none", border: "none", cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
                padding: "2px", color: "#EF4444"
              }}
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── TOP SECTION: Logo & Branding ── */}
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.6, ease: "easeOut" }}
        style={{
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          paddingTop: "42px",
          paddingBottom: "20px",
          zIndex: 10,
        }}
      >
        <div
          style={{
            width: "88px",
            height: "88px",
            borderRadius: "50%",
            background: "white",
            padding: "3px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: "16px",
            boxShadow: "0px 10px 28px rgba(34, 197, 94, 0.35), 0 0 0 2px rgba(34, 197, 94, 0.25)",
          }}
        >
          <img
            src={logoImg}
            alt="Allium Smart Logo"
            style={{
              width: "100%",
              height: "100%",
              borderRadius: "50%",
              objectFit: "cover",
            }}
          />
        </div>
        <h1
          style={{
            fontSize: "26px",
            fontWeight: 800,
            color: "var(--text-heading)",
            letterSpacing: "-0.6px",
            lineHeight: 1.2,
            margin: "0 0 6px",
            textAlign: "center",
          }}
        >
          ALLIUM SMART
        </h1>
        <span
          style={{
            display: "inline-block",
            background: "var(--bg-success-light)",
            color: "#15803D",
            borderRadius: "20px",
            padding: "5px 14px",
            fontSize: "12px",
            fontWeight: 500,
            textAlign: "center",
            maxWidth: "100%",
          }}
        >
          Sistem Otomasi berbasis Fuzzy Logic & Kamera AI
        </span>
      </motion.div>

      {/* ── MIDDLE SECTION: Tab Card ── */}
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45, duration: 0.6, ease: "easeOut" }}
        style={{
          width: "100%",
          maxWidth: "420px",
          background: "var(--bg-card)",
          borderRadius: "24px",
          boxShadow: "0px 4px 24px var(--shadow-color)",
          overflow: "hidden",
          zIndex: 10,
        }}
      >
        {/* Tab switcher */}
        <div
          style={{
            display: "flex",
            background: "var(--bg-hover)",
            margin: "16px 16px 0",
            borderRadius: "14px",
            padding: "4px",
            gap: "4px",
          }}
        >
          {(["password", "qrcode"] as LoginTab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                flex: 1,
                padding: "10px",
                borderRadius: "11px",
                border: "none",
                cursor: "pointer",
                fontFamily: "'Inter', sans-serif",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "7px",
                transition: "background 0.25s, color 0.25s, box-shadow 0.25s",
                background: activeTab === tab ? "var(--bg-card)" : "transparent",
                color: activeTab === tab ? "var(--text-primary)" : "var(--icon-muted)",
                boxShadow: activeTab === tab ? "0px 2px 8px rgba(0,0,0,0.1)" : "none",
              }}
            >
              {tab === "password" ? (
                <><KeyRound size={15} strokeWidth={2.2} /> Kata Sandi</>
              ) : (
                <><QrCode size={15} strokeWidth={2.2} /> Kode QR</>
              )}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <AnimatePresence mode="wait">
          {activeTab === "password" ? (
            <motion.div
              key="password"
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.22 }}
              style={{ padding: "20px 20px 24px" }}
            >
              <PasswordForm
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                showPassword={showPassword}
                setShowPassword={setShowPassword}
                loading={loading}
                onLogin={handleLogin}
                onForgot={() => navigate("/forgot-password")}
              />
            </motion.div>
          ) : (
            <motion.div
              key="qrcode"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.22 }}
              style={{ padding: "20px 20px 24px" }}
            >
              <QrLoginPanel onSuccess={handleQrSuccess} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* ── BOTTOM SECTION ── */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.7, duration: 0.5 }}
        style={{ textAlign: "center", paddingTop: "24px", zIndex: 10 }}
      >
        <p style={{ fontSize: "13px", color: "var(--text-muted)", marginBottom: "14px" }}>
          Belum punya akun?{" "}
          <button
            onClick={() => navigate("/register")}
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: "#2563EB", fontWeight: 700, fontSize: "13px",
              fontFamily: "'Inter', sans-serif", padding: 0,
            }}
          >
            Daftar Sekarang
          </button>
        </p>
        <p style={{ fontSize: "11px", color: "var(--border-strong)", fontWeight: 400, lineHeight: 1.6 }}>
          © 2026 ALLIUM SMART System
        </p>
        <p style={{ fontSize: "11px", color: "var(--border-strong)", fontWeight: 400 }}>
          Fuzzy Logic Automation System • v1.0.0
        </p>
      </motion.div>
    </motion.div>
  );
}

/* ══════════════════════════════════════
   Password Form
══════════════════════════════════════ */
function PasswordForm({
  email, setEmail, password, setPassword,
  showPassword, setShowPassword, loading, onLogin, onForgot,
}: {
  email: string; setEmail: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  showPassword: boolean; setShowPassword: (v: boolean) => void;
  loading: boolean; onLogin: () => void; onForgot: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <p style={{ fontSize: "12px", fontWeight: 700, color: "var(--icon-muted)", margin: "0 0 4px", textTransform: "uppercase", letterSpacing: "0.8px" }}>
        Masuk ke Akun
      </p>

      {/* Email */}
      <div>
        <label style={labelStyle}>ID Operator / Email</label>
        <input
          type="text"
          placeholder="Masukkan ID atau email..."
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={inputStyle}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#3B82F6")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border-subtle)")}
        />
      </div>

      {/* Password */}
      <div>
        <label style={labelStyle}>Kata Sandi</label>
        <div style={{ position: "relative" }}>
          <input
            type={showPassword ? "text" : "password"}
            placeholder="Masukkan kata sandi..."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onLogin()}
            style={{ ...inputStyle, paddingRight: "48px" }}
            onFocus={(e) => (e.currentTarget.style.borderColor = "#3B82F6")}
            onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border-subtle)")}
          />
          <button
            onClick={() => setShowPassword(!showPassword)}
            style={{ position: "absolute", right: "14px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--icon-muted)", padding: "4px", display: "flex", alignItems: "center" }}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      {/* Forgot */}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          onClick={onForgot}
          style={{ background: "none", border: "none", cursor: "pointer", color: "#2563EB", fontSize: "12px", fontWeight: 600, fontFamily: "'Inter', sans-serif", padding: "2px 0" }}
        >
          Lupa kata sandi?
        </button>
      </div>

      {/* Login Button */}
      <motion.button
        onClick={onLogin}
        disabled={loading}
        whileTap={{ scale: 0.97 }}
        style={{
          width: "100%", padding: "14px", borderRadius: "12px",
          background: loading ? "var(--icon-muted)" : "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)",
          border: "none", cursor: loading ? "not-allowed" : "pointer",
          color: "#FFF", fontSize: "15px", fontWeight: 700,
          fontFamily: "'Inter', sans-serif",
          boxShadow: loading ? "none" : "0px 6px 18px rgba(59,130,246,0.38)",
          display: "flex", alignItems: "center", justifyContent: "center", gap: "10px",
        }}
      >
        {loading && (
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
            style={{ width: "16px", height: "16px", border: "2.5px solid rgba(255,255,255,0.3)", borderTop: "2.5px solid white", borderRadius: "50%" }}
          />
        )}
        {loading ? "Memverifikasi..." : "Masuk Sistem"}
      </motion.button>
    </div>
  );
}

/* ══════════════════════════════════════
   QR Login Panel
══════════════════════════════════════ */
function QrLoginPanel({ onSuccess }: { onSuccess: (userName: string) => void }) {
  const [token, setToken] = useState(genToken);
  const [status, setStatus] = useState<QrStatus>("waiting");
  const [countdown, setCountdown] = useState(QR_EXPIRE_SEC);

  const resetQr = useCallback(() => {
    setToken(genToken());
    setStatus("waiting");
    setCountdown(QR_EXPIRE_SEC);
  }, []);

  /* Countdown timer */
  useEffect(() => {
    if (status !== "waiting" && status !== "scanning") return;
    if (countdown <= 0) { resetQr(); return; }
    const id = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(id);
  }, [countdown, status, resetQr]);

  /* Demo: simulate smooth scan */
  useEffect(() => {
    if (status !== "waiting") return;
    const t1 = setTimeout(() => setStatus("scanning"), 2800);
    return () => clearTimeout(t1);
  }, [token, status]);

  useEffect(() => {
    if (status !== "scanning") return;
    const t2 = setTimeout(() => setStatus("scanned"), 1200);
    return () => clearTimeout(t2);
  }, [status]);

  useEffect(() => {
    if (status !== "scanned") return;
    const t3 = setTimeout(() => { setStatus("success"); }, 450);
    return () => clearTimeout(t3);
  }, [status]);

  useEffect(() => {
    if (status !== "success") return;
    const t4 = setTimeout(() => {
      // Auto login as default Admin when QR code login succeeds!
      const defaultUsers = seedDefaultUsers();
      const adminUser = defaultUsers.find(u => u.role === "admin") || defaultUsers[0];
      setActiveUser(adminUser);
      onSuccess(adminUser.namaLengkap);
    }, 550);
    return () => clearTimeout(t4);
  }, [status, onSuccess]);

  const qrValue = `https://alliumsmart.iot/auth?token=${token}`;
  const expiredPct = (countdown / QR_EXPIRE_SEC) * 100;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px", alignItems: "center" }}>
      {/* How-to instruction */}
      <div
        style={{
          width: "100%", background: "var(--bg-primary-light)", border: "1px solid #BFDBFE",
          borderRadius: "14px", padding: "12px 14px", display: "flex", gap: "10px", alignItems: "flex-start",
          boxSizing: "border-box",
        }}
      >
        <Smartphone size={18} color="#2563EB" strokeWidth={2} style={{ flexShrink: 0, marginTop: "1px" }} />
        <div>
          <p style={{ margin: "0 0 2px", fontSize: "12px", fontWeight: 700, color: "var(--text-ai-desc)" }}>
            Cara login dengan QR Code
          </p>
          <p style={{ margin: 0, fontSize: "11px", color: "#3B82F6", lineHeight: 1.6 }}>
            Buka aplikasi ALLIUM SMART di HP Anda → Tap ikon QR → Arahkan kamera ke kode ini
          </p>
        </div>
      </div>

      {/* QR Code box */}
      <div
        style={{
          position: "relative", width: "210px", height: "210px",
          borderRadius: "20px", padding: "16px", boxSizing: "border-box",
          background: status === "success" ? "linear-gradient(135deg, #064E3B, #047857)" : "var(--bg-card)",
          boxShadow: status === "scanning" || status === "scanned"
            ? "0 0 0 3px #3B82F6, 0px 8px 24px rgba(59,130,246,0.25)"
            : status === "success"
            ? "0 0 0 3px #22C55E, 0px 8px 24px rgba(34,197,94,0.3)"
            : "0px 4px 20px rgba(0,0,0,0.08)",
          transition: "box-shadow 0.4s, background 0.4s",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <AnimatePresence mode="wait">
          {/* ── Waiting / Scanning ── */}
          {(status === "waiting" || status === "scanning") && (
            <motion.div
              key="qr"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}
            >
              <QRCodeSVG
                value={qrValue}
                size={178}
                bgColor="var(--bg-card)"
                fgColor="var(--text-heading)"
                level="M"
                imageSettings={{
                  src: "",
                  x: undefined,
                  y: undefined,
                  height: 0,
                  width: 0,
                  excavate: false,
                }}
              />

              {/* Corner brackets */}
              {["tl", "tr", "bl", "br"].map((corner) => (
                <div
                  key={corner}
                  style={{
                    position: "absolute",
                    width: "22px", height: "22px",
                    borderColor: status === "scanning" ? "#3B82F6" : "#22C55E",
                    borderStyle: "solid",
                    borderWidth: "3px",
                    top: corner.startsWith("t") ? 0 : "auto",
                    bottom: corner.startsWith("b") ? 0 : "auto",
                    left: corner.endsWith("l") ? 0 : "auto",
                    right: corner.endsWith("r") ? 0 : "auto",
                    borderTopWidth: corner.startsWith("t") ? "3px" : "0",
                    borderBottomWidth: corner.startsWith("b") ? "3px" : "0",
                    borderLeftWidth: corner.endsWith("l") ? "3px" : "0",
                    borderRightWidth: corner.endsWith("r") ? "3px" : "0",
                    borderTopLeftRadius: corner === "tl" ? "6px" : "0",
                    borderTopRightRadius: corner === "tr" ? "6px" : "0",
                    borderBottomLeftRadius: corner === "bl" ? "6px" : "0",
                    borderBottomRightRadius: corner === "br" ? "6px" : "0",
                    transition: "border-color 0.3s",
                  }}
                />
              ))}

              {/* Scan line animation */}
              {status === "scanning" && (
                <motion.div
                  animate={{ top: ["0%", "100%", "0%"] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  style={{
                    position: "absolute",
                    left: "4px", right: "4px",
                    height: "2.5px",
                    background: "linear-gradient(90deg, transparent, #3B82F6, transparent)",
                    borderRadius: "2px",
                    boxShadow: "0 0 8px rgba(59,130,246,0.8)",
                  }}
                />
              )}
            </motion.div>
          )}

          {/* ── Scanned ── */}
          {status === "scanned" && (
            <motion.div
              key="scanned"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}
            >
              <motion.div
                animate={{ rotate: [0, -5, 5, 0] }}
                transition={{ duration: 0.4 }}
                style={{
                  width: "64px", height: "64px", borderRadius: "20px",
                  background: "var(--bg-primary-light)", display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <Smartphone size={34} color="#2563EB" strokeWidth={1.8} />
              </motion.div>
              <p style={{ margin: 0, fontSize: "13px", fontWeight: 700, color: "var(--text-primary)", textAlign: "center" }}>
                Konfirmasi di HP Anda
              </p>
            </motion.div>
          )}

          {/* ── Success ── */}
          {status === "success" && (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", duration: 0.5 }}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}
            >
              {/* Pulse ring */}
              <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <motion.div
                  animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
                  transition={{ duration: 1.2, repeat: Infinity }}
                  style={{
                    position: "absolute", width: "80px", height: "80px",
                    borderRadius: "50%", border: "2px solid #34D399",
                  }}
                />
                <div
                  style={{
                    width: "64px", height: "64px", borderRadius: "20px",
                    background: "rgba(255,255,255,0.15)", border: "1.5px solid rgba(255,255,255,0.25)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    backdropFilter: "blur(8px)",
                  }}
                >
                  <CheckCircle2 size={36} color="#34D399" strokeWidth={2} />
                </div>
              </div>
              <p style={{ margin: 0, fontSize: "13px", fontWeight: 800, color: "#FFFFFF", textAlign: "center" }}>
                Berhasil! Membuka Dashboard...
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Status badge */}
      <AnimatePresence mode="wait">
        <motion.div
          key={status}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          style={{
            display: "flex", alignItems: "center", gap: "7px",
            padding: "8px 16px", borderRadius: "20px",
            background: statusBg[status],
            border: `1px solid ${statusBorder[status]}`,
          }}
        >
          <motion.div
            animate={status === "waiting" ? { scale: [1, 1.3, 1] } : {}}
            transition={{ duration: 1.2, repeat: Infinity }}
            style={{
              width: "8px", height: "8px", borderRadius: "50%",
              background: statusDot[status],
            }}
          />
          <span style={{ fontSize: "12px", fontWeight: 700, color: statusText[status] }}>
            {statusLabel[status]}
          </span>
        </motion.div>
      </AnimatePresence>

      {/* Expiry countdown bar — only when waiting */}
      {(status === "waiting" || status === "scanning") && (
        <div style={{ width: "100%", boxSizing: "border-box" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
            <span style={{ fontSize: "11px", color: "var(--icon-muted)", fontWeight: 500 }}>
              QR kedaluwarsa dalam
            </span>
            <span style={{
              fontSize: "11px", fontWeight: 700,
              color: countdown <= 15 ? "#EF4444" : "var(--text-muted)",
            }}>
              0:{String(countdown).padStart(2, "0")}
            </span>
          </div>
          <div style={{ height: "4px", background: "var(--border-subtle)", borderRadius: "4px", overflow: "hidden" }}>
            <motion.div
              animate={{ width: `${expiredPct}%` }}
              transition={{ duration: 0.8 }}
              style={{
                height: "100%", borderRadius: "4px",
                background: countdown <= 15 ? "#EF4444" : countdown <= 30 ? "#F97316" : "#22C55E",
                transition: "background 0.5s",
              }}
            />
          </div>
        </div>
      )}

      {/* Security & Refresh row */}
      {(status === "waiting" || status === "scanning") && (
        <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", boxSizing: "border-box" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
            <ShieldCheck size={13} color="#22C55E" strokeWidth={2.5} />
            <span style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 500 }}>Enkripsi end-to-end</span>
            <Wifi size={11} color="var(--icon-muted)" strokeWidth={2} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            {status === "waiting" && (
              <button
                type="button"
                onClick={() => setStatus("scanning")}
                style={{
                  background: "rgba(34, 197, 94, 0.14)", border: "1px solid rgba(34, 197, 94, 0.3)",
                  borderRadius: "10px", padding: "6px 10px",
                  cursor: "pointer", color: "#15803D", fontSize: "11px", fontWeight: 700,
                  fontFamily: "'Inter', sans-serif",
                }}
              >
                Scan Cepat
              </button>
            )}
            <button
              onClick={resetQr}
              style={{
                background: "none", border: "1px solid var(--border-subtle)",
                borderRadius: "10px", padding: "6px 10px",
                cursor: "pointer", display: "flex", alignItems: "center", gap: "5px",
                color: "var(--text-muted)", fontSize: "11px", fontWeight: 600,
                fontFamily: "'Inter', sans-serif",
              }}
            >
              <RefreshCw size={11} strokeWidth={2.5} />
              Perbarui QR
            </button>
          </div>
        </div>
      )}

      {/* Demo notice */}
      <div
        style={{
          width: "100%", background: "#FFFBEB", border: "1px solid #FDE68A",
          borderRadius: "12px", padding: "10px 14px", boxSizing: "border-box",
        }}
      >
        <p style={{ margin: 0, fontSize: "11px", color: "#92400E", lineHeight: 1.6 }}>
          ⚡ <strong>Demo:</strong> Simulasi scan otomatis dimulai dalam ~3 detik, atau tekan tombol <strong>Scan Cepat</strong>.
        </p>
      </div>
    </div>
  );
}

/* ── Status display maps ── */
const statusBg: Record<QrStatus, string> = {
  waiting: "#F0FDF4", scanning: "var(--bg-primary-light)", scanned: "var(--bg-primary-light)", success: "#F0FDF4",
};
const statusBorder: Record<QrStatus, string> = {
  waiting: "#BBF7D0", scanning: "var(--bg-ai-badge)", scanned: "var(--bg-ai-badge)", success: "#BBF7D0",
};
const statusDot: Record<QrStatus, string> = {
  waiting: "#22C55E", scanning: "#3B82F6", scanned: "#3B82F6", success: "#22C55E",
};
const statusText: Record<QrStatus, string> = {
  waiting: "#15803D", scanning: "#1D4ED8", scanned: "#1D4ED8", success: "#15803D",
};
const statusLabel: Record<QrStatus, string> = {
  waiting: "Menunggu scan...",
  scanning: "Memindai QR Code...",
  scanned: "QR terdeteksi — konfirmasi di HP",
  success: "Login berhasil!",
};

/* ── Shared styles ── */
const labelStyle: React.CSSProperties = {
  display: "block", fontSize: "12px", fontWeight: 600,
  color: "var(--text-muted)", marginBottom: "6px",
};

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "13px 16px", borderRadius: "12px",
  border: "1.5px solid var(--border-subtle)", background: "var(--bg-input)",
  fontSize: "14px", color: "var(--text-primary)", outline: "none",
  fontFamily: "'Inter', sans-serif", boxSizing: "border-box",
  transition: "border-color 0.2s",
};
