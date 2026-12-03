import { useState, useEffect, useCallback } from "react";
import {
  Zap,
  Droplets,
  Clock,
  ArrowRight,
  Activity,
  CheckCircle2,
  Eye,
  Database,
  RefreshCw,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import logoImg from "../../assets/logo.png";
import { BottomNav } from "../components/BottomNav";
import { PaginatedLogContainer } from "../components/PaginatedLogContainer";
import { LogFilterBar } from "../components/LogFilterBar";
import {
  HISTORY_START_DATE,
  LOG_PAGE_SIZE,
  fetchValveLogsPage,
  getAvailableFirebaseDates,
  computePageForDateAndHour,
  formatDurationId,
  formatShortDateId,
  resetFirebaseHistoryCache,
  type ValveLogViewMode,
  type SortOrder,
  type ValveSessionEvent,
  type FirebaseReadingRow,
} from "../services/firebaseHistoryService";
import { getSavedFirebaseConfig } from "../services/firebaseService";
import { hapticLight, hapticSuccess } from "../services/hapticsService";

interface LiveValveStatus {
  ValveStatus: string;
  Debit: number;
  TotalDebit: number;
  AvgMoisture: number;
  DateTime: string;
}

export function ScheduleScreen() {
  const [viewMode, setViewMode] = useState<ValveLogViewMode>("sessions");
  const [selectedDate, setSelectedDate] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [page, setPage] = useState<number>(1);
  const [availableDates, setAvailableDates] = useState<string[]>([HISTORY_START_DATE]);

  const [sessionItems, setSessionItems] = useState<ValveSessionEvent[]>([]);
  const [intervalItems, setIntervalItems] = useState<FirebaseReadingRow[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [summary, setSummary] = useState<{
    totalOpenSessions: number;
    totalPulseEvents: number;
    totalWaterMl: number;
    totalDurationSec: number;
    lastEvent: ValveSessionEvent | null;
  }>({
    totalOpenSessions: 0,
    totalPulseEvents: 0,
    totalWaterMl: 0,
    totalDurationSec: 0,
    lastEvent: null,
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [liveStatus, setLiveStatus] = useState<LiveValveStatus | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // Polling live status katup langsung dari Firebase (/test_kalibrasi/latest.json)
  useEffect(() => {
    let active = true;
    const baseUrl = (
      getSavedFirebaseConfig().databaseURL ||
      "https://agriculture-esp32-2f547-default-rtdb.asia-southeast1.firebasedatabase.app"
    ).replace(/\/$/, "");

    const pollLive = async () => {
      try {
        const res = await fetch(`${baseUrl}/test_kalibrasi/latest.json`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (json && active) setLiveStatus(json);
      } catch {
        // ignore intermittent network hiccup
      }
    };

    pollLive();
    const id = setInterval(pollLive, 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const loadValveLogs = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      try {
        const result = await fetchValveLogsPage({
          viewMode,
          dateFilter: selectedDate,
          sortOrder,
          page,
          pageSize: LOG_PAGE_SIZE,
          forceRefresh,
        });

        setSummary(result.summary);

        if (viewMode === "sessions" && result.sessions) {
          setSessionItems(result.sessions.items);
          setIntervalItems([]);
          setTotalItems(result.sessions.totalItems);
          setTotalPages(result.sessions.totalPages);
          setAvailableDates(result.sessions.availableDates);
          if (result.sessions.page !== page) setPage(result.sessions.page);
        } else if (result.rows) {
          setIntervalItems(result.rows.items);
          setSessionItems([]);
          setTotalItems(result.rows.totalItems);
          setTotalPages(result.rows.totalPages);
          setAvailableDates(result.rows.availableDates);
          if (result.rows.page !== page) setPage(result.rows.page);
        }

        if (forceRefresh) {
          hapticSuccess();
          setToastMessage("Data Log Solenoid Valve berhasil disinkronkan dari Firebase RTDB!");
        }
      } catch (err) {
        console.warn("Gagal memuat Log Solenoid Valve:", err);
        setToastMessage("Gagal memuat log dari Firebase. Periksa koneksi internet.");
      } finally {
        setIsLoading(false);
      }
    },
    [viewMode, selectedDate, sortOrder, page]
  );

  useEffect(() => {
    loadValveLogs(false);
  }, [loadValveLogs]);

  const handleModeChange = (nextMode: ValveLogViewMode) => {
    setViewMode(nextMode);
    setPage(1);
  };

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setPage(1);
  };

  const handleSortOrderChange = (nextOrder: SortOrder) => {
    setSortOrder(nextOrder);
    setPage(1);
  };

  const handleJumpHour = async (hour: number) => {
    const dates =
      selectedDate !== "all"
        ? [selectedDate]
        : availableDates.length > 0
        ? availableDates
        : await getAvailableFirebaseDates();
    const targetDate = selectedDate !== "all" ? selectedDate : dates[0] || HISTORY_START_DATE;
    const targetPage = computePageForDateAndHour({
      granularity: viewMode,
      targetDate,
      targetHour: hour,
      dates,
      sortOrder,
      pageSize: LOG_PAGE_SIZE,
    });
    setPage(targetPage);
    setToastMessage(`Melompat ke ${formatShortDateId(targetDate)} pukul ${String(hour).padStart(2, "0")}:00 WIB (Slide ${targetPage})`);
  };

  const handleInspectEventMinute = (ev: ValveSessionEvent) => {
    hapticLight();
    const hourNum = parseInt(ev.openTime.slice(0, 2), 10) || 0;
    const minNum = parseInt(ev.openTime.slice(3, 5), 10) || 0;
    const minutePage = Math.floor((hourNum * 60 + minNum) / LOG_PAGE_SIZE) + 1;
    setSelectedDate(ev.date);
    setSortOrder("asc");
    setViewMode("minute");
    setPage(minutePage);
    setToastMessage(`Menampilkan menit kejadian ${ev.dateLabel} pukul ${ev.openTime} WIB`);
  };

  const handleHardRescan = async () => {
    await resetFirebaseHistoryCache();
    await loadValveLogs(true);
  };

  const isValveOpenLive = String(liveStatus?.ValveStatus || "").toUpperCase() === "OPEN";
  const lastEvent = summary.lastEvent;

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
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          position: "sticky",
          top: 0,
          zIndex: 40,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 200px" }}>
          <img
            src={logoImg}
            alt="ALLIUM SMART"
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "50%",
              border: "2px solid #22C55E",
              objectFit: "cover",
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(16px, 4.4vw, 18px)", fontWeight: 800, color: "var(--text-heading)", margin: 0, lineHeight: 1.2 }}>
              Log Solenoid Valve
            </h1>
            <span style={{ fontSize: "11px", color: "var(--text-muted)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              Firebase RTDB • Mulai 25 Nov 2026 00:00 WIB
            </span>
          </div>
        </div>

        {/* Status Katup Live Badge */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "5px 10px",
            borderRadius: "20px",
            background: isValveOpenLive ? "rgba(34, 197, 94, 0.16)" : "var(--bg-hover)",
            border: `1px solid ${isValveOpenLive ? "#22C55E" : "var(--border-subtle)"}`,
            flexShrink: 0,
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: isValveOpenLive ? "#22C55E" : "#64748B",
            }}
          />
          <span
            style={{
              fontSize: "11px",
              fontWeight: 800,
              color: isValveOpenLive ? "#16A34A" : "var(--text-secondary)",
            }}
          >
            {isValveOpenLive ? "OPEN" : "CLOSED"}
          </span>
        </div>
      </div>

      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "14px", maxWidth: "100%" }}>
        {/* Ringkasan Eksekutif Katup Solenoid (Data Langsung dari Firebase) */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
          {/* Kartu 1: Status & Debit Live */}
          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--text-muted)" }}>
              <Zap size={14} color="#F59E0B" />
              <span>Katup Saat Ini (Live)</span>
            </div>
            <div style={{ fontSize: "18px", fontWeight: 800, color: isValveOpenLive ? "#16A34A" : "var(--text-heading)" }}>
              {isValveOpenLive ? "TERBUKA (OPEN)" : "TERTUTUP"}
            </div>
            <span style={{ fontSize: "10.5px", color: "var(--text-muted)" }}>
              Debit: <strong>{liveStatus?.Debit !== undefined ? `${liveStatus.Debit.toFixed(2)} L/m` : "0.00 L/m"}</strong> •{" "}
              {liveStatus?.DateTime ? liveStatus.DateTime.slice(11) : "--"}
            </span>
          </div>

          {/* Kartu 2: Total Kejadian Buka */}
          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--text-muted)" }}>
              <Activity size={14} color="#10B981" />
              <span>Total Aktivitas Buka</span>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
              <span style={{ fontSize: "20px", fontWeight: 800, color: "#10B981" }}>
                {summary.totalOpenSessions} Sesi
              </span>
              {summary.totalPulseEvents > 0 && (
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#3B82F6" }}>
                  +{summary.totalPulseEvents} Pulsa
                </span>
              )}
            </div>
            <span style={{ fontSize: "10.5px", color: "var(--text-muted)" }}>
              Total Durasi: <strong>{formatDurationId(summary.totalDurationSec)}</strong>
            </span>
          </div>

          {/* Kartu 3: Total Volume Air */}
          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--text-muted)" }}>
              <Droplets size={14} color="#3B82F6" />
              <span>Volume Air Tersalurkan</span>
            </div>
            <div style={{ fontSize: "18px", fontWeight: 800, color: "#3B82F6" }}>
              {summary.totalWaterMl >= 1000
                ? `${(summary.totalWaterMl / 1000).toFixed(2)} L`
                : `${summary.totalWaterMl} mL`}
            </div>
            <span style={{ fontSize: "10.5px", color: "var(--text-muted)" }}>
              Total akumulasi: {summary.totalWaterMl.toLocaleString("id-ID")} mL
            </span>
          </div>

          {/* Kartu 4: Terakhir OPEN -> CLOSED */}
          <div
            onClick={() => lastEvent && handleInspectEventMinute(lastEvent)}
            title={lastEvent ? "Klik untuk melompat ke detail menit kejadian ini" : undefined}
            style={{
              background: "var(--bg-card)",
              borderRadius: "16px",
              padding: "14px",
              boxShadow: "var(--glow-card)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              cursor: lastEvent ? "pointer" : "default",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--text-muted)" }}>
              <Clock size={14} color="#8B5CF6" />
              <span>Buka / Aliran Terakhir</span>
            </div>
            <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--text-heading)", fontFamily: "monospace" }}>
              {lastEvent ? `${lastEvent.openTime} → ${lastEvent.closeTime.slice(0, 8)}` : "Belum ada"}
            </div>
            <span style={{ fontSize: "10.5px", color: lastEvent ? "#3B82F6" : "var(--text-muted)", fontWeight: lastEvent ? 600 : 400 }}>
              {lastEvent
                ? `${lastEvent.dateLabel} • Lengas ${lastEvent.moistureStart}%→${lastEvent.moistureEnd}% (Ketuk detail)`
                : "Menunggu data OPEN"}
            </span>
          </div>
        </div>

        {/* Kartu Utama Log Solenoid Valve */}
        <div
          style={{
            background: "var(--bg-card)",
            borderRadius: "18px",
            padding: "16px",
            border: "1px solid var(--border-subtle)",
            boxShadow: "var(--glow-card)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Database size={16} color="#10B981" />
              <div>
                <h2 style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-heading)", margin: 0 }}>
                  Riwayat Buka & Tutup Solenoid
                </h2>
                <p style={{ fontSize: "11px", color: "var(--text-muted)", margin: "1px 0 0" }}>
                  Sumber asli Firebase RTDB • Dibatasi 20 baris per slide agar ringan
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleHardRescan}
              disabled={isLoading}
              title="Hapus cache lokal & pindai ulang seluruh tanggal langsung dari Firebase RTDB"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                padding: "5px 10px",
                borderRadius: "9px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-hover)",
                color: "var(--text-secondary)",
                fontSize: "11px",
                fontWeight: 600,
                cursor: isLoading ? "wait" : "pointer",
              }}
            >
              <RefreshCw size={11} className={isLoading ? "animate-spin" : ""} />
              <span>Pindai Ulang DB</span>
            </button>
          </div>

          <LogFilterBar<ValveLogViewMode>
            granularityOptions={[
              { id: "sessions", label: "Sesi Open/Close" },
              { id: "minute", label: "Per Menit" },
              { id: "hour", label: "Per Jam" },
              { id: "day", label: "Per Hari" },
            ]}
            activeGranularity={viewMode}
            onGranularityChange={handleModeChange}
            availableDates={availableDates}
            dateFilter={selectedDate}
            onDateFilterChange={handleDateChange}
            sortOrder={sortOrder}
            onSortOrderChange={handleSortOrderChange}
            onRefreshLive={() => loadValveLogs(true)}
            isRefreshing={isLoading}
            onQuickJumpHour={handleJumpHour}
            accentColor="#10B981"
          />

          <PaginatedLogContainer
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={LOG_PAGE_SIZE}
            currentCount={viewMode === "sessions" ? sessionItems.length : intervalItems.length}
            onPageChange={setPage}
            isLoading={isLoading}
            itemLabel={viewMode === "sessions" ? "aktivitas katup" : "baris log"}
            emptyMessage="Tidak ditemukan catatan pembukaan Solenoid Valve pada rentang ini."
          >
            {/* TAMPILAN 1: SESI OPEN -> CLOSED (Timeline Lengkap) */}
            {viewMode === "sessions" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {sessionItems.map((ev) => {
                  const isOpenClose = ev.eventType === "OPEN_CLOSE";
                  return (
                    <div
                      key={ev.id}
                      style={{
                        background: "var(--bg-app)",
                        borderRadius: "14px",
                        padding: "13px 14px",
                        border: isOpenClose
                          ? "1.5px solid rgba(34, 197, 94, 0.35)"
                          : "1px solid var(--border-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span
                            style={{
                              fontSize: "10px",
                              fontWeight: 800,
                              padding: "3px 8px",
                              borderRadius: "6px",
                              background: isOpenClose ? "rgba(34, 197, 94, 0.16)" : "rgba(59, 130, 246, 0.15)",
                              color: isOpenClose ? "#16A34A" : "#2563EB",
                            }}
                          >
                            {isOpenClose ? "SOLENOID OPEN → CLOSED" : "PULSA ALIRAN AIR"}
                          </span>
                          <span style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--text-heading)" }}>
                            {ev.dateLabel}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleInspectEventMinute(ev)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            padding: "4px 9px",
                            borderRadius: "8px",
                            border: "1px solid var(--border-subtle)",
                            background: "var(--bg-card)",
                            color: "#3B82F6",
                            fontSize: "10.5px",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          <Eye size={12} /> Lihat Detail Menit
                        </button>
                      </div>

                      {/* Bar Waktu OPEN dan CLOSED yang Jelas */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
                          alignItems: "center",
                          gap: "6px",
                          background: "var(--bg-card)",
                          padding: "10px 10px",
                          borderRadius: "10px",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <span style={{ fontSize: "9.5px", color: "var(--text-muted)", display: "block", fontWeight: 600 }}>
                            WAKTU OPEN
                          </span>
                          <strong style={{ fontSize: "clamp(12px, 3.4vw, 14px)", fontFamily: "monospace", color: "#16A34A", wordBreak: "break-word" }}>
                            {ev.openTime} WIB
                          </strong>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0, paddingInline: "2px" }}>
                          <ArrowRight size={14} color="var(--text-muted)" />
                          <span style={{ fontSize: "10px", fontWeight: 700, color: "#10B981", whiteSpace: "nowrap" }}>
                            {formatDurationId(ev.durationSec)}
                          </span>
                        </div>

                        <div style={{ textAlign: "right", minWidth: 0 }}>
                          <span style={{ fontSize: "9.5px", color: "var(--text-muted)", display: "block", fontWeight: 600 }}>
                            WAKTU CLOSED
                          </span>
                          <strong style={{ fontSize: "clamp(12px, 3.4vw, 14px)", fontFamily: "monospace", color: "#EF4444", wordBreak: "break-word" }}>
                            {ev.closeTime} WIB
                          </strong>
                        </div>
                      </div>

                      {/* Statistik Perubahan Sensor & Debit */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "8px",
                          fontSize: "11px",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span>
                          💧 Air Masuk:{" "}
                          <strong style={{ color: "#3B82F6" }}>
                            +{ev.debitDeltaMl.toLocaleString("id-ID")} mL ({(ev.debitDeltaMl / 1000).toFixed(2)} L)
                          </strong>{" "}
                          {ev.maxDebit > 0 ? `• Puncak ${ev.maxDebit} L/m` : ""}
                        </span>
                        <span>
                          🌱 Lengas:{" "}
                          <strong>
                            {ev.moistureStart}% → {ev.moistureEnd}%
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* TAMPILAN 2: PER MENIT / PER JAM / PER HARI (20 Baris per Slide) */
              <div style={{ overflowX: "auto", maxWidth: "100%", WebkitOverflowScrolling: "touch" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11.5px", minWidth: "540px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border-subtle)", textAlign: "left", color: "var(--text-muted)" }}>
                      <th style={{ padding: "8px 6px" }}>Tanggal & Waktu</th>
                      <th style={{ padding: "8px 6px" }}>Status Katup</th>
                      <th style={{ padding: "8px 6px" }}>Waktu Open → Close</th>
                      <th style={{ padding: "8px 6px" }}>Durasi</th>
                      <th style={{ padding: "8px 6px" }}>Debit / Δ Air</th>
                      <th style={{ padding: "8px 6px" }}>Lengas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {intervalItems.map((r) => {
                      const isActive = r.hadValveOpen || r.valveStatus === "OPEN" || r.debitDeltaMl > 0;
                      return (
                        <tr
                          key={r.id}
                          style={{
                            borderBottom: "1px solid var(--border-subtle)",
                            background: isActive ? "rgba(16, 185, 129, 0.07)" : "transparent",
                          }}
                        >
                          <td style={{ padding: "9px 6px", whiteSpace: "nowrap" }}>
                            <div style={{ fontWeight: 700, color: "var(--text-heading)" }}>{r.timeLabel}</div>
                            <div style={{ fontSize: "10px", color: "var(--text-muted)" }}>{r.dateLabel}</div>
                          </td>
                          <td style={{ padding: "9px 6px" }}>
                            {!r.hasData ? (
                              <span style={{ fontSize: "10px", color: "var(--text-disabled)" }}>Tidak ada rekaman</span>
                            ) : r.valveStatus === "OPEN" ? (
                              <span
                                style={{
                                  fontSize: "10px",
                                  fontWeight: 800,
                                  padding: "3px 7px",
                                  borderRadius: "6px",
                                  background: "rgba(34, 197, 94, 0.16)",
                                  color: "#16A34A",
                                }}
                              >
                                OPEN {r.openCount > 1 ? `(${r.openCount}x)` : ""}
                              </span>
                            ) : r.debitDeltaMl > 0 ? (
                              <span
                                style={{
                                  fontSize: "10px",
                                  fontWeight: 800,
                                  padding: "3px 7px",
                                  borderRadius: "6px",
                                  background: "rgba(59, 130, 246, 0.15)",
                                  color: "#2563EB",
                                }}
                              >
                                ALIRAN AIR
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: "10px",
                                  fontWeight: 700,
                                  padding: "3px 7px",
                                  borderRadius: "6px",
                                  background: "var(--bg-hover)",
                                  color: "var(--text-muted)",
                                }}
                              >
                                CLOSED
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "9px 6px", fontFamily: "monospace", fontSize: "11px", color: isActive ? "#16A34A" : "var(--text-muted)" }}>
                            {r.openWindowLabel || (r.hasData ? "Tertutup penuh" : "--")}
                          </td>
                          <td style={{ padding: "9px 6px", fontWeight: 600 }}>
                            {r.openDurationSec > 0 ? formatDurationId(r.openDurationSec) : "0 dtk"}
                          </td>
                          <td style={{ padding: "9px 6px" }}>
                            {r.debitDeltaMl > 0 ? (
                              <span style={{ fontWeight: 700, color: "#3B82F6" }}>
                                +{r.debitDeltaMl.toLocaleString("id-ID")} mL
                              </span>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>0 mL</span>
                            )}
                          </td>
                          <td style={{ padding: "9px 6px", fontWeight: 700, color: r.hasData ? "#10B981" : "var(--text-disabled)" }}>
                            {r.hasData ? `${r.avgMoisture}%` : "--"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </PaginatedLogContainer>
        </div>
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 30, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 30, x: "-50%" }}
            style={{
              position: "fixed",
              bottom: "95px",
              left: "50%",
              background: "#1E293B",
              color: "#FFFFFF",
              borderRadius: "12px",
              padding: "10px 16px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              boxShadow: "0 10px 25px rgba(0,0,0,0.25)",
              zIndex: 999,
              maxWidth: "92%",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            <CheckCircle2 size={16} color="#22C55E" style={{ flexShrink: 0 }} />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <BottomNav />
    </div>
  );
}
