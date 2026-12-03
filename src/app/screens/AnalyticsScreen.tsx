import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Download,
  FileText,
  RefreshCw,
  Droplets,
  AlertTriangle,
  CheckCircle2,
  Sprout,
  Database,
  Usb,
  Cloud,
  Zap,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import logoImg from "../../assets/logo.png";
import { PaginatedLogContainer } from "../components/PaginatedLogContainer";
import { LogFilterBar } from "../components/LogFilterBar";
import {
  generateNPKSoilPDFReport,
  getMoistureStatus,
  getPhStatus,
  getCombinedSoilStatus,
} from "../services/pdfReportService";
import { getOfflineRecords } from "../services/indexedDbService";
import {
  HISTORY_START_DATE,
  LOG_PAGE_SIZE,
  fetchReadingLogsPage,
  getAvailableFirebaseDates,
  computePageForDateAndHour,
  formatShortDateId,
  type LogGranularity,
  type SortOrder,
  type FirebaseReadingRow,
} from "../services/firebaseHistoryService";
import { hapticLight, hapticSuccess } from "../services/hapticsService";
import { getActiveUser } from "../utils/authHelper";

export interface SoilDataPoint {
  time: string;
  date?: string;
  moisture: number;
  ph: number;
  suhu?: number;
  ec?: number;
  n?: number;
  p?: number;
  k?: number;
  valveStatus?: "OPEN" | "CLOSED";
  hadValveOpen?: boolean;
  openWindowLabel?: string;
  debitDeltaMl?: number;
}

const chartModes = [
  { id: "all", label: "Gabungan" },
  { id: "moisture", label: "Kelembaban" },
  { id: "suhu", label: "Suhu" },
  { id: "ph", label: "pH" },
  { id: "n", label: "Nitrogen" },
];

const eventFilters = [
  { id: "all", label: "Semua" },
  { id: "valve", label: "Katup / Air" },
  { id: "warning", label: "Peringatan" },
  { id: "optimal", label: "Optimal" },
] as const;

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div
        style={{
          background: "#1E293B",
          borderRadius: "12px",
          padding: "10px 14px",
          boxShadow: "0px 4px 12px rgba(0,0,0,0.22)",
          fontFamily: "'Inter', sans-serif",
          color: "#FFF",
        }}
      >
        <p style={{ fontSize: "11px", color: "#94A3B8", marginBottom: "6px", fontWeight: 600 }}>{label}</p>
        {payload.map((p: any) => {
          const metricLabel =
            p.name === "moisture"
              ? "Kelembaban"
              : p.name === "suhu"
              ? "Suhu"
              : p.name === "n"
              ? "Nitrogen"
              : "pH Tanah";
          const unit =
            p.name === "moisture"
              ? "%"
              : p.name === "suhu"
              ? "°C"
              : p.name === "n"
              ? " mg/kg"
              : "";
          return (
            <div key={p.name} style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "2px" }}>
              <span
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: p.color,
                  display: "inline-block",
                }}
              />
              <span style={{ fontSize: "12.5px", fontWeight: 600, color: "#F8FAFC" }}>
                {metricLabel}: {p.value}
                {unit}
              </span>
            </div>
          );
        })}
      </div>
    );
  }
  return null;
};

