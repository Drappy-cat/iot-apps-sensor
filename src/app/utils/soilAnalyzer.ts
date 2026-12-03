import { NPKSensorData, SoilAnalysis } from "../types/sensor";
import type { SensorMode } from "../services/firebaseService";

export function analyzeSoilData(
  data: NPKSensorData,
  setpointMoisture: number = 65,
  sensorMode: SensorMode = "full_npk"
): SoilAnalysis {
  const {
    moisture,
    ph,
    temperature = 26.8,
    nitrogen = 48,
  } = data;

  // Moisture evaluation
  let moistureStatus: "KERING" | "OPTIMAL" | "BASAH" = "OPTIMAL";
  let irrigationNeeded = false;
  if (moisture < setpointMoisture - 5) {
    moistureStatus = "KERING";
    irrigationNeeded = true;
  } else if (moisture > 82) {
    moistureStatus = "BASAH";
  }

  // pH evaluation
  let phStatus: "ASAM" | "NETRAL" | "BASA" = "NETRAL";
  if (ph < 6.0) {
    phStatus = "ASAM";
  } else if (ph > 7.5) {
    phStatus = "BASA";
  }

  const lowN = sensorMode === "full_npk" && nitrogen < 30;
  const highTemp = sensorMode === "full_npk" && temperature > 34;

  const fertilizerNeeded = phStatus !== "NETRAL" || lowN;

  let score = 96;

  if (ph < 5.5 || ph > 8.0) score -= 25;
  else if (ph < 6.0 || ph > 7.5) score -= 12;

  if (moistureStatus === "KERING") score -= 20;
  else if (moistureStatus === "BASAH") score -= 10;

  if (sensorMode === "full_npk") {
    if (lowN) score -= 14;
    if (highTemp || temperature < 18) score -= 10;
  }

  const fertilityScore = Math.max(30, Math.min(99, score));

  let status: SoilAnalysis["status"] = "OPTIMAL";
  let ruleActive = "Rule #1: 4 Indikator Tanah Seimbang";
  let recommendation = "Kelembaban, suhu, pH, dan nitrogen tanah optimal. Pertahankan target irigasi.";

  if (fertilityScore >= 88) {
    status = "SANGAT BAIK";
    ruleActive =
      sensorMode === "full_npk"
        ? "Rule #1: 4 Indikator Tanah Ideal (Optimal)"
        : "Rule #1: Tanah Sangat Subur & Seimbang";
    recommendation =
      sensorMode === "full_npk"
        ? `Kelembaban (${moisture}%), suhu (${temperature.toFixed(1)}°C), pH (${ph.toFixed(1)}), dan Nitrogen (${nitrogen} mg/kg) sangat ideal untuk perakaran.`
        : `Kelembaban (${moisture}%) dan pH tanah (${ph.toFixed(1)}) berada di batas ideal penyerapan nutrisi perakaran.`;
  } else if (moistureStatus === "KERING") {
    status = "KURANG SUBUR";
    ruleActive = "Rule #2: Defisit Kelembaban Tanah";
    recommendation = `Kelembaban (${moisture}%) di bawah target (${setpointMoisture}%). Disarankan aktifkan pompa irigasi tetes.`;
  } else if (lowN) {
    status = "KURANG SUBUR";
    ruleActive = "Rule #3: Defisiensi Nitrogen (N)";
    recommendation = `Kadar Nitrogen (${nitrogen} mg/kg) tergolong rendah (< 30 mg/kg). Disarankan pemberian pupuk sumber Nitrogen terukur.`;
  } else if (highTemp) {
    status = "KURANG SUBUR";
    ruleActive = "Rule #4: Suhu Tanah Tinggi";
    recommendation = `Suhu tanah cukup panas (${temperature.toFixed(1)}°C). Pertimbangkan penyiraman singkat atau penyesuaian mulsa.`;
  } else if (phStatus !== "NETRAL") {
    status = "KURANG SUBUR";
    ruleActive = "Rule #5: Anomali Keasaman pH";
    recommendation =
      phStatus === "ASAM"
        ? `pH tanah masam (${ph.toFixed(1)}). Taburkan kapur dolomit untuk menetralkan tanah ke pH 6.0-7.0.`
        : `pH tanah basa (${ph.toFixed(1)}). Tambahkan bahan organik atau kompos matang untuk menurunkan pH.`;
  } else {
    status = "OPTIMAL";
    ruleActive = "Rule #6: Parameter Terjaga";
    recommendation = "Kondisi kelembaban, suhu, pH, dan nitrogen tanah dalam batas toleransi normal.";
  }

  const confidence = Math.min(98, Math.max(78, Math.round(fertilityScore * 0.95 + 4)));

  return {
    status,
    confidence,
    fertilityScore,
    moistureStatus,
    phStatus,
    ruleActive,
    recommendation,
    irrigationNeeded,
    fertilizerNeeded,
  };
}
