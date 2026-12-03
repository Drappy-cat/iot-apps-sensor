/**
 * Firebase History Service — Allium Smart
 * Mengambil seluruh riwayat pembacaan sensor dan log buka-tutup Solenoid Valve
 * langsung dari Firebase Realtime Database (node `test_kalibrasi/readings`)
 * mulai tanggal 25 November 2026 pukul 00:00 WIB dengan query `$key` hemat RAM & kuota.
 */

import { getSavedFirebaseConfig } from "./firebaseService";
import {
  getFirebaseHistoryCache,
  setFirebaseHistoryCache,
  clearFirebaseHistoryCache,
} from "./indexedDbService";

export const HISTORY_START_DATE = "2026-11-25"; // Mulai 25 November 2026 00:00 WIB
export const LOG_PAGE_SIZE = 20;

export type LogGranularity = "minute" | "hour" | "day";
export type ValveLogViewMode = "sessions" | "minute" | "hour" | "day";
export type SortOrder = "asc" | "desc";

export interface RawFirebaseReading {
  AvgMoisture?: number;
  DateTime?: string;
  Debit?: number;
  MaxLimitReached?: boolean;
  TotalDebit?: number;
  ValveStatus?: string;
  sensor_1?: { Moisture?: number; Temperature?: number; PH?: number; Conductivity?: number; N?: number; P?: number; K?: number };
  sensor_2?: { Moisture?: number; Temperature?: number; PH?: number; Conductivity?: number; N?: number; P?: number; K?: number };
  sensor_3?: { Moisture?: number; Temperature?: number; PH?: number; Conductivity?: number; N?: number; P?: number; K?: number };
  sensor_4?: { Moisture?: number; Temperature?: number; PH?: number; Conductivity?: number; N?: number; P?: number; K?: number };
}

export interface FirebaseReadingRow {
  id: string;
  date: string;           // YYYY-MM-DD
  timeKey: string;        // HH:MM or HH:00 or YYYY-MM-DD
  timeLabel: string;      // e.g. "00:09" / "00:00" / "25 Nov"
  dateLabel: string;      // e.g. "25 Nov 2026"
  fullTimeWib: string;    // e.g. "25 Nov • 00:00 WIB"
  avgMoisture: number;
  ph: number;
  temperature: number;
  ec: number;
  n: number;
  p: number;
  k: number;
  s1_moisture: number;
  s2_moisture: number;
  s3_moisture: number;
  s4_moisture: number;
  valveStatus: "OPEN" | "CLOSED";
  hadValveOpen: boolean;
  openCount: number;
  openDurationSec: number;
  openWindowLabel?: string; // misal "00:09:28 → 00:09:48"
  debit: number;
  totalDebit: number;
  debitDeltaMl: number;
  sampleCount: number;
  hasData: boolean;
}

export interface ValveSessionEvent {
  id: string;
  date: string;
  dateLabel: string;
  openTime: string;       // HH:MM:SS
  closeTime: string;      // HH:MM:SS
  durationSec: number;
  eventType: "OPEN_CLOSE" | "FLOW_PULSE";
  maxDebit: number;
  totalDebitStart: number;
  totalDebitEnd: number;
  debitDeltaMl: number;
  moistureStart: number;
  moistureEnd: number;
  phStart: number;
  tempStart: number;
  note: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  availableDates: string[];
  fetchedAt: number;
  fromCache?: boolean;
}

// ─── Helper Zona Waktu WIB (Asia/Jakarta, UTC+7) ─────────────────────────────

export function getWibNowParts(date: Date = new Date()): {
  date: string;
  hour: number;
  minute: number;
  second: number;
  hhmm: string;
  key: string;
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hourStr = get("hour");
  const minStr = get("minute");
  const secStr = get("second");

  return {
    date: `${year}-${month}-${day}`,
    hour: parseInt(hourStr, 10),
    minute: parseInt(minStr, 10),
    second: parseInt(secStr, 10),
    hhmm: `${hourStr}:${minStr}`,
    key: `${hourStr}-${minStr}-${secStr}`,
  };
}

export function formatShortDateId(dateStr: string, withYear = false): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return withYear ? `${d} ${months[m - 1]} ${y}` : `${d} ${months[m - 1]}`;
}