export function AnalyticsScreen() {
  const navigate = useNavigate();

  const [dataSource, setDataSource] = useState<"firebase" | "local">(() => {
    const saved = localStorage.getItem("iot_analytics_source");
    return saved === "local" ? "local" : "firebase";
  });

  // State Firebase (Mulai 25 Nov 2026 00:00 WIB)
  const [granularity, setGranularity] = useState<LogGranularity>("hour");
  const [dateFilter, setDateFilter] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [fbPage, setFbPage] = useState<number>(1);
  const [fbRows, setFbRows] = useState<FirebaseReadingRow[]>([]);
  const [fbTotalItems, setFbTotalItems] = useState<number>(0);
  const [fbTotalPages, setFbTotalPages] = useState<number>(1);
  const [fbDates, setFbDates] = useState<string[]>([HISTORY_START_DATE]);
  const [isLoadingFb, setIsLoadingFb] = useState<boolean>(false);

  // State Rekaman USB Serial Lokal (IndexedDB)
  const [localPoints, setLocalPoints] = useState<SoilDataPoint[]>([]);
  const [localPage, setLocalPage] = useState<number>(1);
  const [isLoadingLocal, setIsLoadingLocal] = useState<boolean>(false);

  const [activeChartMode, setActiveChartMode] = useState<"all" | "moisture" | "suhu" | "ph" | "n">("all");
  const [eventFilter, setEventFilter] = useState<"all" | "valve" | "warning" | "optimal">("all");
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadFirebaseHistory = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingFb(true);
      try {
        const res = await fetchReadingLogsPage({
          granularity,
          dateFilter,
          sortOrder,
          page: fbPage,
          pageSize: LOG_PAGE_SIZE,
          forceRefresh,
        });
        setFbRows(res.items);
        setFbTotalItems(res.totalItems);
        setFbTotalPages(res.totalPages);
        setFbDates(res.availableDates);
        if (res.page !== fbPage) setFbPage(res.page);
        if (forceRefresh) {
          hapticSuccess();
          setToastMessage("Data Analitik diperbarui langsung dari Firebase RTDB!");
        }
      } catch (err) {
        console.warn("Gagal memuat data Firebase:", err);
        setToastMessage("Gagal memuat data Firebase.");
      } finally {
        setIsLoadingFb(false);
      }
    },
    [granularity, dateFilter, sortOrder, fbPage]
  );

  const loadIndexedDBHistory = useCallback(async () => {
    setIsLoadingLocal(true);
    try {
      const records = await getOfflineRecords({ limit: 1000 });
      const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
      const mapped: SoilDataPoint[] = sorted.map((rec) => ({
        time: new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).format(new Date(rec.timestamp)),
        date: new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "2-digit",
          month: "short",
        }).format(new Date(rec.timestamp)),
        moisture: Number(rec.moisture.toFixed(1)),
        ph: Number(rec.ph.toFixed(2)),
        suhu: rec.temperature ? Number(rec.temperature.toFixed(1)) : undefined,
        ec: rec.ec ? rec.ec : undefined,
        n: rec.nitrogen ? rec.nitrogen : undefined,
        p: rec.phosphorus ? rec.phosphorus : undefined,
        k: rec.potassium ? rec.potassium : undefined,
      }));
      setLocalPoints(mapped);
    } catch (err) {
      console.warn("Gagal memuat riwayat IndexedDB:", err);
    } finally {
      setIsLoadingLocal(false);
    }
  }, []);

  useEffect(() => {
    if (dataSource === "firebase") {
      loadFirebaseHistory(false);
    } else {
      loadIndexedDBHistory();
    }
  }, [dataSource, loadFirebaseHistory, loadIndexedDBHistory]);

  useEffect(() => {
    localStorage.setItem("iot_analytics_source", dataSource);
  }, [dataSource]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleQuickJumpHour = async (hour: number) => {
    const dates =
      dateFilter !== "all"
        ? [dateFilter]
        : fbDates.length > 0
        ? fbDates
        : await getAvailableFirebaseDates();
    const targetDate = dateFilter !== "all" ? dateFilter : dates[0] || HISTORY_START_DATE;
    const targetPage = computePageForDateAndHour({
      granularity,
      targetDate,
      targetHour: hour,
      dates,
      sortOrder,
      pageSize: LOG_PAGE_SIZE,
    });
    setFbPage(targetPage);
    setToastMessage(`Melompat ke ${formatShortDateId(targetDate)} pukul ${String(hour).padStart(2, "0")}:00 WIB (Slide ${targetPage})`);
  };

  // Konversi baris aktif (maks 20 baris di slide) menjadi SoilDataPoint untuk Grafik, KPI, & Ekspor
  const activeSlidePoints: SoilDataPoint[] = useMemo(() => {
    if (dataSource === "firebase") {
      const valid = fbRows.filter((r) => r.hasData);
      return valid.map((r) => ({
        time: `${r.timeLabel} (${r.dateLabel})`,
        date: r.dateLabel,
        moisture: r.avgMoisture,
        ph: r.ph,
        suhu: r.temperature,
        ec: r.ec,
        n: r.n,
        p: r.p,
        k: r.k,
        valveStatus: r.valveStatus,
        hadValveOpen: r.hadValveOpen,
        openWindowLabel: r.openWindowLabel,
        debitDeltaMl: r.debitDeltaMl,
      }));
    }

    const start = (localPage - 1) * LOG_PAGE_SIZE;
    return localPoints.slice(start, start + LOG_PAGE_SIZE);
  }, [dataSource, fbRows, localPoints, localPage]);

  const chartPoints = useMemo(() => {
    if (dataSource === "firebase" && sortOrder === "desc") {
      return [...activeSlidePoints].reverse();
    }
    return activeSlidePoints;
  }, [activeSlidePoints, dataSource, sortOrder]);

  // Filter status untuk kartu log di slide aktif (tanpa merusak paginasi 20 baris dari DB)
  const filteredSlideLogs = useMemo(() => {
    return activeSlidePoints.filter((pt) => {
      if (eventFilter === "all") return true;
      if (eventFilter === "valve") return pt.valveStatus === "OPEN" || pt.hadValveOpen;
      if (eventFilter === "warning") return pt.moisture < 50 || pt.moisture > 80 || pt.ph < 6.0 || pt.ph > 7.5;
      if (eventFilter === "optimal") return pt.moisture >= 50 && pt.moisture <= 80 && pt.ph >= 6.0 && pt.ph <= 7.5;
      return true;
    });
  }, [activeSlidePoints, eventFilter]);

  const avgMoisture =
    activeSlidePoints.length > 0
      ? (activeSlidePoints.reduce((acc, curr) => acc + curr.moisture, 0) / activeSlidePoints.length).toFixed(1)
      : "0.0";
  const avgPH =
    activeSlidePoints.length > 0
      ? (activeSlidePoints.reduce((acc, curr) => acc + curr.ph, 0) / activeSlidePoints.length).toFixed(2)
      : "0.00";
  const tempPoints = activeSlidePoints.filter((pt) => pt.suhu !== undefined);
  const avgSuhu =
    tempPoints.length > 0
      ? (tempPoints.reduce((acc, curr) => acc + (curr.suhu || 0), 0) / tempPoints.length).toFixed(1)
      : "--";
  const nPoints = activeSlidePoints.filter((pt) => pt.n !== undefined);
  const avgN =
    nPoints.length > 0
      ? Math.round(nPoints.reduce((acc, curr) => acc + (curr.n || 0), 0) / nPoints.length).toString()
      : "--";

  const activePeriodLabel =
    dataSource === "firebase"
      ? `Firebase_${granularity}_Slide${fbPage}`
      : `Rekaman_USB_Slide${localPage}`;

  const handleExportCSV = () => {
    if (activeSlidePoints.length === 0) {
      setToastMessage("Tidak ada data pada slide aktif untuk diekspor.");
      return;
    }
    hapticSuccess();
    const activeUser = getActiveUser();
    const operatorName = activeUser.namaLengkap || "Operator Lapangan";
    let csvContent = "Waktu,Kelembaban (%),Kategori Kelembaban,pH Tanah,Kategori pH,Suhu (C),Nitrogen (mg/kg),Debit Air (+mL),Status Evaluasi,Katup,Operator\n";
    activeSlidePoints.forEach((row) => {
      const mStat = getMoistureStatus(row.moisture);
      const pStat = getPhStatus(row.ph);
      const evalStat = getCombinedSoilStatus(row.moisture, row.ph).replace(/,/g, " &");
      const valveStr = row.valveStatus === "OPEN" ? "OPEN" : row.hadValveOpen ? "ALIRAN" : "CLOSED";
      csvContent += `"${row.time}",${row.moisture},${mStat},${row.ph},${pStat},${row.suhu ?? "-"},${row.n ?? "-"},${row.debitDeltaMl ?? 0},${evalStat},${valveStr},"${operatorName}"\n`;
    });

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Riwayat_ALLIUM_SMART_${activePeriodLabel}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setToastMessage(`Data CSV Slide (${operatorName}) berhasil diunduh!`);
  };

  const handleExportPDF = () => {
    if (activeSlidePoints.length === 0) {
      setToastMessage("Tidak ada data pada slide aktif untuk dicetak.");
      return;
    }
    hapticSuccess();
    setIsExportingPDF(true);
    try {
      const activeUser = getActiveUser();
      const operatorName = activeUser.namaLengkap || (activeUser as any).name || "Operator Lapangan";
      generateNPKSoilPDFReport(activeSlidePoints, activePeriodLabel, operatorName);
      setToastMessage("Laporan PDF resmi berhasil dicetak & diunduh!");
    } catch (err) {
      console.error("Gagal mencetak PDF:", err);
      setToastMessage("Gagal membuat laporan PDF.");
    } finally {
      setIsExportingPDF(false);
    }
  };

  const localTotalPages = Math.max(1, Math.ceil(localPoints.length / LOG_PAGE_SIZE));

  return (
    <div
      style={{
        minHeight: "var(--app-min-h, 100dvh)",
        background: "var(--bg-app)",
        fontFamily: "'Inter', sans-serif",
        paddingBottom: "calc(92px + env(safe-area-inset-bottom, 0px))",
        position: "relative",
        overflowX: "clip",
      }}
    >
      {/* Top App Bar */}
      <div
        className="vigna-topbar"
        style={{
          padding: "16px 16px 14px",
          background: "var(--bg-card)",
          boxShadow: "var(--glow-card)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
          <img
            src={logoImg}
            alt="ALLIUM SMART"
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "50%",
              border: "1.5px solid #22C55E",
              objectFit: "cover",
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <span style={{ fontSize: "clamp(16px, 4.4vw, 19px)", fontWeight: 800, color: "var(--text-primary)", display: "block", lineHeight: 1.15 }}>
              Riwayat & Analitik Sensor
            </span>
            <span style={{ fontSize: "11px", color: "var(--text-muted)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              Data Asli Firebase RTDB (Mulai 25 Nov 2026 00:00)
            </span>
          </div>
        </div>
      </div>

      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "14px", maxWidth: "100%" }}>
        {/* Data Source Switcher: Cloud Firebase RTDB vs Rekaman USB (IndexedDB) */}
        <div
          style={{
            background: "var(--bg-card)",
            borderRadius: "16px",
            padding: "12px",
            boxShadow: "var(--glow-card)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            minWidth: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Database size={15} color="#10B981" />
              <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--text-primary)" }}>
                Sumber Data Database
              </span>
            </div>
            {dataSource === "local" && (
              <button
                onClick={() => {
                  hapticLight();
                  loadIndexedDBHistory();
                  setToastMessage("Riwayat USB IndexedDB diperbarui!");
                }}
                style={{
                  background: "var(--bg-hover)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "3px 8px",
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <RefreshCw size={11} className={isLoadingLocal ? "animate-spin" : ""} />
                Segarkan ({localPoints.length})
              </button>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "6px",
              background: "var(--bg-hover)",
              padding: "3px",
              borderRadius: "10px",
            }}
          >
            <button
              onClick={() => {
                hapticLight();
                setDataSource("firebase");
              }}
              style={{
                background: dataSource === "firebase" ? "var(--bg-card)" : "transparent",
                color: dataSource === "firebase" ? "#10B981" : "var(--text-muted)",
                border: "none",
                borderRadius: "8px",
                padding: "8px 10px",
                fontSize: "12px",
                fontWeight: dataSource === "firebase" ? 700 : 500,
                cursor: "pointer",
                boxShadow: dataSource === "firebase" ? "0 2px 6px rgba(0,0,0,0.08)" : "none",
                transition: "all 0.2s",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
              }}
            >
              <Cloud size={14} />
              Cloud Firebase
            </button>
            <button
              onClick={() => {
                hapticLight();
                setDataSource("local");
                loadIndexedDBHistory();
              }}
              style={{
                background: dataSource === "local" ? "var(--bg-card)" : "transparent",
                color: dataSource === "local" ? "#3B82F6" : "var(--text-muted)",
                border: "none",
                borderRadius: "8px",
                padding: "8px 10px",
                fontSize: "12px",
                fontWeight: dataSource === "local" ? 700 : 500,
                cursor: "pointer",
                boxShadow: dataSource === "local" ? "0 2px 6px rgba(0,0,0,0.08)" : "none",
                transition: "all 0.2s",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
              }}
            >
              <Usb size={14} />
              Rekaman USB ({localPoints.length})
            </button>
          </div>

          {dataSource === "firebase" ? (
            <LogFilterBar<LogGranularity>
              granularityOptions={[
                { id: "minute", label: "Per Menit" },
                { id: "hour", label: "Per Jam" },
                { id: "day", label: "Per Hari" },
              ]}
              activeGranularity={granularity}
              onGranularityChange={(g) => {
                setGranularity(g);
                setFbPage(1);
              }}
              availableDates={fbDates}
              dateFilter={dateFilter}
              onDateFilterChange={(d) => {
                setDateFilter(d);
                setFbPage(1);
              }}
              sortOrder={sortOrder}
              onSortOrderChange={(s) => {
                setSortOrder(s);
                setFbPage(1);
              }}
              onQuickJumpHour={handleQuickJumpHour}
              onRefreshLive={() => loadFirebaseHistory(true)}
              isRefreshing={isLoadingFb}
              accentColor="#3B82F6"
            />
          ) : (
            localPoints.length === 0 && (
              <div
                style={{
                  background: "rgba(249, 115, 22, 0.1)",
                  border: "1px solid rgba(249, 115, 22, 0.3)",
                  borderRadius: "10px",
                  padding: "8px 10px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <span style={{ fontSize: "11.5px", color: "#F97316", fontWeight: 500 }}>
                  Belum ada rekaman USB lokal di IndexedDB.
                </span>
                <button
                  onClick={() => navigate("/offline")}
                  style={{
                    background: "#F97316",
                    color: "white",
                    border: "none",
                    borderRadius: "7px",
                    padding: "4px 8px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <Usb size={11} /> Buka Tab USB
                </button>
              </div>
            )
          )}
        </div>

        {/* Chart Card */}
        <div
          style={{
            background: "var(--bg-card)",
            borderRadius: "16px",
            padding: "18px 16px 12px",
            boxShadow: "var(--glow-card)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", flexWrap: "wrap", gap: "8px" }}>
            <div>
              <span style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary)", display: "block" }}>
                Grafik Parameter (Slide {dataSource === "firebase" ? fbPage : localPage})
              </span>
              <span style={{ fontSize: "10.5px", color: "var(--text-muted)" }}>
                Menampilkan {chartPoints.length} titik aktif pada slide ini
              </span>
            </div>

            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", background: "var(--bg-hover)", borderRadius: "10px", padding: "3px" }}>
              {chartModes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    hapticLight();
                    setActiveChartMode(m.id as any);
                  }}
                  style={{
                    background: activeChartMode === m.id ? "var(--bg-card)" : "transparent",
                    color: activeChartMode === m.id ? "#3B82F6" : "var(--text-muted)",
                    border: "none",
                    borderRadius: "8px",
                    padding: "4px 8px",
                    fontSize: "11px",
                    fontWeight: activeChartMode === m.id ? 700 : 500,
                    cursor: "pointer",
                    boxShadow: activeChartMode === m.id ? "0px 2px 4px rgba(0,0,0,0.06)" : "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ width: "100%", height: 210 }}>
            {chartPoints.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartPoints} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorMoisture" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorPH" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorSuhu" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EF4444" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorNitrogen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#7C3AED" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                  <XAxis dataKey="time" stroke="var(--text-muted)" fontSize={10} tickLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={10} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />

                  {activeChartMode === "all" && (
                    <>
                      <Area type="monotone" dataKey="moisture" name="moisture" stroke="#3B82F6" strokeWidth={2.5} fillOpacity={1} fill="url(#colorMoisture)" />
                      <Area type="monotone" dataKey="ph" name="ph" stroke="#10B981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorPH)" />
                    </>
                  )}

                  {activeChartMode === "moisture" && (
                    <Area type="monotone" dataKey="moisture" name="moisture" stroke="#3B82F6" strokeWidth={2.5} fillOpacity={1} fill="url(#colorMoisture)" />
                  )}

                  {activeChartMode === "suhu" && (
                    <Area type="monotone" dataKey="suhu" name="suhu" stroke="#EF4444" strokeWidth={2.5} fillOpacity={1} fill="url(#colorSuhu)" />
                  )}

                  {activeChartMode === "ph" && (
                    <Area type="monotone" dataKey="ph" name="ph" stroke="#10B981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorPH)" />
                  )}

                  {activeChartMode === "n" && (
                    <Area type="monotone" dataKey="n" name="n" stroke="#7C3AED" strokeWidth={2.5} fillOpacity={1} fill="url(#colorNitrogen)" />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: "12px" }}>
                {isLoadingFb || isLoadingLocal ? "Mengambil data grafik dari database..." : "Belum ada titik grafik pada slide ini."}
              </div>
            )}
          </div>
        </div>

        {/* Summary Metric Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              minWidth: 0,
            }}
          >
            <p style={{ fontSize: "12px", color: "var(--text-muted)", marginBottom: "4px" }}>Rata-rata Kelembaban</p>
            <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
              <span style={{ fontSize: "clamp(22px, 6vw, 28px)", fontWeight: 800, color: "var(--text-primary)" }}>{avgMoisture}</span>
              <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-muted)" }}>%</span>
            </div>
            <span
              style={{
                fontSize: "11px",
                color: getMoistureStatus(Number(avgMoisture)) === "Optimal" ? "#16A34A" : "#F97316",
                fontWeight: 600,
              }}
            >
              {activeSlidePoints.length > 0
                ? getMoistureStatus(Number(avgMoisture)) === "Optimal"
                  ? "Tercatat Stabil (Optimal)"
                  : `Status: ${getMoistureStatus(Number(avgMoisture))}`
                : "Menunggu data"}
            </span>
          </div>

          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              minWidth: 0,
            }}
          >
            <p style={{ fontSize: "12px", color: "var(--text-muted)", marginBottom: "4px" }}>Rata-rata pH Tanah</p>
            <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
              <span style={{ fontSize: "clamp(22px, 6vw, 28px)", fontWeight: 800, color: "var(--text-primary)" }}>{avgPH}</span>
              <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-muted)" }}>pH</span>
            </div>
            <span
              style={{
                fontSize: "11px",
                color: getPhStatus(Number(avgPH)) === "Netral" ? "#16A34A" : "#F97316",
                fontWeight: 600,
              }}
            >
              {activeSlidePoints.length > 0
                ? getPhStatus(Number(avgPH)) === "Netral"
                  ? "Kondisi Netral Optimal"
                  : `Kondisi Tanah ${getPhStatus(Number(avgPH))}`
                : "Menunggu data"}
            </span>
          </div>

          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              minWidth: 0,
            }}
          >
            <p style={{ fontSize: "12px", color: "var(--text-muted)", marginBottom: "4px" }}>Rata-rata Suhu Tanah</p>
            <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
              <span style={{ fontSize: "clamp(22px, 6vw, 28px)", fontWeight: 800, color: "var(--text-primary)" }}>{avgSuhu}</span>
              <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-muted)" }}>°C</span>
            </div>
            <span
              style={{
                fontSize: "11px",
                color: avgSuhu !== "--" && Number(avgSuhu) <= 32 ? "#16A34A" : "#F97316",
                fontWeight: 600,
              }}
            >
              {avgSuhu !== "--" ? (Number(avgSuhu) <= 32 ? "Suhu Tanah Ideal" : "Cukup Panas") : "Menunggu data"}
            </span>
          </div>

          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              minWidth: 0,
            }}
          >
            <p style={{ fontSize: "12px", color: "var(--text-muted)", marginBottom: "4px" }}>Rata-rata Nitrogen (N)</p>
            <div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
              <span style={{ fontSize: "clamp(22px, 6vw, 28px)", fontWeight: 800, color: "var(--text-primary)" }}>{avgN}</span>
              <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-muted)" }}>mg/kg</span>
            </div>
            <span
              style={{
                fontSize: "11px",
                color: avgN !== "--" && Number(avgN) >= 30 ? "#16A34A" : "#F97316",
                fontWeight: 600,
              }}
            >
              {avgN !== "--" ? (Number(avgN) >= 30 ? "Kadar N Cukup" : "Perlu Pupuk N") : "Menunggu data"}
            </span>
          </div>
        </div>

        {/* Log Pembacaan & Kejadian Tanah (20 Baris per Slide) */}
        <div
          style={{
            background: "var(--bg-card)",
            borderRadius: "18px",
            padding: "16px",
            boxShadow: "var(--glow-card)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <div>
              <span style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary)", display: "block" }}>
                Log Pembacaan & Kejadian Tanah
              </span>
              <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                Diambil langsung dari database • Maks 20 baris per slide
              </span>
            </div>

            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <button
                onClick={handleExportCSV}
                title="Ekspor slide aktif ke format CSV / Excel"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  background: "var(--bg-hover)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "6px 10px",
                  fontSize: "11.5px",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  cursor: "pointer",
                }}
              >
                <Download size={13} color="#3B82F6" />
                CSV
              </button>
              <button
                onClick={handleExportPDF}
                disabled={isExportingPDF}
                title="Cetak & Unduh Laporan PDF Resmi (A4)"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "5px",
                  background: "linear-gradient(135deg, #1D4ED8 0%, #3B82F6 100%)",
                  border: "none",
                  borderRadius: "8px",
                  padding: "6px 12px",
                  fontSize: "11.5px",
                  fontWeight: 700,
                  color: "white",
                  cursor: isExportingPDF ? "not-allowed" : "pointer",
                  boxShadow: "0 2px 8px rgba(59, 130, 246, 0.35)",
                }}
              >
                {isExportingPDF ? <RefreshCw size={13} className="animate-spin" /> : <FileText size={13} />}
                {isExportingPDF ? "Mencetak..." : "Cetak PDF"}
              </button>
            </div>
          </div>

          {/* Filter Kategori Kondisi pada Slide Aktif */}
          <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "2px" }}>
            {eventFilters.map((ef) => {
              const isSel = eventFilter === ef.id;
              return (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => {
                    hapticLight();
                    setEventFilter(ef.id);
                  }}
                  style={{
                    padding: "4px 10px",
                    borderRadius: "8px",
                    border: isSel ? "1px solid #3B82F6" : "1px solid var(--border-subtle)",
                    background: isSel ? "rgba(59, 130, 246, 0.12)" : "var(--bg-app)",
                    color: isSel ? "#2563EB" : "var(--text-muted)",
                    fontSize: "11px",
                    fontWeight: isSel ? 700 : 500,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {ef.label}
                </button>
              );
            })}
          </div>

          <PaginatedLogContainer
            page={dataSource === "firebase" ? fbPage : localPage}
            totalPages={dataSource === "firebase" ? fbTotalPages : localTotalPages}
            totalItems={dataSource === "firebase" ? fbTotalItems : localPoints.length}
            pageSize={LOG_PAGE_SIZE}
            currentCount={dataSource === "firebase" ? fbRows.length : activeSlidePoints.length}
            isLoading={dataSource === "firebase" ? isLoadingFb : isLoadingLocal}
            onPageChange={(nextP) => {
              if (dataSource === "firebase") setFbPage(nextP);
              else setLocalPage(nextP);
            }}
            itemLabel="baris log"
            emptyMessage="Tidak ada data pembacaan pada slide ini."
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {filteredSlideLogs.length > 0 ? (
                filteredSlideLogs.map((log, idx) => {
                  const isValve = log.valveStatus === "OPEN" || log.hadValveOpen;
                  const isWarn = log.moisture < 50 || log.moisture > 80 || log.ph < 6.0 || log.ph > 7.5;
                  const IconComp = isValve ? Zap : isWarn ? AlertTriangle : log.moisture >= 60 ? Droplets : Sprout;
                  const iconColor = isValve ? "#16A34A" : isWarn ? "#F97316" : "#3B82F6";
                  const iconBg = isValve ? "rgba(34, 197, 94, 0.14)" : isWarn ? "rgba(249, 115, 22, 0.14)" : "rgba(59, 130, 246, 0.12)";

                  return (
                    <div
                      key={`${log.time}_${idx}`}
                      style={{
                        background: "var(--bg-app)",
                        borderRadius: "14px",
                        padding: "11px 13px",
                        border: isValve ? "1px solid rgba(34, 197, 94, 0.35)" : "1px solid var(--border-subtle)",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "12px",
                      }}
                    >
                      <div
                        style={{
                          background: iconBg,
                          borderRadius: "10px",
                          padding: "8px",
                          color: iconColor,
                          flexShrink: 0,
                        }}
                      >
                        <IconComp size={17} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "3px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--text-heading)", fontFamily: "monospace" }}>
                            {log.time} WIB
                          </span>
                          {isValve ? (
                            <span
                              style={{
                                fontSize: "9.5px",
                                fontWeight: 800,
                                padding: "2px 7px",
                                borderRadius: "6px",
                                background: "rgba(34, 197, 94, 0.16)",
                                color: "#16A34A",
                              }}
                            >
                              {log.openWindowLabel ? `OPEN (${log.openWindowLabel})` : "SOLENOID AKTIF"}
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: "9.5px",
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: "6px",
                                background: isWarn ? "rgba(249, 115, 22, 0.15)" : "rgba(16, 185, 129, 0.14)",
                                color: isWarn ? "#EA580C" : "#059669",
                              }}
                            >
                              {getCombinedSoilStatus(log.moisture, log.ph)}
                            </span>
                          )}
                        </div>
                        <p style={{ fontSize: "12px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.45 }}>
                          Kelembaban <strong>{log.moisture}%</strong> • pH <strong>{log.ph}</strong>
                          {log.suhu !== undefined ? ` • Suhu ${log.suhu}°C` : ""}
                          {log.n !== undefined ? ` • N ${log.n} mg/kg` : ""}
                          {log.debitDeltaMl && log.debitDeltaMl > 0 ? ` • Air +${log.debitDeltaMl} mL` : ""}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div style={{ textAlign: "center", padding: "18px", fontSize: "12px", color: "var(--text-muted)" }}>
                  Tidak ada baris pada slide ini yang cocok dengan filter kategori "{eventFilters.find((e) => e.id === eventFilter)?.label}".
                </div>
              )}
            </div>
          </PaginatedLogContainer>
        </div>
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            style={{
              position: "fixed",
              top: "24px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 9999,
              background: "#1E293B",
              color: "white",
              padding: "12px 20px",
              borderRadius: "12px",
              fontSize: "13px",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "10px",
              boxShadow: "0 10px 25px rgba(0,0,0,0.25)",
              border: "1px solid rgba(255,255,255,0.1)",
              maxWidth: "90%",
            }}
          >
            <CheckCircle2 size={18} color="#22C55E" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
