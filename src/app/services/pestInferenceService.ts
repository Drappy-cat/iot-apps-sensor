import type * as ORT from "onnxruntime-web/wasm";
import {
  AIInferenceResult,
  AIModelStatus,
  BoundingBox,
  BoundingBoxDetection,
  PEST_CLASS_NAMES,
  PEST_SHORT_LABELS,
  PestClassId,
} from "../types/pestDetection";

const MODEL_URL = "/models/pest_yolo11s.onnx";
const WASM_BASE_PATH = "/ort/";
const INPUT_SIZE = 640;
const DEFAULT_CONF_THRESHOLD = 0.35;
const DEFAULT_IOU_THRESHOLD = 0.45;
const MAX_DETECTIONS = 30;

type ImageSource =
  | HTMLImageElement
  | HTMLVideoElement
  | HTMLCanvasElement
  | ImageBitmap;

type StatusListener = (status: AIModelStatus, error?: string | null) => void;

let ortModule: typeof ORT | null = null;
let cachedSession: ORT.InferenceSession | null = null;
let sessionLoadingPromise: Promise<ORT.InferenceSession> | null = null;
let currentStatus: AIModelStatus = "idle";
let lastError: string | null = null;
const statusListeners = new Set<StatusListener>();

function notifyStatus(status: AIModelStatus, error: string | null = null) {
  currentStatus = status;
  lastError = error;
  statusListeners.forEach((listener) => listener(status, error));
}

export function getPestModelStatus(): { status: AIModelStatus; error: string | null } {
  return { status: currentStatus, error: lastError };
}

export function subscribePestModelStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(currentStatus, lastError);
  return () => {
    statusListeners.delete(listener);
  };
}

export async function loadPestModel(): Promise<ORT.InferenceSession> {
  if (cachedSession) {
    return cachedSession;
  }
  if (sessionLoadingPromise) {
    return sessionLoadingPromise;
  }

  notifyStatus("loading", null);

  sessionLoadingPromise = (async () => {
    try {
      const ort = await import("onnxruntime-web/wasm");
      ortModule = ort;

      // Aset WASM lokal di public/ort/ agar tetap jalan 100% offline di Android Capacitor & Vercel
      ort.env.wasm.wasmPaths = WASM_BASE_PATH;
      // numThreads=1 menghindari kebutuhan header COOP/COEP (SharedArrayBuffer)
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;

      const session = await ort.InferenceSession.create(MODEL_URL, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });

      cachedSession = session;
      notifyStatus("ready", null);
      return session;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal memuat model ONNX YOLOv11s.";
      notifyStatus("error", msg);
      sessionLoadingPromise = null;
      throw err;
    }
  })();

  return sessionLoadingPromise;
}

function getSourceDimensions(source: ImageSource): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) {
    return {
      width: source.videoWidth || 640,
      height: source.videoHeight || 480,
    };
  }
  if (source instanceof HTMLImageElement) {
    return {
      width: source.naturalWidth || source.width || 640,
      height: source.naturalHeight || source.height || 480,
    };
  }
  return {
    width: source.width || 640,
    height: source.height || 480,
  };
}

interface PreprocessResult {
  tensorData: Float32Array;
  scale: number;
  padX: number;
  padY: number;
  srcWidth: number;
  srcHeight: number;
}

function preprocessLetterbox(
  source: ImageSource,
  inputSize: number = INPUT_SIZE
): PreprocessResult {
  const { width: srcWidth, height: srcHeight } = getSourceDimensions(source);
  const scale = Math.min(inputSize / srcWidth, inputSize / srcHeight);
  const newW = Math.round(srcWidth * scale);
  const newH = Math.round(srcHeight * scale);
  const padX = Math.floor((inputSize - newW) / 2);
  const padY = Math.floor((inputSize - newH) / 2);

  const canvas = document.createElement("canvas");
  canvas.width = inputSize;
  canvas.height = inputSize;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas 2D context tidak tersedia untuk preprocessing gambar.");
  }

  // Warna padding standar Ultralytics YOLO: rgb(114, 114, 114)
  ctx.fillStyle = "rgb(114, 114, 114)";
  ctx.fillRect(0, 0, inputSize, inputSize);
  ctx.drawImage(source, 0, 0, srcWidth, srcHeight, padX, padY, newW, newH);

  const { data } = ctx.getImageData(0, 0, inputSize, inputSize);
  const area = inputSize * inputSize;
  const tensorData = new Float32Array(3 * area);

  for (let i = 0; i < area; i++) {
    const px = i * 4;
    tensorData[i] = data[px] / 255.0;
    tensorData[area + i] = data[px + 1] / 255.0;
    tensorData[2 * area + i] = data[px + 2] / 255.0;
  }

  return { tensorData, scale, padX, padY, srcWidth, srcHeight };
}

