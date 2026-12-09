# 🧅 ALLIUM SMART - IoT Smart Soil Monitoring, Irrigation Control & AI Pest Vision

[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4.0-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Firebase](https://img.shields.io/badge/Firebase-Realtime_DB-FFA611?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com)
[![Capacitor](https://img.shields.io/badge/Capacitor-v8.x-119EFF?style=flat-square&logo=capacitor&logoColor=white)](https://capacitorjs.com)
[![YOLOv11s ONNX](https://img.shields.io/badge/AI_Vision-YOLOv11s_ONNX-16A34A?style=flat-square)](https://docs.ultralytics.com)

Aplikasi multi-platform (**Web/Vercel & Android APK**) untuk memantau (*monitoring*) kualitas tanah secara *real-time*, mengendalikan irigasi (**Solenoid Valve**), merekam data offline di lapangan, serta mendeteksi **hama & penyakit daun secara langsung (on-device)** menggunakan model **YOLOv11s ONNX**.

---

## 🌾 Parameter Sensor yang Dipantau

Aplikasi berfokus pada **4 indikator utama tanah** serta audit pemakaian air irigasi:

| No | Parameter | Satuan | Rentang Normal | Fungsi |
|:---:|:---|:---:|:---:|:---|
| 1 | **Kelembaban Tanah (*Soil Moisture*)** | `%` | 50% – 80% | Menentukan kebutuhan penyiraman irigasi tetes & kontrol Solenoid Valve |
| 2 | **Suhu Tanah (*Soil Temperature*)** | `°C` | 20°C – 32°C | Pemantauan kondisi mikroklimat perakaran tanaman |
| 3 | **pH Tanah** | `pH` | 6.0 – 7.0 (Netral) | Menjaga keseimbangan keasaman tanah untuk penyerapan hara |
| 4 | **Nitrogen (N)** | `mg/kg` | 40 – 80 mg/kg | Evaluasi kecukupan unsur hara vegetatif tanaman |

---

## 🔄 Arsitektur & Workflow Sistem

```text
[Sensor Tanah Modbus RTU RS485] -> [MAX485] -> [Arduino Uno R3 / ESP32]
      ├── Online (Wi-Fi/Cloud) ──> Firebase RTDB (sensor_npk & test_kalibrasi/readings)
      │                                 │
      │                                 ▼
      └── Offline (USB Serial) ──> Web Serial API ──> IndexedDB ──> Auto-Sync ke Firebase
                                        │
                                        ▼
                       [Aplikasi ALLIUM SMART (Web & Android)]
                         ├── Dashboard Real-Time + Analisis Tanah & Kontrol Aktuator (/actuator_control)
                         ├── Analitik 4 Indikator, Log Firebase & Solenoid Valve (Paginasi + CSV/PDF)
                         └── Kamera AI Lapangan (Device Cam / ESP32-CAM / Upload Foto)
                                 │
                                 ▼
                     [YOLOv11s ONNX Runtime Web (On-Device / Offline)]
                       └── Bounding Box + 6 Kelas Hama/Penyakit + Rekomendasi Agronomi
```

### 1. Workflow Hardware & Sinkronisasi Data
- **Firmware IoT:** [soil_sensor_modbus_serial.ino](arduino/soil_sensor_modbus_serial.ino) (Arduino Uno R3) dan [soil_sensor_esp32_firmware.ino](esp32/soil_sensor_esp32_firmware.ino) (ESP32) membaca sensor Modbus RS485 (Slave ID `4`, `4800 bps`) setiap `2.5 detik`.
- **Mode Online:** Data dikirim ke Firebase Realtime Database (`sensor_npk` untuk live & `test_kalibrasi/readings` untuk log riwayat + Solenoid Valve).
- **Mode Offline Lapangan:** Data USB Serial (`115200 bps`) dibaca melalui **Web Serial API** ([webSerialService.ts](src/app/services/webSerialService.ts)), disimpan ke **IndexedDB** ([indexedDbService.ts](src/app/services/indexedDbService.ts)), dan disinkronkan otomatis ke Firebase saat koneksi tersedia ([syncService.ts](src/app/services/syncService.ts)).

### 2. Workflow Aplikasi & Navigasi
- **Akses & RBAC:** SplashScreen → Login (akun / QR Scan) dengan peran `Admin`, `Operator`, dan `Viewer`.
- **Dashboard (`/dashboard`):** Monitoring 4 indikator real-time, kontrol setpoint kelembaban & aktuator, serta **Kamera AI Lapangan** (mendukung kamera HP/webcam, ESP32-CAM MJPEG/WebSocket Relay, dan unggah foto).
- **Analitik (`/analytics`):** Grafik 4 indikator tanah (Recharts), log pembacaan sensor (paginasi 20 baris), dan ekspor **CSV & PDF**.
- **Jadwal & Log Valve (`/schedule`, `/valve-log`):** Jadwal otomasi dan riwayat sesi buka-tutup **Solenoid Valve** (durasi, debit air, delta volume).
- **Offline (`/offline`), Notifikasi (`/notifications`), Pengaturan (`/settings`):** Perekaman USB lokal, peringatan ambang batas, dan konfigurasi Firebase/perangkat.

### 3. Workflow AI Vision (YOLOv11s On-Device)
- **Training Pipeline ([training/batch_training.py](training/batch_training.py)):** Menggabungkan 6 dataset Roboflow (`11.123` train / `1.582` valid / `1.352` test) ke 6 kelas utama dengan auto-resume checkpoint dan `GpuThermalGuard` (`<= 75°C`). Hasil 50 epoch: Precision `75.1%`, Recall `74.1%`, `mAP50: 74.54%`.
- **Export ONNX ([training/export_onnx.py](training/export_onnx.py)):** Mengekspor `best.pt` menjadi `public/models/pest_yolo11s.onnx` (`opset=12`, `640×640`) beserta verifikasi paritas PyTorch vs ONNX.
- **Inferensi On-Device ([pestInferenceService.ts](src/app/services/pestInferenceService.ts)):** Menjalankan model menggunakan `onnxruntime-web/wasm` dengan aset WASM lokal (`public/ort/`) sehingga **100% dapat berjalan offline di Web maupun Android Capacitor**.
- **6 Kelas Deteksi:** `kutu_daun_aphids`, `ulat_grayak`, `daun_layu_fusarium`, `ulat_penggulung`, `kutu_kebul`, dan `tanaman_sehat` — terhubung langsung ke rekomendasi gejala, tindakan cepat, ramuan organik, dan korelasi sensor di [pestDatabase.ts](src/app/utils/pestDatabase.ts).

---

## 🚀 Menjalankan Aplikasi Secara Lokal

### 1. Instal Dependensi
```bash
npm install
```

### 2. Jalankan Mode Pengembangan
*(Script `predev` otomatis menyalin aset WASM ONNX ke `public/ort/`)*
```bash
npm run dev
```
Buka browser di `http://localhost:5173`.

### 3. Build untuk Produksi (Web / Vercel / Capacitor Android)
```bash
npm run build
```

### 4. Export Ulang Model AI (Jika Melakukan Training Ulang)
```bash
python training/export_onnx.py
```

---

## ☁️ Menghubungkan ke Firebase Realtime Database

Sensor (ESP32 / NodeMCU) mengirimkan data dalam format JSON ke Firebase Realtime Database:
```json
{
  "sensor_npk": {
    "moisture": 65.4,
    "temperature": 26.8,
    "ph": 6.7,
    "nitrogen": 48,
    "timestamp": 1773302400000
  }
}
```

Di aplikasi, buka menu **Pengaturan** → **Integrasi Cloud Firebase**, masukkan `Database URL` dan `API Key` Firebase Anda, lalu klik **Simpan & Hubungkan**.

---

## 👥 Tim Pengembang

- **Rizma Indra Pramuda** (25051204370) – Fullstack Developer
- **Putera Al Khalidi** (25051204362) – Front End Developer
- **Leony Andika Triwicaksono** (25051204324) – Penulis
