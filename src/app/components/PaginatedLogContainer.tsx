import React, { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Layers, RefreshCw } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { hapticLight } from "../services/hapticsService";

interface PaginatedLogContainerProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize?: number;
  currentCount: number;
  isLoading?: boolean;
  onPageChange: (nextPage: number) => void;
  children: React.ReactNode;
  emptyMessage?: string;
  itemLabel?: string;
}

/**
 * Menghasilkan daftar nomor slide cerdas, misalnya:
 * totalPages=20, page=1 -> [1, 2, 3, 4, 5, "...", 20]
 * totalPages=20, page=8 -> [1, "...", 6, 7, 8, 9, 10, "...", 20]
 */
function buildPageTokens(current: number, total: number): Array<number | "ellipsis-left" | "ellipsis-right"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const tokens: Array<number | "ellipsis-left" | "ellipsis-right"> = [];
  if (current <= 4) {
    tokens.push(1, 2, 3, 4, 5, "ellipsis-right", total);
  } else if (current >= total - 3) {
    tokens.push(1, "ellipsis-left", total - 4, total - 3, total - 2, total - 1, total);
  } else {
    tokens.push(1, "ellipsis-left", current - 1, current, current + 1, "ellipsis-right", total);
  }
  return tokens;
}

export function PaginatedLogContainer({
  page,
  totalPages,
  totalItems,
  pageSize = 20,
  currentCount,
  isLoading = false,
  onPageChange,
  children,
  emptyMessage = "Tidak ada data pada rentang ini.",
  itemLabel = "data",
}: PaginatedLogContainerProps) {
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [jumpInput, setJumpInput] = useState<string>("");
  const touchStartRef = useRef<{ x: number; y: number; scrollLeftSnapshot: Map<Element, number> } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.max(1, Math.min(page, safeTotalPages));
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = totalItems === 0 ? 0 : Math.min(startIdx + Math.max(0, currentCount - 1), totalItems);

  const goToPage = (target: number) => {
    const clamped = Math.max(1, Math.min(target, safeTotalPages));
    if (clamped === safePage || isLoading) return;
    hapticLight();
    setSlideDir(clamped > safePage ? 1 : -1);
    onPageChange(clamped);
  };

  // Deteksi geser (swipe) kiri/kanan tanpa mengganggu scroll horizontal tabel
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const snapshot = new Map<Element, number>();
    let el = e.target as Element | null;
    while (el && el !== containerRef.current) {
      if (el.scrollWidth > el.clientWidth + 2) {
        snapshot.set(el, el.scrollLeft);
      }
      el = el.parentElement;
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      scrollLeftSnapshot: snapshot,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;

    // Jika tabel di dalamnya memang sedang digeser horizontal, abaikan swipe ganti halaman
    for (const [el, prevScrollLeft] of start.scrollLeftSnapshot.entries()) {
      if (Math.abs(el.scrollLeft - prevScrollLeft) > 6) {
        return;
      }
    }

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= 58 && Math.abs(dy) < 42) {
      if (dx < 0 && safePage < safeTotalPages) {
        goToPage(safePage + 1);
      } else if (dx > 0 && safePage > 1) {
        goToPage(safePage - 1);
      }
    }
  };

  const tokens = buildPageTokens(safePage, safeTotalPages);

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{ display: "flex", flexDirection: "column", gap: "10px" }}
    >
      {/* Info Slide & Jumlah Baris */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "6px",
          padding: "6px 10px",
          borderRadius: "10px",
          background: "var(--bg-app)",
          border: "1px solid var(--border-subtle)",
          fontSize: "11px",
          color: "var(--text-muted)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <Layers size={13} color="#3B82F6" />
          <span>
            Baris{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {startIdx}–{endIdx}
            </strong>{" "}
            dari <strong style={{ color: "var(--text-primary)" }}>{totalItems.toLocaleString("id-ID")}</strong> {itemLabel}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span
            style={{
              padding: "2px 8px",
              borderRadius: "6px",
              background: "rgba(59, 130, 246, 0.12)",
              color: "#2563EB",
              fontWeight: 700,
              fontSize: "10.5px",
            }}
          >
            Slide {safePage} / {safeTotalPages} (Maks {pageSize}/slide)
          </span>
        </div>
      </div>

      {/* Konten Slide Aktif (Hanya me-render <= 20 baris di DOM!) */}
      <div style={{ position: "relative", minHeight: "120px" }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`slide_${safePage}_${currentCount}`}
            initial={{ opacity: 0, x: slideDir * 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: slideDir * -16 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            {currentCount > 0 ? (
              children
            ) : !isLoading ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "28px 16px",
                  color: "var(--text-muted)",
                  fontSize: "12.5px",
                  background: "var(--bg-app)",
                  borderRadius: "12px",
                  border: "1px dashed var(--border-subtle)",
                }}
              >
                {emptyMessage}
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>

        {/* Overlay Loading Halus Saat Mengambil Slide Baru dari Firebase */}
        {isLoading && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(15, 23, 42, 0.25)",
              backdropFilter: "blur(2px)",
              borderRadius: "12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 10,
            }}
          >
            <div
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "12px",
                padding: "8px 14px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "12px",
                fontWeight: 600,
                color: "var(--text-primary)",
                boxShadow: "0 6px 18px rgba(0,0,0,0.18)",
              }}
            >
              <RefreshCw size={14} className="animate-spin" color="#3B82F6" />
              <span>Memuat Slide {safePage} dari Firebase...</span>
            </div>
          </div>
        )}
      </div>

      {/* Bar Kontrol Navigasi Slide: < 1 2 3 4 5 ... N > */}
      {safeTotalPages > 1 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            alignItems: "center",
            paddingTop: "4px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "4px",
              flexWrap: "wrap",
              width: "100%",
            }}
          >
            {/* Tombol Prev Slide */}
            <button
              type="button"
              onClick={() => goToPage(safePage - 1)}
              disabled={safePage <= 1 || isLoading}
              aria-label="Slide sebelumnya"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "2px",
                padding: "6px 9px",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-app)",
                color: safePage <= 1 ? "var(--text-disabled)" : "var(--text-primary)",
                fontSize: "11px",
                fontWeight: 600,
                cursor: safePage <= 1 || isLoading ? "not-allowed" : "pointer",
                opacity: safePage <= 1 ? 0.5 : 1,
              }}
            >
              <ChevronLeft size={14} />
              <span>Geser</span>
            </button>

            {/* Daftar Nomor Slide 1, 2, 3, 4, 5 ... */}
            {tokens.map((tok) => {
              if (tok === "ellipsis-left" || tok === "ellipsis-right") {
                return (
                  <span
                    key={tok}
                    style={{
                      padding: "0 4px",
                      fontSize: "12px",
                      color: "var(--text-muted)",
                      userSelect: "none",
                    }}
                  >
                    …
                  </span>
                );
              }
              const isAct = tok === safePage;
              return (
                <button
                  key={tok}
                  type="button"
                  onClick={() => goToPage(tok)}
                  disabled={isLoading}
                  style={{
                    minWidth: "28px",
                    height: "28px",
                    padding: "0 6px",
                    borderRadius: "8px",
                    border: isAct ? "none" : "1px solid var(--border-subtle)",
                    background: isAct ? "#3B82F6" : "var(--bg-card)",
                    color: isAct ? "#FFFFFF" : "var(--text-primary)",
                    fontSize: "11.5px",
                    fontWeight: isAct ? 700 : 500,
                    cursor: isLoading ? "not-allowed" : "pointer",
                    boxShadow: isAct ? "0 2px 8px rgba(59, 130, 246, 0.35)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  {tok}
                </button>
              );
            })}

            {/* Tombol Next Slide */}
            <button
              type="button"
              onClick={() => goToPage(safePage + 1)}
              disabled={safePage >= safeTotalPages || isLoading}
              aria-label="Slide selanjutnya"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "2px",
                padding: "6px 9px",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-app)",
                color: safePage >= safeTotalPages ? "var(--text-disabled)" : "var(--text-primary)",
                fontSize: "11px",
                fontWeight: 600,
                cursor: safePage >= safeTotalPages || isLoading ? "not-allowed" : "pointer",
                opacity: safePage >= safeTotalPages ? 0.5 : 1,
              }}
            >
              <span>Geser</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
            <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>
              Tip: Ketuk angka slide atau geser (swipe) kiri/kanan untuk halaman lain
            </span>
            {safeTotalPages > 7 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = parseInt(jumpInput, 10);
                  if (!Number.isNaN(num)) {
                    goToPage(num);
                    setJumpInput("");
                  }
                }}
                style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
              >
                <input
                  type="number"
                  min={1}
                  max={safeTotalPages}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder={`1-${safeTotalPages}`}
                  style={{
                    width: "56px",
                    padding: "2px 6px",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: "10.5px",
                    textAlign: "center",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: "2px 7px",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-hover)",
                    color: "#3B82F6",
                    fontSize: "10.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Buka
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