function computeIoU(a: BoundingBox, b: BoundingBox): number {
  const interX1 = Math.max(a.x1, b.x1);
  const interY1 = Math.max(a.y1, b.y1);
  const interX2 = Math.min(a.x2, b.x2);
  const interY2 = Math.min(a.y2, b.y2);

  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
  const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
  const union = areaA + areaB - interArea;
  return union > 0 ? interArea / union : 0;
}

function classAwareNMS(
  candidates: BoundingBoxDetection[],
  iouThreshold: number,
  maxDetections: number
): BoundingBoxDetection[] {
  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence);
  const kept: BoundingBoxDetection[] = [];

  for (const cand of sorted) {
    let suppressed = false;
    for (const prev of kept) {
      if (prev.classId === cand.classId && computeIoU(prev.bbox, cand.bbox) > iouThreshold) {
        suppressed = true;
        break;
      }
    }
    if (!suppressed) {
      kept.push(cand);
      if (kept.length >= maxDetections) break;
    }
  }

  return kept;
}

function decodeYolo11Output(
  data: Float32Array,
  dims: readonly number[],
  prep: PreprocessResult,
  confThreshold: number,
  iouThreshold: number
): BoundingBoxDetection[] {
  const numClasses = PEST_CLASS_NAMES.length;
  const expectedChannels = 4 + numClasses;

  // Format default Ultralytics ONNX: [1, 10, 8400] (channels-first)
  let channelsFirst = true;
  let numAnchors = 8400;
  let stride = expectedChannels;

  if (dims.length === 3) {
    if (dims[1] === expectedChannels) {
      channelsFirst = true;
      numAnchors = dims[2];
    } else if (dims[2] === expectedChannels) {
      channelsFirst = false;
      numAnchors = dims[1];
      stride = dims[2];
    } else {
      channelsFirst = dims[1] < dims[2];
      numAnchors = channelsFirst ? dims[2] : dims[1];
      stride = channelsFirst ? dims[1] : dims[2];
    }
  }

  const candidates: BoundingBoxDetection[] = [];

  for (let i = 0; i < numAnchors; i++) {
    let bestClassId = -1;
    let bestScore = confThreshold;

    for (let c = 0; c < numClasses; c++) {
      const score = channelsFirst
        ? data[(4 + c) * numAnchors + i]
        : data[i * stride + (4 + c)];
      if (score >= bestScore) {
        bestScore = score;
        bestClassId = c;
      }
    }

    if (bestClassId < 0) continue;

    const cx = channelsFirst ? data[i] : data[i * stride];
    const cy = channelsFirst ? data[numAnchors + i] : data[i * stride + 1];
    const w = channelsFirst ? data[2 * numAnchors + i] : data[i * stride + 2];
    const h = channelsFirst ? data[3 * numAnchors + i] : data[i * stride + 3];

    const x1 = Math.max(0, Math.min(prep.srcWidth, (cx - w / 2 - prep.padX) / prep.scale));
    const y1 = Math.max(0, Math.min(prep.srcHeight, (cy - h / 2 - prep.padY) / prep.scale));
    const x2 = Math.max(0, Math.min(prep.srcWidth, (cx + w / 2 - prep.padX) / prep.scale));
    const y2 = Math.max(0, Math.min(prep.srcHeight, (cy + h / 2 - prep.padY) / prep.scale));

    if (x2 - x1 < 4 || y2 - y1 < 4) continue;

    const label = PEST_CLASS_NAMES[bestClassId];
    candidates.push({
      classId: bestClassId,
      label,
      displayName: PEST_SHORT_LABELS[label],
      confidence: bestScore,
      bbox: { x1, y1, x2, y2 },
    });
  }

  return classAwareNMS(candidates, iouThreshold, MAX_DETECTIONS);
}

function selectPrimaryDetection(
  detections: BoundingBoxDetection[]
): { primaryClass: PestClassId | null; primaryConfidence: number } {
  if (detections.length === 0) {
    return { primaryClass: null, primaryConfidence: 0 };
  }

  // Jika ada hama/penyakit dan daun sehat bersamaan, prioritaskan hama/penyakit
  const pestOrDisease = detections.filter((d) => d.label !== "tanaman_sehat");
  const pool = pestOrDisease.length > 0 ? pestOrDisease : detections;
  const top = pool[0]; // sudah terurut berdasarkan confidence tertinggi

  return {
    primaryClass: top.label,
    primaryConfidence: top.confidence,
  };
}

