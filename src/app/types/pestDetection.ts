export const PEST_CLASS_NAMES = [
  "kutu_daun_aphids",
  "ulat_grayak",
  "daun_layu_fusarium",
  "ulat_penggulung",
  "kutu_kebul",
  "tanaman_sehat",
] as const;

export type PestClassId = (typeof PEST_CLASS_NAMES)[number];

export const PEST_SHORT_LABELS: Record<PestClassId, string> = {
  kutu_daun_aphids: "Kutu Daun (Aphids)",
  ulat_grayak: "Ulat Grayak",
  daun_layu_fusarium: "Daun Layu / Penyakit",
  ulat_penggulung: "Ulat Penggulung",
  kutu_kebul: "Kutu Kebul",
  tanaman_sehat: "Tanaman Sehat",
};

export interface BoundingBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface BoundingBoxDetection {
  classId: number;
  label: PestClassId;
  displayName: string;
  confidence: number;
  bbox: BoundingBox;
}

export type AIModelStatus = "idle" | "loading" | "ready" | "error";

export interface AIInferenceResult {
  primaryClass: PestClassId | null;
  primaryConfidence: number;
  detections: BoundingBoxDetection[];
  classCounts: Partial<Record<PestClassId, number>>;
  inferenceTimeMs: number;
  imageWidth: number;
  imageHeight: number;
}