export function formatDurationId(sec: number): string {
  if (sec < 1) return "< 1 dtk";
  if (sec < 60) return `${Math.round(sec)} dtk`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (m < 60) return s > 0 ? `${m} mnt ${s} dtk` : `${m} mnt`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h} jam ${remM} mnt`;
}

function keyToSeconds(k: string): number {
  const [h, m, s] = k.split("-").map((n) => parseInt(n, 10) || 0);
  return h * 3600 + m * 60 + s;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

// ─── Base URL & HTTP Helpers ──────────────────────────────────────────────────

function getFirebaseBaseUrl(): string {
  const cfg = getSavedFirebaseConfig();
  return (
    cfg.databaseURL ||
    "https://agriculture-esp32-2f547-default-rtdb.asia-southeast1.firebasedatabase.app"
  ).replace(/\/$/, "");
}

async function fetchJsonWithRetry<T = any>(url: string, retries = 1): Promise<T | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      const res = await fetch(url, { cache: "no-store", signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (err) {
      if (attempt === retries) {
        console.warn("[FirebaseHistory] Query gagal:", url, err);
        return null;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return null;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, runWorker));
  return results;
}

// ─── Ekstraktor Nilai 4 Titik Sensor ──────────────────────────────────────────

function extractMetricsFromRaw(item: RawFirebaseReading) {
  const sensors = [item.sensor_1, item.sensor_2, item.sensor_3, item.sensor_4].filter(
    (s): s is NonNullable<typeof s> => Boolean(s && typeof s === "object")
  );

  const avgField = (getter: (s: NonNullable<typeof item.sensor_1>) => number | undefined, decimals = 1): number => {
    const vals = sensors.map(getter).filter((v): v is number => typeof v === "number" && !Number.isNaN(v));
    if (vals.length === 0) return 0;
    const sum = vals.reduce((a, b) => a + b, 0) / vals.length;
    return Number(sum.toFixed(decimals));
  };

  const avgMoisture =
    typeof item.AvgMoisture === "number"
      ? Number(item.AvgMoisture.toFixed(1))
      : avgField((s) => s.Moisture, 1);

  return {
    avgMoisture,
    ph: avgField((s) => s.PH, 2),
    temperature: avgField((s) => s.Temperature, 1),
    ec: Math.round(avgField((s) => s.Conductivity, 0)),
    n: Math.round(avgField((s) => s.N, 0)),
    p: Math.round(avgField((s) => s.P, 0)),
    k: Math.round(avgField((s) => s.K, 0)),
    s1_moisture: Number((item.sensor_1?.Moisture ?? 0).toFixed(1)),
    s2_moisture: Number((item.sensor_2?.Moisture ?? 0).toFixed(1)),
    s3_moisture: Number((item.sensor_3?.Moisture ?? 0).toFixed(1)),
    s4_moisture: Number((item.sensor_4?.Moisture ?? 0).toFixed(1)),
    valveStatus: (String(item.ValveStatus || "").trim().toUpperCase() === "OPEN" ? "OPEN" : "CLOSED") as "OPEN" | "CLOSED",
    debit: Number((item.Debit ?? 0).toFixed(2)),
    totalDebit: Number((item.TotalDebit ?? 0).toFixed(1)),
  };
}

// ─── Penemuan Daftar Tanggal Valid Mulai 25 November 2026 ─────────────────────

let cachedDatesMem: { list: string[]; fetchedAt: number } | null = null;
let pendingDatesPromise: Promise<string[]> | null = null;

export async function getAvailableFirebaseDates(forceRefresh = false): Promise<string[]> {
  if (!forceRefresh && cachedDatesMem && Date.now() - cachedDatesMem.fetchedAt < 60_000) {
    return cachedDatesMem.list;
  }
  if (!forceRefresh && pendingDatesPromise) {
    return pendingDatesPromise;
  }

  pendingDatesPromise = (async () => {
    const base = getFirebaseBaseUrl();
    const wibNow = getWibNowParts();
    const raw = await fetchJsonWithRetry<Record<string, boolean>>(`${base}/test_kalibrasi/readings.json?shallow=true`);
    if (!raw) {
      return cachedDatesMem?.list || [HISTORY_START_DATE];
    }
    const valid = Object.keys(raw)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= HISTORY_START_DATE && d <= wibNow.date)
      .sort((a, b) => a.localeCompare(b));
    cachedDatesMem = { list: valid, fetchedAt: Date.now() };
    return valid;
  })();

  try {
    return await pendingDatesPromise;
  } finally {
    pendingDatesPromise = null;
  }
}

export async function resetFirebaseHistoryCache(): Promise<void> {
  cachedDatesMem = null;
  await clearFirebaseHistoryCache();
}

// ─── Query Pembantu Node `$key` ───────────────────────────────────────────────

async function queryEdgeRecord(
  date: string,
  boundQuery: string
): Promise<{ key: string; raw: RawFirebaseReading } | null> {
  const base = getFirebaseBaseUrl();
  const data = await fetchJsonWithRetry<Record<string, RawFirebaseReading>>(
    `${base}/test_kalibrasi/readings/${date}.json?${boundQuery}`
  );
  if (!data) return null;
  const keys = Object.keys(data).sort();
  if (keys.length === 0) return null;
  return { key: keys[0], raw: data[keys[0]] };
}

async function queryRangeRecords(
  date: string,
  startKey: string,
  endKey: string
): Promise<Array<{ key: string; raw: RawFirebaseReading }>> {
  const base = getFirebaseBaseUrl();
  const url = `${base}/test_kalibrasi/readings/${date}.json?orderBy=${encodeURIComponent(
    '"$key"'
  )}&startAt=${encodeURIComponent(`"${startKey}"`)}&endAt=${encodeURIComponent(`"${endKey}"`)}`;
  const data = await fetchJsonWithRetry<Record<string, RawFirebaseReading>>(url);
  if (!data) return [];
  return Object.keys(data)
    .sort()
    .map((key) => ({ key, raw: data[key] }));
}

// ─── Pemindai Event Buka-Tutup Solenoid Valve (Per Hari dengan Cache) ────────

interface HourProbe {
  hour: number;
  hh: string;
  firstKey: string;
  first: ReturnType<typeof extractMetricsFromRaw>;
  lastKey: string;
  last: ReturnType<typeof extractMetricsFromRaw>;
}

async function probeDayHours(date: string, maxHour: number): Promise<HourProbe[]> {
  const hours = Array.from({ length: maxHour + 1 }, (_, i) => i);
  const probed = await mapWithConcurrency(hours, 8, async (h): Promise<HourProbe | null> => {
    const hh = pad2(h);
    const q1 = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${hh}-00-00"`)}&endAt=${encodeURIComponent(`"${hh}-59-59"`)}&limitToFirst=1`;
    const q2 = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${hh}-00-00"`)}&endAt=${encodeURIComponent(`"${hh}-59-59"`)}&limitToLast=1`;
    const [r1, r2] = await Promise.all([queryEdgeRecord(date, q1), queryEdgeRecord(date, q2)]);
    if (!r1 || !r2) return null;
    return {
      hour: h,
      hh,
      firstKey: r1.key,
      first: extractMetricsFromRaw(r1.raw),
      lastKey: r2.key,
      last: extractMetricsFromRaw(r2.raw),
    };
  });

  return probed.filter((p): p is HourProbe => p !== null);
}

/**
 * Menganalisis rekaman terurut dalam jendela waktu untuk mengekstrak:
 * 1) Sesi OPEN -> CLOSED resmi berdasarkan ValveStatus
 * 2) Kenaikan aliran air / pulsa katup (TotalDebit naik atau Debit > 0) meski durasi lebih cepat dari interval simpan
 */
function parseValveEventsFromWindow(
  date: string,
  records: Array<{ key: string; raw: RawFirebaseReading }>
): ValveSessionEvent[] {
  const events: ValveSessionEvent[] = [];
  const dateLabel = formatShortDateId(date, true);

  let activeOpen: {
    startKey: string;
    totalDebitStart: number;
    moistureStart: number;
    phStart: number;
    tempStart: number;
    maxDebit: number;
  } | null = null;

  let activePulse: {
    startKey: string;
    lastKey: string;
    totalDebitStart: number;
    totalDebitEnd: number;
    moistureStart: number;
    moistureEnd: number;
    phStart: number;
    tempStart: number;
    maxDebit: number;
  } | null = null;

  let prevMetrics: ReturnType<typeof extractMetricsFromRaw> | null = null;
  let prevKey = "";

  const flushPulse = () => {
    if (!activePulse) return;
    const delta = Number((activePulse.totalDebitEnd - activePulse.totalDebitStart).toFixed(1));
    if (delta > 0.2 || activePulse.maxDebit > 0) {
      const dur = Math.max(1, keyToSeconds(activePulse.lastKey) - keyToSeconds(activePulse.startKey));
      events.push({
        id: `${date}_pulse_${activePulse.startKey}`,
        date,
        dateLabel,
        openTime: activePulse.startKey.replace(/-/g, ":"),
        closeTime: activePulse.lastKey.replace(/-/g, ":"),
        durationSec: dur,
        eventType: "FLOW_PULSE",
        maxDebit: activePulse.maxDebit,
        totalDebitStart: activePulse.totalDebitStart,
        totalDebitEnd: activePulse.totalDebitEnd,
        debitDeltaMl: Math.max(0, delta),
        moistureStart: activePulse.moistureStart,
        moistureEnd: activePulse.moistureEnd,
        phStart: activePulse.phStart,
        tempStart: activePulse.tempStart,
        note: `Aliran air terdeteksi (+${Math.max(0, delta)} mL, debit puncak ${activePulse.maxDebit} L/m)`,
      });
    }
    activePulse = null;
  };

  for (const rec of records) {
    const m = extractMetricsFromRaw(rec.raw);

    if (m.valveStatus === "OPEN") {
      flushPulse();
      if (!activeOpen) {
        activeOpen = {
          startKey: rec.key,
          totalDebitStart: prevMetrics ? prevMetrics.totalDebit : m.totalDebit,
          moistureStart: prevMetrics ? prevMetrics.avgMoisture : m.avgMoisture,
          phStart: m.ph,
          tempStart: m.temperature,
          maxDebit: m.debit,
        };
      } else {
        if (m.debit > activeOpen.maxDebit) activeOpen.maxDebit = m.debit;
      }
    } else if (activeOpen) {
      const openSec = Math.max(1, keyToSeconds(rec.key) - keyToSeconds(activeOpen.startKey));
      const delta = Number(Math.max(0, m.totalDebit - activeOpen.totalDebitStart).toFixed(1));
      events.push({
        id: `${date}_open_${activeOpen.startKey}`,
        date,
        dateLabel,
        openTime: activeOpen.startKey.replace(/-/g, ":"),
        closeTime: rec.key.replace(/-/g, ":"),
        durationSec: openSec,
        eventType: "OPEN_CLOSE",
        maxDebit: activeOpen.maxDebit,
        totalDebitStart: activeOpen.totalDebitStart,
        totalDebitEnd: m.totalDebit,
        debitDeltaMl: delta,
        moistureStart: activeOpen.moistureStart,
        moistureEnd: m.avgMoisture,
        phStart: activeOpen.phStart,
        tempStart: activeOpen.tempStart,
        note: `Katup terbuka otomatis/manual (${formatDurationId(openSec)}, kelembaban ${activeOpen.moistureStart}% → ${m.avgMoisture}%)`,
      });
      activeOpen = null;
    } else if (prevMetrics) {
      const debitIncreased = m.totalDebit > prevMetrics.totalDebit + 0.05;
      const flowing = m.debit > 0;
      if (debitIncreased || flowing) {
        if (activePulse && keyToSeconds(rec.key) - keyToSeconds(activePulse.lastKey) <= 35) {
          activePulse.lastKey = rec.key;
          activePulse.totalDebitEnd = m.totalDebit;
          activePulse.moistureEnd = m.avgMoisture;
          if (m.debit > activePulse.maxDebit) activePulse.maxDebit = m.debit;
        } else {
          flushPulse();
          activePulse = {
            startKey: prevKey || rec.key,
            lastKey: rec.key,
            totalDebitStart: prevMetrics.totalDebit,
            totalDebitEnd: m.totalDebit,
            moistureStart: prevMetrics.avgMoisture,
            moistureEnd: m.avgMoisture,
            phStart: m.ph,
            tempStart: m.temperature,
            maxDebit: m.debit,
          };
        }
      } else if (activePulse && keyToSeconds(rec.key) - keyToSeconds(activePulse.lastKey) > 35) {
        flushPulse();
      }
    }

    prevMetrics = m;
    prevKey = rec.key;
  }

  flushPulse();

  if (activeOpen && prevMetrics) {
    const openSec = Math.max(1, keyToSeconds(prevKey) - keyToSeconds(activeOpen.startKey));
    events.push({
      id: `${date}_open_${activeOpen.startKey}`,
      date,
      dateLabel,
      openTime: activeOpen.startKey.replace(/-/g, ":"),
      closeTime: `${prevKey.replace(/-/g, ":")} (Masih Buka)`,
      durationSec: openSec,
      eventType: "OPEN_CLOSE",
      maxDebit: activeOpen.maxDebit,
      totalDebitStart: activeOpen.totalDebitStart,
      totalDebitEnd: prevMetrics.totalDebit,
      debitDeltaMl: Number(Math.max(0, prevMetrics.totalDebit - activeOpen.totalDebitStart).toFixed(1)),
      moistureStart: activeOpen.moistureStart,
      moistureEnd: prevMetrics.avgMoisture,
      phStart: activeOpen.phStart,
      tempStart: activeOpen.tempStart,
      note: `Katup sedang OPEN pada akhir pembacaan`,
    });
  }

  return events;
}

export async function scanDayValveEvents(date: string, forceRefresh = false): Promise<ValveSessionEvent[]> {
  const wibNow = getWibNowParts();
  const isPastDay = date < wibNow.date;
  const cacheKey = `valve_events_v1_${date}`;

  if (isPastDay && !forceRefresh) {
    const cached = await getFirebaseHistoryCache<ValveSessionEvent[]>(cacheKey);
    if (cached) return cached;
  }

  const maxHour = date === wibNow.date ? wibNow.hour : 23;
  const hourProbes = await probeDayHours(date, maxHour);

  const suspectHours: number[] = [];
  for (let i = 0; i < hourProbes.length; i++) {
    const cur = hourProbes[i];
    const prevEndTd = i > 0 ? hourProbes[i - 1].last.totalDebit : cur.first.totalDebit;
    const prevEndValve = i > 0 ? hourProbes[i - 1].last.valveStatus : "CLOSED";

    const tdChanged =
      cur.last.totalDebit > cur.first.totalDebit + 0.05 ||
      cur.first.totalDebit > prevEndTd + 0.05 ||
      (cur.last.totalDebit < cur.first.totalDebit && cur.last.totalDebit > 0);
    const valveOpenAtEdge = cur.first.valveStatus === "OPEN" || cur.last.valveStatus === "OPEN" || prevEndValve === "OPEN";
    const moistureSpike = cur.last.avgMoisture - cur.first.avgMoisture >= 2.5;

    if (tdChanged || valveOpenAtEdge || moistureSpike) {
      suspectHours.push(cur.hour);
    }
  }

  const allEvents: ValveSessionEvent[] = [];

  for (const h of suspectHours) {
    const hh = pad2(h);
    // Drill down dengan 12 blok 5-menitan di dalam jam tersebut (~6 KB probe dahulu)
    const buckets = Array.from({ length: 12 }, (_, idx) => idx);
    const bucketProbes = await mapWithConcurrency(buckets, 6, async (b) => {
      const mStart = pad2(b * 5);
      const mEnd = pad2(b * 5 + 4);
      const q1 = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${hh}-${mStart}-00"`)}&endAt=${encodeURIComponent(`"${hh}-${mEnd}-59"`)}&limitToFirst=1`;
      const q2 = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${hh}-${mStart}-00"`)}&endAt=${encodeURIComponent(`"${hh}-${mEnd}-59"`)}&limitToLast=1`;
      const [r1, r2] = await Promise.all([queryEdgeRecord(date, q1), queryEdgeRecord(date, q2)]);
      if (!r1 || !r2) return null;
      return {
        b,
        mStart,
        mEnd,
        first: extractMetricsFromRaw(r1.raw),
        last: extractMetricsFromRaw(r2.raw),
      };
    });

    const validBuckets = bucketProbes.filter((x): x is NonNullable<typeof x> => x !== null);
    const suspectWindows: Array<{ startKey: string; endKey: string }> = [];

    for (let i = 0; i < validBuckets.length; i++) {
      const cur = validBuckets[i];
      const prevEndTd = i > 0 ? validBuckets[i - 1].last.totalDebit : cur.first.totalDebit;
      const tdMoved =
        cur.last.totalDebit > cur.first.totalDebit + 0.05 ||
        cur.first.totalDebit > prevEndTd + 0.05 ||
        (cur.last.totalDebit < cur.first.totalDebit && cur.last.totalDebit > 0);
      const openEdge = cur.first.valveStatus === "OPEN" || cur.last.valveStatus === "OPEN";
      const moistJump = cur.last.avgMoisture - cur.first.avgMoisture >= 1.5;

      if (tdMoved || openEdge || moistJump) {
        // Ambil 15 detik sebelum blok jika lompatan terjadi tepat di batas blok
        const prevM = cur.b > 0 ? pad2((cur.b - 1) * 5 + 4) : cur.mStart;
        const startK = cur.first.totalDebit > prevEndTd + 0.05 && cur.b > 0 ? `${hh}-${prevM}-45` : `${hh}-${cur.mStart}-00`;
        const endK = `${hh}-${cur.mEnd}-59`;

        if (suspectWindows.length > 0 && suspectWindows[suspectWindows.length - 1].endKey >= startK) {
          suspectWindows[suspectWindows.length - 1].endKey = endK;
        } else {
          suspectWindows.push({ startKey: startK, endKey: endK });
        }
      }
    }

    // Fetch tiap jendela 5-menit yang dicurigai (~75 KB per jendela) dan parse transisi detik demi detik
    for (const win of suspectWindows) {
      const records = await queryRangeRecords(date, win.startKey, win.endKey);
      const parsed = parseValveEventsFromWindow(date, records);
      allEvents.push(...parsed);
    }
  }

  if (isPastDay) {
    await setFirebaseHistoryCache(cacheKey, allEvents);
  }

  return allEvents;
}

// ─── API Publik 1: Log Pembacaan (Per Menit / Per Jam / Per Hari) ──────────────

async function fetchDaySummaryRow(date: string, forceRefresh = false): Promise<FirebaseReadingRow | null> {
  const wibNow = getWibNowParts();
  const isPastDay = date < wibNow.date;
  const cacheKey = `day_row_v1_${date}`;

  if (isPastDay && !forceRefresh) {
    const cached = await getFirebaseHistoryCache<FirebaseReadingRow>(cacheKey);
    if (cached) return cached;
  }

  const queries = [
    `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent('"00-00-00"')}&limitToFirst=1`,
    `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent('"06-00-00"')}&limitToFirst=1`,
    `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent('"12-00-00"')}&limitToFirst=1`,
    `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent('"18-00-00"')}&limitToFirst=1`,
    `orderBy=${encodeURIComponent('"$key"')}&limitToLast=1`,
  ];

  const [edges, valveEvents] = await Promise.all([
    Promise.all(queries.map((q) => queryEdgeRecord(date, q))),
    scanDayValveEvents(date, forceRefresh),
  ]);

  const valid = edges.filter((e): e is NonNullable<typeof e> => e !== null);
  if (valid.length === 0) return null;

  const metricsList = valid.map((v) => extractMetricsFromRaw(v.raw));
  const avgNum = (fn: (m: (typeof metricsList)[0]) => number, dec = 1) =>
    Number((metricsList.reduce((acc, m) => acc + fn(m), 0) / metricsList.length).toFixed(dec));

  const firstM = metricsList[0];
  const lastM = metricsList[metricsList.length - 1];
  const openSessions = valveEvents.filter((e) => e.eventType === "OPEN_CLOSE");
  const totalDur = valveEvents.reduce((acc, e) => acc + e.durationSec, 0);
  const totalDeltaMl = Number(valveEvents.reduce((acc, e) => acc + e.debitDeltaMl, 0).toFixed(1));
  const openSummaryLabel =
    openSessions.length > 0
      ? `${openSessions[0].openTime} → ${openSessions[openSessions.length - 1].closeTime}`
      : valveEvents.length > 0
      ? `Pulsa ${valveEvents[0].openTime}`
      : undefined;

  const row: FirebaseReadingRow = {
    id: `day_${date}`,
    date,
    timeKey: date,
    timeLabel: formatShortDateId(date, false),
    dateLabel: formatShortDateId(date, true),
    fullTimeWib: `${formatShortDateId(date, true)} (${valid[0].key.slice(0, 5).replace("-", ":")} – ${valid[valid.length - 1].key.slice(0, 5).replace("-", ":")} WIB)`,
    avgMoisture: avgNum((m) => m.avgMoisture, 1),
    ph: avgNum((m) => m.ph, 2),
    temperature: avgNum((m) => m.temperature, 1),
    ec: Math.round(avgNum((m) => m.ec, 0)),
    n: Math.round(avgNum((m) => m.n, 0)),
    p: Math.round(avgNum((m) => m.p, 0)),
    k: Math.round(avgNum((m) => m.k, 0)),
    s1_moisture: avgNum((m) => m.s1_moisture, 1),
    s2_moisture: avgNum((m) => m.s2_moisture, 1),
    s3_moisture: avgNum((m) => m.s3_moisture, 1),
    s4_moisture: avgNum((m) => m.s4_moisture, 1),
    valveStatus: openSessions.length > 0 ? "OPEN" : lastM.valveStatus,
    hadValveOpen: valveEvents.length > 0,
    openCount: valveEvents.length,
    openDurationSec: totalDur,
    openWindowLabel: openSummaryLabel,
    debit: Math.max(...metricsList.map((m) => m.debit), ...valveEvents.map((e) => e.maxDebit)),
    totalDebit: lastM.totalDebit || firstM.totalDebit,
    debitDeltaMl: totalDeltaMl,
    sampleCount: metricsList.length,
    hasData: true,
  };

  if (isPastDay) {
    await setFirebaseHistoryCache(cacheKey, row);
  }
  return row;
}

async function fetchHourSlotRow(
  date: string,
  hour: number,
  valveEventsForDay: ValveSessionEvent[],
  forceRefresh = false
): Promise<FirebaseReadingRow> {
  const hh = pad2(hour);
  const wibNow = getWibNowParts();
  const isPastHour = date < wibNow.date || (date === wibNow.date && hour < wibNow.hour);
  const cacheKey = `hour_row_v1_${date}_${hh}`;

  const matchingEvents = valveEventsForDay.filter((e) => e.openTime.startsWith(`${hh}:`) || e.closeTime.startsWith(`${hh}:`));
  const openSessions = matchingEvents.filter((e) => e.eventType === "OPEN_CLOSE");
  const totalDur = matchingEvents.reduce((acc, e) => acc + e.durationSec, 0);
  const totalDeltaMl = Number(matchingEvents.reduce((acc, e) => acc + e.debitDeltaMl, 0).toFixed(1));

  if (isPastHour && !forceRefresh) {
    const cached = await getFirebaseHistoryCache<FirebaseReadingRow>(cacheKey);
    if (cached) {
      return {
        ...cached,
        hadValveOpen: matchingEvents.length > 0 || cached.hadValveOpen,
        openCount: matchingEvents.length,
        openDurationSec: totalDur,
        debitDeltaMl: totalDeltaMl,
        openWindowLabel:
          openSessions.length > 0
            ? `${openSessions[0].openTime} → ${openSessions[0].closeTime}`
            : matchingEvents.length > 0
            ? `Aliran ${matchingEvents[0].openTime}`
            : undefined,
      };
    }
  }

  const qFirst = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${hh}-00-00"`)}&endAt=${encodeURIComponent(`"${hh}-59-59"`)}&limitToFirst=1`;
  const qLast = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${hh}-00-00"`)}&endAt=${encodeURIComponent(`"${hh}-59-59"`)}&limitToLast=1`;
  const [r1, r2] = await Promise.all([queryEdgeRecord(date, qFirst), queryEdgeRecord(date, qLast)]);

  if (!r1) {
    return {
      id: `hr_${date}_${hh}`,
      date,
      timeKey: `${hh}-00-00`,
      timeLabel: `${hh}:00`,
      dateLabel: formatShortDateId(date, false),
      fullTimeWib: `${formatShortDateId(date, true)} • ${hh}:00 WIB`,
      avgMoisture: 0,
      ph: 0,
      temperature: 0,
      ec: 0,
      n: 0,
      p: 0,
      k: 0,
      s1_moisture: 0,
      s2_moisture: 0,
      s3_moisture: 0,
      s4_moisture: 0,
      valveStatus: "CLOSED",
      hadValveOpen: false,
      openCount: 0,
      openDurationSec: 0,
      debit: 0,
      totalDebit: 0,
      debitDeltaMl: 0,
      sampleCount: 0,
      hasData: false,
    };
  }

  const m1 = extractMetricsFromRaw(r1.raw);
  const m2 = r2 ? extractMetricsFromRaw(r2.raw) : m1;

  const row: FirebaseReadingRow = {
    id: `hr_${date}_${hh}`,
    date,
    timeKey: r1.key,
    timeLabel: `${hh}:00`,
    dateLabel: formatShortDateId(date, false),
    fullTimeWib: `${formatShortDateId(date, true)} • ${hh}:00 WIB`,
    avgMoisture: Number(((m1.avgMoisture + m2.avgMoisture) / 2).toFixed(1)),
    ph: Number(((m1.ph + m2.ph) / 2).toFixed(2)),
    temperature: Number(((m1.temperature + m2.temperature) / 2).toFixed(1)),
    ec: Math.round((m1.ec + m2.ec) / 2),
    n: Math.round((m1.n + m2.n) / 2),
    p: Math.round((m1.p + m2.p) / 2),
    k: Math.round((m1.k + m2.k) / 2),
    s1_moisture: Number(((m1.s1_moisture + m2.s1_moisture) / 2).toFixed(1)),
    s2_moisture: Number(((m1.s2_moisture + m2.s2_moisture) / 2).toFixed(1)),
    s3_moisture: Number(((m1.s3_moisture + m2.s3_moisture) / 2).toFixed(1)),
    s4_moisture: Number(((m1.s4_moisture + m2.s4_moisture) / 2).toFixed(1)),
    valveStatus: openSessions.length > 0 || m1.valveStatus === "OPEN" || m2.valveStatus === "OPEN" ? "OPEN" : "CLOSED",
    hadValveOpen: matchingEvents.length > 0 || m1.valveStatus === "OPEN" || m2.valveStatus === "OPEN",
    openCount: matchingEvents.length,
    openDurationSec: totalDur,
    openWindowLabel:
      openSessions.length > 0
        ? `${openSessions[0].openTime} → ${openSessions[0].closeTime}`
        : matchingEvents.length > 0
        ? `Aliran ${matchingEvents[0].openTime}`
        : undefined,
    debit: Math.max(m1.debit, m2.debit, ...matchingEvents.map((e) => e.maxDebit)),
    totalDebit: m2.totalDebit,
    debitDeltaMl: totalDeltaMl || Number(Math.max(0, m2.totalDebit - m1.totalDebit).toFixed(1)),
    sampleCount: r2 && r2.key !== r1.key ? 2 : 1,
    hasData: true,
  };

  if (isPastHour) {
    await setFirebaseHistoryCache(cacheKey, row);
  }
  return row;
}

/**
 * Mengambil 1 halaman (tepat <= 20 baris) log pembacaan langsung dari Firebase RTDB
 * dengan filter granularitas: "minute" | "hour" | "day" mulai 25 November 2026 00:00 WIB.
 */
export async function fetchReadingLogsPage(params: {
  granularity: LogGranularity;
  dateFilter: string; // "all" atau "YYYY-MM-DD"
  sortOrder: SortOrder;
  page: number;
  pageSize?: number;
  forceRefresh?: boolean;
}): Promise<PaginatedResult<FirebaseReadingRow>> {
  const {
    granularity,
    dateFilter,
    sortOrder,
    page,
    pageSize = LOG_PAGE_SIZE,
    forceRefresh = false,
  } = params;

  const wibNow = getWibNowParts();
  const availableDates = await getAvailableFirebaseDates(forceRefresh);
  const targetDates =
    dateFilter !== "all" && availableDates.includes(dateFilter) ? [dateFilter] : availableDates;

  // ── 1. GRANULARITAS: PER HARI ──
  if (granularity === "day") {
    const orderedDates = sortOrder === "desc" ? [...targetDates].reverse() : [...targetDates];
    const totalItems = orderedDates.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const sliceDates = orderedDates.slice((safePage - 1) * pageSize, safePage * pageSize);

    const rows = await mapWithConcurrency(sliceDates, 4, (d) => fetchDaySummaryRow(d, forceRefresh));
    return {
      items: rows.filter((r): r is FirebaseReadingRow => r !== null),
      page: safePage,
      pageSize,
      totalItems,
      totalPages,
      availableDates,
      fetchedAt: Date.now(),
    };
  }

  // ── 2. GRANULARITAS: PER JAM ──
  if (granularity === "hour") {
    const slots: Array<{ date: string; hour: number }> = [];
    for (const d of targetDates) {
      const maxH = d === wibNow.date ? wibNow.hour : 23;
      for (let h = 0; h <= maxH; h++) {
        slots.push({ date: d, hour: h });
      }
    }
    const orderedSlots = sortOrder === "desc" ? [...slots].reverse() : slots;
    const totalItems = orderedSlots.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const pageSlots = orderedSlots.slice((safePage - 1) * pageSize, safePage * pageSize);

    // Ambil cache event katup hanya untuk tanggal yang tampil di halaman ini
    const uniqueDays = Array.from(new Set(pageSlots.map((s) => s.date)));
    const eventsByDay: Record<string, ValveSessionEvent[]> = {};
    await mapWithConcurrency(uniqueDays, 4, async (d) => {
      eventsByDay[d] = await scanDayValveEvents(d, forceRefresh);
    });

    const items = await mapWithConcurrency(pageSlots, 8, (slot) =>
      fetchHourSlotRow(slot.date, slot.hour, eventsByDay[slot.date] || [], forceRefresh)
    );

    return {
      items,
      page: safePage,
      pageSize,
      totalItems,
      totalPages,
      availableDates,
      fetchedAt: Date.now(),
    };
  }

  // ── 3. GRANULARITAS: PER MENIT (1 Blok 20-menit per Slide = 1 Query Range Firebase Ringan!) ──
  // Total blok per hari: 72 blok (00:00-00:19 s/d 23:40-23:59)
  interface MinuteWindow {
    date: string;
    startMinIdx: number; // 0, 20, 40, ..., 1420
    endMinIdx: number;   // 19, 39, ..., 1439 (atau menit berjalan hari ini)
  }

  const windows: MinuteWindow[] = [];
  const nowMinutesToday = wibNow.hour * 60 + wibNow.minute;

  for (const d of targetDates) {
    const maxMin = d === wibNow.date ? nowMinutesToday : 1439;
    for (let mStart = 0; mStart <= maxMin; mStart += pageSize) {
      windows.push({
        date: d,
        startMinIdx: mStart,
        endMinIdx: Math.min(mStart + pageSize - 1, maxMin),
      });
    }
  }

  const orderedWindows = sortOrder === "desc" ? [...windows].reverse() : windows;
  const totalPages = Math.max(1, orderedWindows.length);
  const safePage = Math.max(1, Math.min(page, totalPages));
  const activeWin = orderedWindows[safePage - 1];

  // Hitung totalItems mendekati aktual berdasarkan semua menit pada rentang tanggal
  const totalItems = windows.reduce((acc, w) => acc + (w.endMinIdx - w.startMinIdx + 1), 0);

  if (!activeWin) {
    return { items: [], page: 1, pageSize, totalItems: 0, totalPages: 1, availableDates, fetchedAt: Date.now() };
  }

  const sHH = pad2(Math.floor(activeWin.startMinIdx / 60));
  const sMM = pad2(activeWin.startMinIdx % 60);
  const eHH = pad2(Math.floor(activeWin.endMinIdx / 60));
  const eMM = pad2(activeWin.endMinIdx % 60);

  const rangeCacheKey = `min_win_v1_${activeWin.date}_${sHH}${sMM}_${eHH}${eMM}`;
  const isPastWindow =
    activeWin.date < wibNow.date ||
    (activeWin.date === wibNow.date && activeWin.endMinIdx < nowMinutesToday - 2);

  if (isPastWindow && !forceRefresh) {
    const cachedWin = await getFirebaseHistoryCache<FirebaseReadingRow[]>(rangeCacheKey);
    if (cachedWin) {
      return {
        items: sortOrder === "desc" ? [...cachedWin].reverse() : cachedWin,
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
        availableDates,
        fetchedAt: Date.now(),
        fromCache: true,
      };
    }
  }

  // Query 1 range tipis (~200-350 KB) langsung dari Firebase RTDB
  const rawRecords = await queryRangeRecords(activeWin.date, `${sHH}-${sMM}-00`, `${eHH}-${eMM}-59`);

  // Kelompokkan per menit (HH-MM)
  const grouped = new Map<string, Array<{ key: string; raw: RawFirebaseReading }>>();
  for (const r of rawRecords) {
    const hhmmKey = r.key.slice(0, 5); // "HH-MM"
    const bucket = grouped.get(hhmmKey);
    if (bucket) bucket.push(r);
    else grouped.set(hhmmKey, [r]);
  }

  const rows: FirebaseReadingRow[] = [];
  for (let mIdx = activeWin.startMinIdx; mIdx <= activeWin.endMinIdx; mIdx++) {
    const hh = pad2(Math.floor(mIdx / 60));
    const mm = pad2(mIdx % 60);
    const mapKey = `${hh}-${mm}`;
    const list = grouped.get(mapKey) || [];

    if (list.length === 0) {
      rows.push({
        id: `min_${activeWin.date}_${mapKey}`,
        date: activeWin.date,
        timeKey: `${mapKey}-00`,
        timeLabel: `${hh}:${mm}`,
        dateLabel: formatShortDateId(activeWin.date, false),
        fullTimeWib: `${formatShortDateId(activeWin.date, true)} • ${hh}:${mm} WIB`,
        avgMoisture: 0,
        ph: 0,
        temperature: 0,
        ec: 0,
        n: 0,
        p: 0,
        k: 0,
        s1_moisture: 0,
        s2_moisture: 0,
        s3_moisture: 0,
        s4_moisture: 0,
        valveStatus: "CLOSED",
        hadValveOpen: false,
        openCount: 0,
        openDurationSec: 0,
        debit: 0,
        totalDebit: 0,
        debitDeltaMl: 0,
        sampleCount: 0,
        hasData: false,
      });
      continue;
    }

    const metrics = list.map((x) => extractMetricsFromRaw(x.raw));
    const avgM = (fn: (m: (typeof metrics)[0]) => number, dec = 1) =>
      Number((metrics.reduce((acc, m) => acc + fn(m), 0) / metrics.length).toFixed(dec));

    const openTicks = list.filter((_, idx) => metrics[idx].valveStatus === "OPEN");
    const firstTd = metrics[0].totalDebit;
    const lastTd = metrics[metrics.length - 1].totalDebit;
    const tdDelta = Number(Math.max(0, lastTd - firstTd).toFixed(1));
    const maxDebit = Math.max(...metrics.map((m) => m.debit));

    const hadOpen = openTicks.length > 0;
    const hadFlow = tdDelta > 0.2 || maxDebit > 0;

    rows.push({
      id: `min_${activeWin.date}_${mapKey}`,
      date: activeWin.date,
      timeKey: list[0].key,
      timeLabel: `${hh}:${mm}`,
      dateLabel: formatShortDateId(activeWin.date, false),
      fullTimeWib: `${formatShortDateId(activeWin.date, true)} • ${hh}:${mm} WIB`,
      avgMoisture: avgM((m) => m.avgMoisture, 1),
      ph: avgM((m) => m.ph, 2),
      temperature: avgM((m) => m.temperature, 1),
      ec: Math.round(avgM((m) => m.ec, 0)),
      n: Math.round(avgM((m) => m.n, 0)),
      p: Math.round(avgM((m) => m.p, 0)),
      k: Math.round(avgM((m) => m.k, 0)),
      s1_moisture: avgM((m) => m.s1_moisture, 1),
      s2_moisture: avgM((m) => m.s2_moisture, 1),
      s3_moisture: avgM((m) => m.s3_moisture, 1),
      s4_moisture: avgM((m) => m.s4_moisture, 1),
      valveStatus: hadOpen ? "OPEN" : "CLOSED",
      hadValveOpen: hadOpen || hadFlow,
      openCount: hadOpen ? 1 : hadFlow ? 1 : 0,
      openDurationSec: hadOpen ? Math.max(1, keyToSeconds(openTicks[openTicks.length - 1].key) - keyToSeconds(openTicks[0].key)) : 0,
      openWindowLabel: hadOpen
        ? `${openTicks[0].key.replace(/-/g, ":")} → ${openTicks[openTicks.length - 1].key.replace(/-/g, ":")}`
        : hadFlow
        ? `Aliran +${tdDelta} mL`
        : undefined,
      debit: maxDebit,
      totalDebit: lastTd,
      debitDeltaMl: tdDelta,
      sampleCount: list.length,
      hasData: true,
    });
  }

  if (isPastWindow) {
    await setFirebaseHistoryCache(rangeCacheKey, rows);
  }

  return {
    items: sortOrder === "desc" ? [...rows].reverse() : rows,
    page: safePage,
    pageSize,
    totalItems,
    totalPages,
    availableDates,
    fetchedAt: Date.now(),
  };
}

/**
 * Menghitung halaman (slide) keberapa tempat jam tertentu (misal "08:00") berada pada mode Per Menit atau Per Jam.
 */
export function computePageForDateAndHour(params: {
  granularity: LogGranularity | ValveLogViewMode;
  targetDate: string;
  targetHour: number;
  dates: string[];
  sortOrder: SortOrder;
  pageSize?: number;
}): number {
  const { granularity, targetDate, targetHour, dates, sortOrder, pageSize = LOG_PAGE_SIZE } = params;
  const wibNow = getWibNowParts();

  if (granularity === "minute") {
    const windows: Array<{ date: string; startMinIdx: number }> = [];
    const nowMin = wibNow.hour * 60 + wibNow.minute;
    for (const d of dates) {
      const maxMin = d === wibNow.date ? nowMin : 1439;
      for (let m = 0; m <= maxMin; m += pageSize) {
        windows.push({ date: d, startMinIdx: m });
      }
    }
    const ordered = sortOrder === "desc" ? [...windows].reverse() : windows;
    const targetMin = targetHour * 60;
    const idx = ordered.findIndex(
      (w) => w.date === targetDate && w.startMinIdx <= targetMin && targetMin < w.startMinIdx + pageSize
    );
    return idx >= 0 ? idx + 1 : 1;
  }

  if (granularity === "hour") {
    const slots: Array<{ date: string; hour: number }> = [];
    for (const d of dates) {
      const maxH = d === wibNow.date ? wibNow.hour : 23;
      for (let h = 0; h <= maxH; h++) {
        slots.push({ date: d, hour: h });
      }
    }
    const ordered = sortOrder === "desc" ? [...slots].reverse() : slots;
    const idx = ordered.findIndex((s) => s.date === targetDate && s.hour === targetHour);
    return idx >= 0 ? Math.floor(idx / pageSize) + 1 : 1;
  }

  return 1;
}

// ─── API Publik 2: Log Buka-Tutup Solenoid Valve (Mulai 25 Nov 2026) ───────────

export async function fetchAllValveEvents(params: {
  dateFilter?: string;
  forceRefresh?: boolean;
}): Promise<{
  events: ValveSessionEvent[];
  availableDates: string[];
  totalOpenSessions: number;
  totalPulseEvents: number;
  totalWaterMl: number;
  totalDurationSec: number;
}> {
  const { dateFilter = "all", forceRefresh = false } = params;
  const availableDates = await getAvailableFirebaseDates(forceRefresh);
  const targetDates =
    dateFilter !== "all" && availableDates.includes(dateFilter) ? [dateFilter] : availableDates;

  const perDay = await mapWithConcurrency(targetDates, 3, (d) => scanDayValveEvents(d, forceRefresh));
  const merged = perDay.flat();

  return {
    events: merged,
    availableDates,
    totalOpenSessions: merged.filter((e) => e.eventType === "OPEN_CLOSE").length,
    totalPulseEvents: merged.filter((e) => e.eventType === "FLOW_PULSE").length,
    totalWaterMl: Number(merged.reduce((acc, e) => acc + e.debitDeltaMl, 0).toFixed(1)),
    totalDurationSec: merged.reduce((acc, e) => acc + e.durationSec, 0),
  };
}

export async function fetchValveLogsPage(params: {
  viewMode: ValveLogViewMode;
  dateFilter: string;
  sortOrder: SortOrder;
  page: number;
  pageSize?: number;
  forceRefresh?: boolean;
}): Promise<{
  sessions?: PaginatedResult<ValveSessionEvent>;
  rows?: PaginatedResult<FirebaseReadingRow>;
  summary: {
    totalOpenSessions: number;
    totalPulseEvents: number;
    totalWaterMl: number;
    totalDurationSec: number;
    lastEvent: ValveSessionEvent | null;
  };
}> {
  const {
    viewMode,
    dateFilter,
    sortOrder,
    page,
    pageSize = LOG_PAGE_SIZE,
    forceRefresh = false,
  } = params;

  const allStats = await fetchAllValveEvents({ dateFilter, forceRefresh });
  const summary = {
    totalOpenSessions: allStats.totalOpenSessions,
    totalPulseEvents: allStats.totalPulseEvents,
    totalWaterMl: allStats.totalWaterMl,
    totalDurationSec: allStats.totalDurationSec,
    lastEvent: allStats.events.length > 0 ? allStats.events[allStats.events.length - 1] : null,
  };

  if (viewMode === "sessions") {
    const ordered = sortOrder === "desc" ? [...allStats.events].reverse() : [...allStats.events];
    const totalItems = ordered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const items = ordered.slice((safePage - 1) * pageSize, safePage * pageSize);
    return {
      sessions: {
        items,
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
        availableDates: allStats.availableDates,
        fetchedAt: Date.now(),
      },
      summary,
    };
  }

  const rows = await fetchReadingLogsPage({
    granularity: viewMode,
    dateFilter,
    sortOrder,
    page,
    pageSize,
    forceRefresh,
  });

  return { rows, summary };
}

/**
 * Mengambil seri grafik langsung dari Firebase untuk halaman Pantauan & Analitik
 * (maksimal 24–30 titik agar Recharts selalu halus & tidak berat).
 */
export async function fetchFirebaseChartSeries(params: {
  granularity: LogGranularity;
  dateFilter: string;
  page: number;
  forceRefresh?: boolean;
}): Promise<FirebaseReadingRow[]> {
  const { granularity, dateFilter, page, forceRefresh = false } = params;
  const res = await fetchReadingLogsPage({
    granularity,
    dateFilter,
    sortOrder: "asc",
    page,
    pageSize: granularity === "hour" && dateFilter !== "all" ? 24 : LOG_PAGE_SIZE,
    forceRefresh,
  });
  return res.items.filter((i) => i.hasData);
}