export async function detectPestsFromSource(
  source: ImageSource,
  options?: {
    confThreshold?: number;
    iouThreshold?: number;
  }
): Promise<AIInferenceResult> {
  const confThreshold = options?.confThreshold ?? DEFAULT_CONF_THRESHOLD;
  const iouThreshold = options?.iouThreshold ?? DEFAULT_IOU_THRESHOLD;

  const session = await loadPestModel();
  if (!ortModule) {
    throw new Error("ONNX Runtime belum terinisialisasi.");
  }

  const start = performance.now();
  const prep = preprocessLetterbox(source, INPUT_SIZE);
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];

  const inputTensor = new ortModule.Tensor("float32", prep.tensorData, [
    1,
    3,
    INPUT_SIZE,
    INPUT_SIZE,
  ]);

  const results = await session.run({ [inputName]: inputTensor });
  const outputTensor = results[outputName];
  const outputData = outputTensor.data as Float32Array;

  const detections = decodeYolo11Output(
    outputData,
    outputTensor.dims,
    prep,
    confThreshold,
    iouThreshold
  );

  const classCounts: Partial<Record<PestClassId, number>> = {};
  for (const det of detections) {
    classCounts[det.label] = (classCounts[det.label] || 0) + 1;
  }

  const { primaryClass, primaryConfidence } = selectPrimaryDetection(detections);
  const inferenceTimeMs = Math.round(performance.now() - start);

  return {
    primaryClass,
    primaryConfidence,
    detections,
    classCounts,
    inferenceTimeMs,
    imageWidth: prep.srcWidth,
    imageHeight: prep.srcHeight,
  };
}

export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gagal memuat gambar untuk dianalisis AI."));
    img.src = dataUrl;
  });
}

const CLASS_BOX_COLORS: Record<PestClassId, string> = {
  kutu_kebul: "#EF4444",        // Kritis (Merah)
  daun_layu_fusarium: "#EF4444", // Kritis (Merah)
  ulat_grayak: "#F97316",       // Tinggi (Oranye)
  ulat_penggulung: "#EAB308",   // Waspada (Kuning)
  kutu_daun_aphids: "#EAB308",  // Waspada (Kuning)
  tanaman_sehat: "#22C55E",     // Aman (Hijau)
};

export function renderAnnotatedSnapshot(
  source: ImageSource,
  detections: BoundingBoxDetection[],
  options?: {
    maxDimension?: number;
    watermark?: {
      moisture: number;
      ph: number;
      sourceTag: string;
      timestamp: string;
    };
  }
): string {
  const maxDim = options?.maxDimension ?? 960;
  const { width: srcW, height: srcH } = getSourceDimensions(source);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context tidak tersedia untuk menyimpan foto teranotasi.");
  }

  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, outW, outH);

  // Gambar bounding box & label hasil deteksi YOLOv11s
  const lineWidth = Math.max(2, Math.round(outW / 240));
  const fontSize = Math.max(11, Math.round(outW / 48));
  ctx.font = `bold ${fontSize}px sans-serif`;

  for (const det of detections) {
    const color = CLASS_BOX_COLORS[det.label] || "#3B82F6";
    const x1 = det.bbox.x1 * scale;
    const y1 = det.bbox.y1 * scale;
    const w = (det.bbox.x2 - det.bbox.x1) * scale;
    const h = (det.bbox.y2 - det.bbox.y1) * scale;

    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(x1, y1, w, h);

    const labelText = `${det.displayName} ${Math.round(det.confidence * 100)}%`;
    const textMetrics = ctx.measureText(labelText);
    const padH = 6;
    const labelH = fontSize + 8;
    const labelW = textMetrics.width + padH * 2;
    const labelX = Math.max(0, Math.min(outW - labelW, x1));
    const labelY = y1 - labelH >= 0 ? y1 - labelH : Math.min(outH - labelH, y1 + 2);

    ctx.fillStyle = color;
    ctx.fillRect(labelX, labelY, labelW, labelH);

    ctx.fillStyle = "#FFFFFF";
    ctx.textBaseline = "middle";
    ctx.fillText(labelText, labelX + padH, labelY + labelH / 2);
  }

  // Banner watermark sensor di bagian bawah (digambar SETELAH inferensi AI)
  if (options?.watermark) {
    const { moisture, ph, sourceTag, timestamp } = options.watermark;
    const bannerHeight = Math.max(36, Math.round(outH * 0.085));
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(0, outH - bannerHeight, outW, bannerHeight);

    const wmFont = Math.max(11, Math.round(bannerHeight * 0.34));
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `bold ${wmFont}px sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillText(
      `Kelembaban: ${moisture.toFixed(1)}% | pH: ${ph.toFixed(1)} [${sourceTag}]`,
      12,
      outH - bannerHeight / 2
    );

    ctx.font = `${Math.max(10, wmFont - 2)}px sans-serif`;
    ctx.fillStyle = "#CBD5E1";
    const timeW = ctx.measureText(timestamp).width;
    ctx.fillText(timestamp, outW - timeW - 12, outH - bannerHeight / 2);
  }

  return canvas.toDataURL("image/jpeg", 0.82);
}
