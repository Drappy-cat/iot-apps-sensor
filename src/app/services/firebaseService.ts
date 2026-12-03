import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase, ref, onValue, off, set, Database } from "firebase/database";
import { NPKSensorData, FirebaseConfigState } from "../types/sensor";

export const DEFAULT_FIREBASE_CONFIG: FirebaseConfigState = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "agriculture-esp32-2f547.firebaseapp.com",
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    "https://agriculture-esp32-2f547-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "agriculture-esp32-2f547",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "agriculture-esp32-2f547.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
  sensorPath: import.meta.env.VITE_FIREBASE_SENSOR_PATH || "test_kalibrasi/latest",
};

export const STORAGE_KEY_FIREBASE = "iot_firebase_config";
export const STORAGE_KEY_SIM_ENABLED = "iot_settings_sim_enabled";
export const STORAGE_KEY_SENSOR_MODE = "iot_sensor_mode_v2";

export type SensorMode = "focused" | "full_npk";

export function getSavedSensorMode(): SensorMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_SENSOR_MODE);
    if (saved === "focused" || saved === "full_npk") {
      return saved;
    }
    return "full_npk";
  } catch {
    return "full_npk";
  }
}

export function saveSensorMode(mode: SensorMode): void {
  localStorage.setItem(STORAGE_KEY_SENSOR_MODE, mode);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("iot-sensor-mode-changed"));
  }
}

export function getSavedFirebaseConfig(): FirebaseConfigState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FIREBASE);
    if (raw) {
      return { ...DEFAULT_FIREBASE_CONFIG, ...JSON.parse(raw) };
    }
  } catch (e) {
    console.warn("Failed to parse firebase config from storage", e);
  }
  return DEFAULT_FIREBASE_CONFIG;
}

export function saveFirebaseConfig(config: FirebaseConfigState) {
  localStorage.setItem(STORAGE_KEY_FIREBASE, JSON.stringify(config));
}

let dbInstance: Database | null = null;

export function initFirebase(config: FirebaseConfigState): Database | null {
  if (!config.databaseURL || !config.apiKey) {
    return null;
  }
  try {
    const app = getApps().length === 0 ? initializeApp(config) : getApp();
    dbInstance = getDatabase(app);
    return dbInstance;
  } catch (err) {
    console.error("Firebase init failed:", err);
    return null;
  }
}

export const INITIAL_SENSOR_DATA: NPKSensorData = {
  moisture: 65.4,
  temperature: 26.8,
  ph: 6.7,
  ec: 1350,
  nitrogen: 48,
  phosphorus: 35,
  potassium: 115,
  timestamp: Date.now(),
};

