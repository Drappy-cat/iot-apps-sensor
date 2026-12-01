import React from "react";
import { Calendar, ArrowUpDown, RefreshCw, Clock } from "lucide-react";
import { formatShortDateId, type SortOrder } from "../services/firebaseHistoryService";
import { hapticLight } from "../services/hapticsService";

export interface GranularityOption<T extends string> {
  id: T;
  label: string;
}

interface LogFilterBarProps<T extends string> {
  granularityOptions: GranularityOption<T>[];
  activeGranularity: T;
  onGranularityChange: (g: T) => void;
  availableDates: string[];
  dateFilter: string; // "all" atau YYYY-MM-DD
  onDateFilterChange: (d: string) => void;
  sortOrder: SortOrder;
  onSortOrderChange: (s: SortOrder) => void;
  onQuickJumpHour?: (hour: number) => void;
  onRefreshLive?: () => void;
  isRefreshing?: boolean;
  accentColor?: string;
}

export function LogFilterBar<T extends string>({
  granularityOptions,
  activeGranularity,
  onGranularityChange,
  availableDates,
  dateFilter,
  onDateFilterChange,
  sortOrder,
  onSortOrderChange,
  onQuickJumpHour,
  onRefreshLive,
  isRefreshing = false,
  accentColor = "#10B981",
}: LogFilterBarProps<T>) {
  const showHourJump =
    Boolean(onQuickJumpHour) && (activeGranularity === "minute" || activeGranularity === "hour");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {/* Baris 1: Granularitas (Per Menit / Per Jam / Per Hari / Sesi) + Sort + Segarkan */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: "4px",
            background: "var(--bg-hover)",
            padding: "3px",
            borderRadius: "10px",
            flexWrap: "wrap",
          }}
        >
          {granularityOptions.map((opt) => {
            const isSel = activeGranularity === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  hapticLight();
                  onGranularityChange(opt.id);
                }}
                style={{
                  padding: "5px 10px",
                  borderRadius: "8px",
                  border: "none",
                  background: isSel ? accentColor : "transparent",
                  color: isSel ? "#FFFFFF" : "var(--text-muted)",
                  fontSize: "11px",
                  fontWeight: isSel ? 700 : 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "all 0.15s ease",
                  boxShadow: isSel ? "0 2px 6px rgba(0,0,0,0.12)" : "none",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Sort Order & Live Firebase Refresh */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <button
            type="button"
            onClick={() => {
              hapticLight();
              onSortOrderChange(sortOrder === "asc" ? "desc" : "asc");
            }}
            title={
              sortOrder === "asc"
                ? "Urutan saat ini: Mulai 25 Nov 00:00 WIB ke terbaru"
                : "Urutan saat ini: Terbaru ke 25 Nov 00:00 WIB"
            }
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              padding: "5px 9px",
              borderRadius: "8px",
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-app)",
              color: "var(--text-primary)",
              fontSize: "10.5px",
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <ArrowUpDown size={12} color={accentColor} />
            <span>{sortOrder === "asc" ? "Mulai 25 Nov 00:00" : "Terbaru Dulu"}</span>
          </button>

          {onRefreshLive && (
            <button
              type="button"
              onClick={() => {
                hapticLight();
                onRefreshLive();
              }}
              disabled={isRefreshing}
              title="Ambil ulang langsung dari Firebase RTDB (tanpa cache)"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 9px",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-hover)",
                color: "var(--text-primary)",
                fontSize: "10.5px",
                fontWeight: 600,
                cursor: isRefreshing ? "wait" : "pointer",
              }}
            >
              <RefreshCw size={12} className={isRefreshing ? "animate-spin" : ""} color="#3B82F6" />
              <span>Live Firebase</span>
            </button>
          )}
        </div>
      </div>

      {/* Baris 2: Chip Tanggal (Mulai 25 Nov 2026 s/d Hari Ini) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          overflowX: "auto",
          paddingBottom: "2px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "4px",
            fontSize: "10.5px",
            color: "var(--text-muted)",
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          <Calendar size={12} color={accentColor} />
          <span>Tanggal:</span>
        </div>

        <button
          type="button"
          onClick={() => {
            hapticLight();
            onDateFilterChange("all");
          }}
          style={{
            padding: "4px 10px",
            borderRadius: "8px",
            border: dateFilter === "all" ? `1px solid ${accentColor}` : "1px solid var(--border-subtle)",
            background: dateFilter === "all" ? "rgba(16, 185, 129, 0.12)" : "var(--bg-app)",
            color: dateFilter === "all" ? accentColor : "var(--text-secondary)",
            fontSize: "10.5px",
            fontWeight: dateFilter === "all" ? 700 : 500,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          Semua (25 Nov – Kini)
        </button>

        {availableDates.map((d) => {
          const isSel = dateFilter === d;
          return (
            <button
              key={d}
              type="button"
              onClick={() => {
                hapticLight();
                onDateFilterChange(d);
              }}
              style={{
                padding: "4px 9px",
                borderRadius: "8px",
                border: isSel ? `1px solid ${accentColor}` : "1px solid var(--border-subtle)",
                background: isSel ? "rgba(16, 185, 129, 0.12)" : "var(--bg-app)",
                color: isSel ? accentColor : "var(--text-secondary)",
                fontSize: "10.5px",
                fontWeight: isSel ? 700 : 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {formatShortDateId(d, false)}
            </button>
          );
        })}
      </div>

      {/* Baris 3 (Opsional saat Per Menit / Per Jam): Lompat cepat ke jam */}
      {showHourJump && onQuickJumpHour && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "5px",
            overflowX: "auto",
            paddingBottom: "2px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "10.5px",
              color: "var(--text-muted)",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <Clock size={12} color="#3B82F6" />
            <span>Lompat Jam:</span>
          </div>
          {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => {
                hapticLight();
                onQuickJumpHour(h);
              }}
              style={{
                padding: "3px 8px",
                borderRadius: "6px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-card)",
                color: "var(--text-secondary)",
                fontSize: "10px",
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
                fontFamily: "monospace",
              }}
            >
              {String(h).padStart(2, "0")}:00
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
