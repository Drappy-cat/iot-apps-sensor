import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "node_modules", "onnxruntime-web", "dist");
const destDir = path.join(rootDir, "public", "ort");

const FILES_TO_COPY = [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
];

if (!fs.existsSync(srcDir)) {
  console.warn("[prepare:ort] onnxruntime-web/dist belum tersedia, melewati copy WASM.");
  process.exit(0);
}

fs.mkdirSync(destDir, { recursive: true });

for (const file of FILES_TO_COPY) {
  const src = path.join(srcDir, file);
  const dst = path.join(destDir, file);
  if (!fs.existsSync(src)) {
    throw new Error(`[prepare:ort] File tidak ditemukan: ${src}`);
  }
  fs.copyFileSync(src, dst);
}

console.log(`[prepare:ort] Berhasil menyalin ${FILES_TO_COPY.length} aset WASM ke public/ort/`);