export function listenToNPKSensor(
  onData: (data: NPKSensorData) => void,
  onStatusChange: (status: "live" | "demo" | "connecting" | "error") => void
): () => void {
  const config = getSavedFirebaseConfig();
  const simEnabled = localStorage.getItem(STORAGE_KEY_SIM_ENABLED) === "true";

  // If user forces simulation or Firebase credentials are not provided
  if (simEnabled || !config.databaseURL) {
    onStatusChange("demo");
    const interval = setInterval(() => {
      const baseRaw = localStorage.getItem("iot_sim_base_data");
      let base: NPKSensorData = INITIAL_SENSOR_DATA;
      if (baseRaw) {
        try {
          base = { ...INITIAL_SENSOR_DATA, ...JSON.parse(baseRaw) };
        } catch (e) {
          // ignore
        }
      }

      const noise = Math.random() - 0.5;
      const simulated: NPKSensorData = {
        moisture: Math.max(10, Math.min(100, +(base.moisture + noise * 0.4).toFixed(1))),
        temperature: Math.max(15, Math.min(45, +((base.temperature ?? 26.8) + noise * 0.2).toFixed(1))),
        ph: Math.max(3.5, Math.min(9.5, +(base.ph + noise * 0.05).toFixed(2))),
        ec: Math.max(200, Math.min(3000, Math.round((base.ec ?? 1350) + noise * 10))),
        nitrogen: Math.max(5, Math.min(200, Math.round((base.nitrogen ?? 48) + noise * 2))),
        phosphorus: Math.max(5, Math.min(150, Math.round((base.phosphorus ?? 35) + noise * 1.5))),
        potassium: Math.max(10, Math.min(300, Math.round((base.potassium ?? 115) + noise * 3))),
        timestamp: Date.now(),
      };

      onData(simulated);
    }, 2000);

    return () => clearInterval(interval);
  }

  // Connect to Firebase Realtime Database
  onStatusChange("connecting");
  const db = initFirebase(config);

  // If no Firebase SDK database instance (e.g. no apiKey provided), use direct REST polling from databaseURL
  if (!db) {
    const cleanUrl = config.databaseURL.replace(/\/$/, "");
    const fetchPath = config.sensorPath ? config.sensorPath.replace(/^\//, "") : "test_kalibrasi/latest";
    let isCancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(`${cleanUrl}/${fetchPath}.json`, { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const val = await res.json();
        if (val && !isCancelled) {
          const parsed: NPKSensorData = {
            moisture: Number(
              val.AvgMoisture ??
                val.sensor_1?.Moisture ??
                val.moisture ??
                val.kelembaban ??
                INITIAL_SENSOR_DATA.moisture
            ),
            temperature: Number(
              val.sensor_1?.Temperature ??
                val.temperature ??
                val.suhu ??
                INITIAL_SENSOR_DATA.temperature
            ),
            ph: Number(val.sensor_1?.PH ?? val.ph ?? INITIAL_SENSOR_DATA.ph),
            ec: Number(val.sensor_1?.Conductivity ?? val.ec ?? INITIAL_SENSOR_DATA.ec),
            nitrogen: Number(val.sensor_1?.N ?? val.nitrogen ?? val.n ?? INITIAL_SENSOR_DATA.nitrogen),
            phosphorus: Number(val.sensor_1?.P ?? val.phosphorus ?? val.p ?? INITIAL_SENSOR_DATA.phosphorus),
            potassium: Number(val.sensor_1?.K ?? val.potassium ?? val.k ?? INITIAL_SENSOR_DATA.potassium),
            timestamp: Date.now(),
          };
          onData(parsed);
          onStatusChange("live");
        }
      } catch (err) {
        if (!isCancelled) onStatusChange("error");
      }
    };

    poll();
    const interval = setInterval(poll, 3000);
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }

  const path = config.sensorPath || "sensor_npk";
  const sensorRef = ref(db, path);

  const unsubscribe = onValue(
    sensorRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const val = snapshot.val();
        const parsed: NPKSensorData = {
          moisture: Number(
            val.AvgMoisture ??
              val.sensor_1?.Moisture ??
              val.moisture ??
              val.kelembaban ??
              INITIAL_SENSOR_DATA.moisture
          ),
          temperature: Number(
            val.sensor_1?.Temperature ??
              val.temperature ??
              val.suhu ??
              INITIAL_SENSOR_DATA.temperature
          ),
          ph: Number(val.sensor_1?.PH ?? val.ph ?? INITIAL_SENSOR_DATA.ph),
          ec: Number(val.sensor_1?.Conductivity ?? val.ec ?? INITIAL_SENSOR_DATA.ec),
          nitrogen: Number(val.sensor_1?.N ?? val.nitrogen ?? val.n ?? INITIAL_SENSOR_DATA.nitrogen),
          phosphorus: Number(val.sensor_1?.P ?? val.phosphorus ?? val.p ?? INITIAL_SENSOR_DATA.phosphorus),
          potassium: Number(val.sensor_1?.K ?? val.potassium ?? val.k ?? INITIAL_SENSOR_DATA.potassium),
          timestamp: Number(val.timestamp ?? Date.now()),
        };
        onData(parsed);
        onStatusChange("live");
      } else {
        onStatusChange("error");
      }
    },
    (error) => {
      console.error("Firebase RTDB error:", error);
      onStatusChange("error");
    }
  );

  return () => {
    off(sensorRef);
  };
}

export interface ActuatorControlPayload {
  irrigationOn: boolean;
  fertilizerOn: boolean;
  setpointMoisture: number;
  mode: "auto" | "manual";
  updatedAt: number;
}

/**
 * Menulis balik (write-back) status aktuator & setpoint ke node /actuator_control di Firebase RTDB
 * agar mikrokontroler (ESP32) di lapangan dapat mengeksekusi relay pompa secara real-time.
 */
export async function updateActuatorControlInFirebase(
  payload: ActuatorControlPayload
): Promise<boolean> {
  const config = getSavedFirebaseConfig();
  const simEnabled = localStorage.getItem(STORAGE_KEY_SIM_ENABLED) === "true";

  if (simEnabled || !config.databaseURL || !config.apiKey) {
    return false;
  }

  try {
    const db = initFirebase(config);
    if (!db) return false;
    const actuatorRef = ref(db, "actuator_control");
    await set(actuatorRef, payload);
    return true;
  } catch (err) {
    console.warn("Gagal menyinkronkan status aktuator ke Firebase RTDB:", err);
    return false;
  }
}
