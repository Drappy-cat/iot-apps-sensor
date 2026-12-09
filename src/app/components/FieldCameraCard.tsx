import { useState, useRef, useEffect } from "react";
import {
  Camera,
  CameraOff,
  RefreshCw,
  Sparkles,
  Download,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  X,
  Droplets,
  Activity,
  Scan,
  ShieldAlert,
  ShieldCheck,
  Bug,
  Leaf,
  Layers,
  ChevronDown,
  ChevronUp,
  Upload,
  Info,
  Smartphone,
  Radio,
  Wifi,
  WifiOff,
  Settings,
  Cloud,
  Clock,
  Image as ImageIcon,
  Video,
  Play,
  Film,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { NPKSensorData } from "../types/sensor";
import {
  PEST_DATABASE,
  PestDetectionResult,
  buildDiagnosisFromDetection,
} from "../utils/pestDatabase";
import {
  AIModelStatus,
  PEST_SHORT_LABELS,
  PestClassId,
} from "../types/pestDetection";
import {
  detectPestsFromSource,
  loadImageFromDataUrl,
  loadPestModel,
  renderAnnotatedSnapshot,
  subscribePestModelStatus,
} from "../services/pestInferenceService";
import { pushGeneralNotification } from "../services/localNotificationService";
import { hapticWarning, hapticError } from "../services/hapticsService";

interface FieldCameraCardProps {
  sensorData: NPKSensorData;
}

interface CapturedPhoto {
  id: string;
  dataUrl: string;
  timestamp: string;
  moisture: number;
  ph: number;
  diagnosis?: PestDetectionResult;
}

export function FieldCameraCard({ sensorData }: FieldCameraCardProps) {
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [activeDiagnosis, setActiveDiagnosis] = useState<PestDetectionResult | null>(null);
  const [noDetectionMessage, setNoDetectionMessage] = useState<string | null>(null);
  const [aiModelStatus, setAiModelStatus] = useState<AIModelStatus>("idle");
  const [aiModelError, setAiModelError] = useState<string | null>(null);
  const [targetPreset, setTargetPreset] = useState<string>("auto");
  const [expandPrevention, setExpandPrevention] = useState<boolean>(true);

  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>(() => {
    const saved = localStorage.getItem("iot_captured_photos");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
  const [previewPhoto, setPreviewPhoto] = useState<CapturedPhoto | null>(null);
  const [flashEffect, setFlashEffect] = useState<boolean>(false);

  // Camera source selection: device (phone/laptop webcam) or esp32 (IoT MQTT+WS relay)
  const [cameraSource, setCameraSource] = useState<"device" | "esp32">(() => {
    return (localStorage.getItem("iot_camera_source") as "device" | "esp32") || "device";
  });
  const [espRelayHost, setEspRelayHost] = useState<string>(() => {
    const saved = localStorage.getItem("iot_esp_relay_host");
    if (saved) return saved;
    if (typeof window !== "undefined" && window.location.hostname) {
      return `${window.location.hostname}:5000`;
    }
    return "localhost:5000";
  });
  const [showRelaySettings, setShowRelaySettings] = useState<boolean>(false);
  const [customHostInput, setCustomHostInput] = useState<string>(espRelayHost);
  const [espStatus, setEspStatus] = useState<{
    espOnline: boolean;
    isStreaming: boolean;
    activeViewers: number;
  } | null>(null);
  const [espFps, setEspFps] = useState<number>(0);

  // Mode streaming ESP32: "direct" (Direct Local MJPEG ~20 FPS Mulus) vs "relay" (WebSocket Relay)
  const [espStreamMode, setEspStreamMode] = useState<"direct" | "relay">(() => {
    return (localStorage.getItem("iot_esp_stream_mode") as "direct" | "relay") || "direct";
  });

  // State Perekaman Video Demo In-App (15 Detik)
  const [isRecordingVideo, setIsRecordingVideo] = useState<boolean>(false);
  const [recordingSecondsLeft, setRecordingSecondsLeft] = useState<number>(15);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);
  const [showRecordModal, setShowRecordModal] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const isRecordingRef = useRef<boolean>(false);

  // Supabase / Local Timelapse Gallery state
  const [timelapsePhotos, setTimelapsePhotos] = useState<
    Array<{
      filename: string;
      url: string;
      sizeBytes?: number;
      timestamp?: string;
      formattedTime?: string;
      date?: string;
      time?: string;
      hour?: number;
    }>
  >([]);
  const [timelapseSource, setTimelapseSource] = useState<string>("local");
  const [isCapturingManual, setIsCapturingManual] = useState<boolean>(false);
  const [previewTimelapse, setPreviewTimelapse] = useState<{
    url: string;
    title: string;
    timestamp?: string;
    size?: string;
  } | null>(null);
  const [hasReceivedFrame, setHasReceivedFrame] = useState<boolean>(false);

  interface CameraDisconnectAlert {
    type: "warning" | "error";
    title: string;
    message: string;
    timestamp: string;
  }
  const [disconnectAlert, setDisconnectAlert] = useState<CameraDisconnectAlert | null>(null);

  const intentionalStopRef = useRef<boolean>(false);
  const prevEspOnlineRef = useRef<boolean | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const startStreamTimeRef = useRef<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const espImgRef = useRef<HTMLImageElement | null>(null);
  const espWsRef = useRef<WebSocket | null>(null);
  const espBlobUrlRef = useRef<string | null>(null);
  const fpsCountRef = useRef<number>(0);
  const fpsTimerRef = useRef<number>(Date.now());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerDisconnectAlert = (params: {
    title: string;
    message: string;
    type?: "warning" | "error";
    cooldownKey: string;
  }) => {
    const timeStr = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    setDisconnectAlert({
      type: params.type || "warning",
      title: params.title,
      message: params.message,
      timestamp: timeStr,
    });

    if (params.type === "error") {
      hapticError();
    } else {
      hapticWarning();
    }

    pushGeneralNotification({
      title: params.title,
      message: params.message,
      type: params.type || "warning",
      iconName: "AlertTriangle",
      cooldownKey: params.cooldownKey,
      cooldownMs: 12000,
    });
  };

  // Poll ESP32 relay status when in esp32 mode
  useEffect(() => {
    if (cameraSource !== "esp32") return;

    let isMounted = true;
    const fetchStatus = async () => {
      try {
        const protocol = window.location.protocol === "https:" ? "https:" : "http:";
        const res = await fetch(`${protocol}//${espRelayHost}/api/status`, {
          cache: "no-store",
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setEspStatus(data);
            // Deteksi jika ESP32 baru saja terputus / offline dari MQTT
            if (prevEspOnlineRef.current === true && data.espOnline === false) {
              triggerDisconnectAlert({
                title: "ESP32-CAM Terputus (Offline)",
                message: "Modul ESP32-CAM terputus dari jaringan Wi-Fi atau catu daya mati. Kamera tidak siap streaming.",
                type: "error",
                cooldownKey: "esp_cam_status_offline",
              });
              if (isCameraActive) {
                stopEspCamera();
              }
            }
            prevEspOnlineRef.current = data.espOnline;
          }
        } else {
          if (isMounted) {
            setEspStatus(null);
            if (prevEspOnlineRef.current === true) {
              triggerDisconnectAlert({
                title: "Server Relay Tidak Merespons",
                message: "Server relay backend kamera di port 5000 tidak dapat dihubungi.",
                type: "warning",
                cooldownKey: "esp_relay_not_ok",
              });
            }
            prevEspOnlineRef.current = false;
          }
        }
      } catch {
        if (isMounted) {
          setEspStatus(null);
          if (prevEspOnlineRef.current === true) {
            triggerDisconnectAlert({
              title: "Server Relay Offline",
              message: "Tidak dapat terhubung ke server backend lokal (port 5000).",
              type: "warning",
              cooldownKey: "esp_relay_fetch_error",
            });
          }
          prevEspOnlineRef.current = false;
        }
      }
    };

    fetchStatus();
    fetchTimelapsePhotos();
    const interval = setInterval(() => {
      fetchStatus();
    }, 3500);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [cameraSource, espRelayHost, isCameraActive]);

  // Watchdog untuk memantau apakah aliran frame ESP32 terhenti / membeku
  useEffect(() => {
    if (!isCameraActive || cameraSource !== "esp32") return;

    const interval = setInterval(() => {
      const now = Date.now();
      // Jika kamera aktif tetapi belum menerima frame sama sekali setelah 9 detik
      if (!hasReceivedFrame && startStreamTimeRef.current > 0 && now - startStreamTimeRef.current > 9000) {
        triggerDisconnectAlert({
          title: "Kamera Belum Mengirim Video",
          message: "Relay terhubung, namun ESP32-CAM belum mengirim aliran gambar VGA. Periksa catu daya 5V dan kestabilan Wi-Fi modul kamera.",
          type: "warning",
          cooldownKey: "esp_cam_no_frame_received",
        });
      }
      // Jika sudah pernah menerima frame, tetapi terhenti > 6 detik
      if (hasReceivedFrame && lastFrameTimeRef.current > 0 && now - lastFrameTimeRef.current > 6000) {
        triggerDisconnectAlert({
          title: "Aliran Video ESP32 Terhenti",
          message: "Tidak menerima frame video baru dari kamera selama lebih dari 6 detik. Sambungan video mungkin terputus.",
          type: "warning",
          cooldownKey: "esp_cam_stalled",
        });
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [isCameraActive, cameraSource, hasReceivedFrame]);

  // Fetch riwayat foto timelapse dari server / Supabase
  const fetchTimelapsePhotos = async () => {
    try {
      const protocol = window.location.protocol === "https:" ? "https:" : "http:";
      const res = await fetch(`${protocol}//${espRelayHost}/api/camera/timelapse`, {
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = await res.json();
        setTimelapsePhotos(data.photos || []);
        setTimelapseSource(data.source || "local");
      }
    } catch {
      // ignore
    }
  };

  // Memicu ESP32-CAM memotret manual lewat perintah MQTT
  const handleTriggerManualCapture = async () => {
    setIsCapturingManual(true);
    try {
      const protocol = window.location.protocol === "https:" ? "https:" : "http:";
      const res = await fetch(`${protocol}//${espRelayHost}/api/cmd`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CAPTURE" }),
      });
      if (res.ok) {
        setTimeout(fetchTimelapsePhotos, 3500);
      }
    } catch (err) {
      console.warn("Gagal trigger manual capture:", err);
    } finally {
      setTimeout(() => setIsCapturingManual(false), 2000);
    }
  };

  // Sinkronkan status loading model ONNX YOLOv11s
  useEffect(() => {
    return subscribePestModelStatus((status, err) => {
      setAiModelStatus(status);
      setAiModelError(err ?? null);
    });
  }, []);

  // Save captured photos to localStorage (aman terhadap QuotaExceededError)
  useEffect(() => {
    try {
      localStorage.setItem("iot_captured_photos", JSON.stringify(capturedPhotos));
    } catch {
      try {
        localStorage.setItem(
          "iot_captured_photos",
          JSON.stringify(capturedPhotos.slice(0, 5))
        );
      } catch {
        // Abaikan jika kuota localStorage tetap penuh
      }
    }
  }, [capturedPhotos]);

  // Handle starting device webcam/phone camera
  const startCamera = async (mode: "environment" | "user" = facingMode) => {
    intentionalStopRef.current = false;
    setErrorMsg(null);
    setDisconnectAlert(null);
    stopCamera();
    void loadPestModel().catch(() => {});

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Perangkat atau browser ini tidak mendukung akses kamera langsung.");
      }

      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (!intentionalStopRef.current) {
            triggerDisconnectAlert({
              title: "Kamera Perangkat Terputus",
              message: "Akses perangkat webcam atau kamera smartphone terputus.",
              type: "warning",
              cooldownKey: "device_camera_disconnected",
            });
            stopCamera();
          }
        };
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      setIsCameraActive(true);
    } catch (err: any) {
      console.warn("Gagal mengakses kamera:", err);
      let msg = err.message || "Gagal menghubungkan ke kamera lapangan.";
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        msg = "Izin kamera ditolak. Berikan izin kamera di browser untuk memantau tanaman langsung.";
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        msg = "Tidak ada perangkat kamera yang terdeteksi di perangkat ini.";
      }
      setErrorMsg(msg);
      triggerDisconnectAlert({
        title: "Gagal Mengakses Kamera",
        message: msg,
        type: "error",
        cooldownKey: "device_camera_error",
      });
      setIsCameraActive(false);
    }
  };

  // Stop device webcam stream
  const stopCamera = () => {
    intentionalStopRef.current = true;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  };

  // 1. Start ESP32-CAM via Direct Local MJPEG (Rekomendasi Utama: ~18-20 FPS Lancar & Anti Putus)
  const startEspDirectStream = () => {
    intentionalStopRef.current = false;
    setErrorMsg(null);
    setDisconnectAlert(null);
    setHasReceivedFrame(false);
    startStreamTimeRef.current = Date.now();
    lastFrameTimeRef.current = Date.now();
    stopEspCamera();

    const protocol = window.location.protocol === "https:" ? "https:" : "http:";
    const streamUrl = `${protocol}//${espRelayHost}/api/camera/stream?t=${Date.now()}`;

    setIsCameraActive(true);
    setEspFps(18);

    if (espImgRef.current) {
      espImgRef.current.src = streamUrl;
      espImgRef.current.onload = () => {
        setHasReceivedFrame(true);
        lastFrameTimeRef.current = Date.now();
        if (disconnectAlert) setDisconnectAlert(null);
      };
      espImgRef.current.onerror = () => {
        console.warn("Direct stream error, cek apakah ESP32 online di IP 192.168.1.6");
      };
    }
    setTimeout(() => {
      setHasReceivedFrame(true);
      lastFrameTimeRef.current = Date.now();
    }, 500);
  };

  // 2. Start ESP32-CAM via WebSocket relay (Mode Alternatif)
  const startEspWsStream = () => {
    intentionalStopRef.current = false;
    setErrorMsg(null);
    setDisconnectAlert(null);
    setHasReceivedFrame(false);
    startStreamTimeRef.current = Date.now();
    lastFrameTimeRef.current = Date.now();
    stopEspCamera();

    try {
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${espRelayHost}/ws/client`;
      const ws = new WebSocket(wsUrl);
      espWsRef.current = ws;
      ws.binaryType = "blob";

      ws.onopen = () => {
        console.log("WebSocket client terhubung ke relay:", wsUrl);
        ws.send(JSON.stringify({ action: "START" }));
        setIsCameraActive(true);
        startStreamTimeRef.current = Date.now();
        lastFrameTimeRef.current = Date.now();
      };

      ws.onmessage = (event) => {
        if (event.data instanceof Blob) {
          setHasReceivedFrame(true);
          lastFrameTimeRef.current = Date.now();
          if (disconnectAlert) setDisconnectAlert(null);

          if (espBlobUrlRef.current) {
            URL.revokeObjectURL(espBlobUrlRef.current);
          }
          const blobUrl = URL.createObjectURL(event.data);
          espBlobUrlRef.current = blobUrl;
          if (espImgRef.current) {
            espImgRef.current.src = blobUrl;
          }

          fpsCountRef.current++;
          const now = Date.now();
          if (now - fpsTimerRef.current >= 1000) {
            setEspFps(fpsCountRef.current);
            fpsCountRef.current = 0;
            fpsTimerRef.current = now;
          }
        }
      };

      ws.onerror = (err) => {
        console.warn("WebSocket Relay Error:", err);
        const errMsg = `Gagal terhubung ke Relay WebSocket (${espRelayHost}). Pastikan backend Node.js berjalan di port 5000.`;
        setErrorMsg(errMsg);
        setIsCameraActive(false);
        setHasReceivedFrame(false);
        if (!intentionalStopRef.current) {
          triggerDisconnectAlert({
            title: "Relay Kamera Terputus",
            message: errMsg,
            type: "error",
            cooldownKey: "esp_ws_error",
          });
        }
      };

      ws.onclose = () => {
        setIsCameraActive(false);
        setHasReceivedFrame(false);
        setEspFps(0);
        if (!intentionalStopRef.current) {
          triggerDisconnectAlert({
            title: "Koneksi Kamera ESP32 Terputus",
            message: "Koneksi streaming video ke ESP32 terputus. Kamera beralih ke mode siaga hemat daya.",
            type: "warning",
            cooldownKey: "esp_ws_closed_unexpected",
          });
        }
      };
    } catch (err: any) {
      const errMsg = err.message || "Gagal menghubungkan ke ESP32 Relay";
      setErrorMsg(errMsg);
      setIsCameraActive(false);
      setHasReceivedFrame(false);
      triggerDisconnectAlert({
        title: "Gagal Menghubungkan Kamera",
        message: errMsg,
        type: "error",
        cooldownKey: "esp_ws_catch_error",
      });
    }
  };

  const startEspCamera = () => {
    void loadPestModel().catch(() => {});
    if (espStreamMode === "direct") {
      startEspDirectStream();
    } else {
      startEspWsStream();
    }
  };

  // Stop ESP32 Stream (Baik Direct MJPEG maupun WebSocket)
  const stopEspCamera = () => {
    intentionalStopRef.current = true;
    startStreamTimeRef.current = 0;
    lastFrameTimeRef.current = 0;
    setHasReceivedFrame(false);

    if (espImgRef.current) {
      espImgRef.current.src = "";
    }

    if (espWsRef.current) {
      try {
        if (espWsRef.current.readyState === WebSocket.OPEN) {
          espWsRef.current.send(JSON.stringify({ action: "STOP" }));
        }
        espWsRef.current.close();
      } catch (e) {
        console.warn("Error closing espWs:", e);
      }
      espWsRef.current = null;
    }
    if (espBlobUrlRef.current) {
      URL.revokeObjectURL(espBlobUrlRef.current);
      espBlobUrlRef.current = null;
    }
    setEspFps(0);
    setIsCameraActive(false);
  };

  // FUNGSI PEREKAMAN VIDEO DEMO IN-APP (15 DETIK)
  const startVideoRecording = () => {
    if (!isCameraActive) return;
    recordedChunksRef.current = [];
    isRecordingRef.current = true;
    setIsRecordingVideo(true);
    setRecordingSecondsLeft(15);

    try {
      let captureStream: MediaStream | null = null;
      if (cameraSource === "device" && streamRef.current) {
        captureStream = streamRef.current;
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext("2d");

        const renderLoop = () => {
          if (!isRecordingRef.current) return;
          if (ctx && espImgRef.current && (espImgRef.current.complete || espImgRef.current.src)) {
            try {
              ctx.drawImage(espImgRef.current, 0, 0, canvas.width, canvas.height);
              ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
              ctx.fillRect(0, canvas.height - 34, canvas.width, 34);
              ctx.fillStyle = "#10B981";
              ctx.font = "bold 13px sans-serif";
              const nowTime = new Date().toLocaleTimeString("id-ID");
              ctx.fillText(`🌿 SKELIO DEMO VIDEO | ESP32-CAM | ${nowTime} WIB`, 14, canvas.height - 12);
            } catch (err) {}
          }
          animFrameRef.current = requestAnimationFrame(renderLoop);
        };
        animFrameRef.current = requestAnimationFrame(renderLoop);
        captureStream = canvas.captureStream(20);
      }

      if (!captureStream) {
        alert("Aliran video belum siap untuk direkam.");
        isRecordingRef.current = false;
        setIsRecordingVideo(false);
        return;
      }

      let mimeType = "video/webm;codecs=vp8";
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "video/mp4";
      }

      const recorder = new MediaRecorder(captureStream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        isRecordingRef.current = false;
        if (animFrameRef.current) {
          cancelAnimationFrame(animFrameRef.current);
          animFrameRef.current = null;
        }

        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          const videoUrl = URL.createObjectURL(blob);
          setRecordedVideoUrl(videoUrl);
          setShowRecordModal(true);

          const a = document.createElement("a");
          a.href = videoUrl;
          const dateStr = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
          a.download = `video_demo_tanaman_${dateStr}.webm`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);

          pushGeneralNotification({
            title: "Rekaman Video Demo Tersimpan",
            message: `Video demo 15 detik berhasil disimpan ke laptop/HP. Ukuran: ${(blob.size / 1024).toFixed(0)} KB.`,
            type: "success",
          });
        }
      };

      recorder.start(400);

      let count = 15;
      if (recordCountdownRef.current) clearInterval(recordCountdownRef.current);
      recordCountdownRef.current = setInterval(() => {
        count--;
        setRecordingSecondsLeft(count);
        if (count <= 0) {
          stopVideoRecording();
        }
      }, 1000);

    } catch (err: any) {
      console.error("Gagal memulai perekaman:", err);
      isRecordingRef.current = false;
      setIsRecordingVideo(false);
      alert("Browser tidak mendukung perekaman video ini: " + err.message);
    }
  };

  const stopVideoRecording = () => {
    isRecordingRef.current = false;
    if (recordCountdownRef.current) {
      clearInterval(recordCountdownRef.current);
      recordCountdownRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {}
    }
    setIsRecordingVideo(false);
  };

  // Handle switching camera source
  const handleSwitchSource = (source: "device" | "esp32") => {
    if (source === cameraSource) return;
    intentionalStopRef.current = true;
    setErrorMsg(null);
    setDisconnectAlert(null);
    if (isCameraActive) {
      if (cameraSource === "device") stopCamera();
      else stopEspCamera();
    }
    setCameraSource(source);
    localStorage.setItem("iot_camera_source", source);
  };

  const handleStartActiveCamera = () => {
    if (cameraSource === "device") {
      startCamera();
    } else {
      startEspCamera();
    }
  };

  const handleStopActiveCamera = () => {
    intentionalStopRef.current = true;
    setDisconnectAlert(null);
    if (cameraSource === "device") {
      stopCamera();
    } else {
      stopEspCamera();
    }
  };

  // Switch between front & back camera (for device only)
  const toggleFacingMode = () => {
    const nextMode = facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextMode);
    if (isCameraActive && cameraSource === "device") {
      startCamera(nextMode);
    }
  };

  const formatNowTimestamp = () =>
    new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());

  // Mode simulasi preset (hanya dijalankan jika user memilih preset manual di dropdown)
  const runPresetSimulation = (presetKey: string, capturedDataUrl?: string) => {
    setIsScanning(true);
    setActiveDiagnosis(null);
    setNoDetectionMessage(null);
    setErrorMsg(null);

    setTimeout(() => {
      const base = PEST_DATABASE[presetKey] || PEST_DATABASE["ulat_grayak"];
      const diagnosisResult: PestDetectionResult = {
        ...base,
        isRealAI: false,
      };
      setActiveDiagnosis(diagnosisResult);
      setIsScanning(false);

      if (capturedDataUrl) {
        saveCapturedSnapshot(capturedDataUrl, diagnosisResult);
      }
    }, 600);
  };

  // Jalankan inferensi AI YOLOv11s nyata (ONNX Runtime Web on-device)
  const runRealAIVisionScan = async (
    source: HTMLCanvasElement | HTMLImageElement,
    sourceTag: string
  ) => {
    setIsScanning(true);
    setActiveDiagnosis(null);
    setNoDetectionMessage(null);
    setErrorMsg(null);

    try {
      const inference = await detectPestsFromSource(source, {
        confThreshold: 0.35,
        iouThreshold: 0.45,
      });

      const nowStr = formatNowTimestamp();
      const annotatedDataUrl = renderAnnotatedSnapshot(source, inference.detections, {
        maxDimension: 960,
        watermark: {
          moisture: sensorData.moisture,
          ph: sensorData.ph,
          sourceTag,
          timestamp: nowStr,
        },
      });

      const diagnosis = buildDiagnosisFromDetection(inference);
      if (diagnosis) {
        setActiveDiagnosis(diagnosis);
        saveCapturedSnapshot(annotatedDataUrl, diagnosis);
      } else {
        setNoDetectionMessage(
          `Tidak ada hama atau gejala penyakit daun yang terdeteksi jelas (${inference.inferenceTimeMs} ms). Dekatkan kamera ke daun/hama dan pastikan pencahayaan cukup.`
        );
        saveCapturedSnapshot(annotatedDataUrl, undefined);
      }
    } catch (err: any) {
      const rawMsg = err?.message || "Gagal menjalankan inferensi AI YOLOv11s.";
      if (
        rawMsg.toLowerCase().includes("tainted") ||
        rawMsg.toLowerCase().includes("cross-origin")
      ) {
        setErrorMsg(
          "Frame ESP32 Direct diblokir aturan CORS browser untuk analisis AI. Ganti ke mode WebSocket Relay atau gunakan fitur Unggah Foto."
        );
      } else {
        setErrorMsg(`Inferensi AI gagal: ${rawMsg}`);
      }
    } finally {
      setIsScanning(false);
    }
  };

  // Save snapshot to history
  const saveCapturedSnapshot = (dataUrl: string, diagnosis?: PestDetectionResult) => {
    const nowStr = formatNowTimestamp();

    const newPhoto: CapturedPhoto = {
      id: Date.now().toString(),
      dataUrl,
      timestamp: nowStr,
      moisture: sensorData.moisture,
      ph: sensorData.ph,
      diagnosis,
    };

    setCapturedPhotos((prev) => [newPhoto, ...prev.slice(0, 9)]);
  };

  // Capture clean frame from video/image feed (Device or ESP32) lalu pindai AI sebelum watermark
  const takeSnapshotAndScan = async () => {
    if (!isCameraActive || isScanning) return;

    setFlashEffect(true);
    setTimeout(() => setFlashEffect(false), 200);

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (cameraSource === "device") {
      const video = videoRef.current;
      if (!video) return;
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    } else {
      const img = espImgRef.current;
      if (!img || !img.src) return;
      canvas.width = img.naturalWidth || 640;
      canvas.height = img.naturalHeight || 480;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    const srcTag = cameraSource === "esp32" ? "ESP32-CAM" : "Kamera HP";

    if (targetPreset !== "auto") {
      const dataUrl = renderAnnotatedSnapshot(canvas, [], {
        maxDimension: 960,
        watermark: {
          moisture: sensorData.moisture,
          ph: sensorData.ph,
          sourceTag: srcTag,
          timestamp: formatNowTimestamp(),
        },
      });
      runPresetSimulation(targetPreset, dataUrl);
      return;
    }

    await runRealAIVisionScan(canvas, srcTag);
  };

  // Handle upload leaf image from device
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target?.result as string;
      if (!dataUrl) return;

      if (targetPreset !== "auto") {
        runPresetSimulation(targetPreset, dataUrl);
        return;
      }

      try {
        const img = await loadImageFromDataUrl(dataUrl);
        await runRealAIVisionScan(img, "Upload Foto");
      } catch (err: any) {
        setErrorMsg(err?.message || "Gagal membaca file gambar yang diunggah.");
      }
    };
    reader.readAsDataURL(file);
  };

  // Cleanup camera streams on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      stopEspCamera();
    };
  }, []);

  const deletePhoto = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCapturedPhotos((prev) => prev.filter((p) => p.id !== id));
    if (previewPhoto?.id === id) {
      setPreviewPhoto(null);
    }
  };

  return (
    <div
      style={{
        background: "var(--bg-card)",
        borderRadius: "22px",
        padding: "16px",
        boxShadow: "var(--glow-card)",
        border: "1px solid var(--border-card)",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 200px" }}>
          <div
            className="no-invert"
            style={{
              background: isCameraActive ? "rgba(34, 197, 94, 0.15)" : "var(--bg-hover)",
              color: isCameraActive ? "#16A34A" : "var(--text-muted)",
              borderRadius: "14px",
              padding: "10px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Camera size={22} strokeWidth={2.2} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <h3 style={{ fontSize: "clamp(14.5px, 4vw, 16px)", fontWeight: 800, color: "var(--text-primary)", margin: 0 }}>
                Kamera AI Lapangan
              </h3>
              <span
                style={{
                  background: "linear-gradient(135deg, #3B82F6, #8B5CF6)",
                  color: "white",
                  fontSize: "10px",
                  fontWeight: 800,
                  padding: "1px 6px",
                  borderRadius: "6px",
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                }}
              >
                AI VISION
              </span>
            </div>
            <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: "2px 0 0" }}>
              Deteksi otomatis ulat, serangga, & daun layu
            </p>
          </div>
        </div>

        {/* Live Pill */}
        <span
          style={{
            fontSize: "11px",
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: "20px",
            display: "flex",
            alignItems: "center",
            gap: "5px",
            flexShrink: 0,
            whiteSpace: "nowrap",
            background: isCameraActive ? "rgba(34, 197, 94, 0.15)" : "var(--bg-hover)",
            color: isCameraActive ? "#16A34A" : "var(--text-muted)",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: isCameraActive ? "#22C55E" : "var(--text-muted)",
              boxShadow: isCameraActive ? "0 0 8px #22C55E" : "none",
            }}
          />
          {isCameraActive ? "LIVE" : "STANDBY"}
        </span>
      </div>

      {/* Camera Source Selector Tabs */}
      <div
        style={{
          display: "flex",
          background: "var(--bg-app)",
          borderRadius: "14px",
          padding: "4px",
          gap: "6px",
        }}
      >
        <button
          type="button"
          onClick={() => handleSwitchSource("device")}
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "7px",
            padding: "8px 12px",
            borderRadius: "10px",
            border: "none",
            fontSize: "12.5px",
            fontWeight: cameraSource === "device" ? 700 : 500,
            background: cameraSource === "device" ? "var(--bg-card)" : "transparent",
            color: cameraSource === "device" ? "#3B82F6" : "var(--text-muted)",
            boxShadow: cameraSource === "device" ? "0 2px 8px rgba(0,0,0,0.08)" : "none",
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
        >
          <Smartphone size={15} />
          <span>Kamera HP / Webcam</span>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchSource("esp32")}
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "7px",
            padding: "8px 12px",
            borderRadius: "10px",
            border: "none",
            fontSize: "12.5px",
            fontWeight: cameraSource === "esp32" ? 700 : 500,
            background: cameraSource === "esp32" ? "var(--bg-card)" : "transparent",
            color: cameraSource === "esp32" ? "#0EA5E9" : "var(--text-muted)",
            boxShadow: cameraSource === "esp32" ? "0 2px 8px rgba(0,0,0,0.08)" : "none",
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
        >
          <Radio size={15} />
          <span>ESP32-CAM (IoT)</span>
          {espStatus?.espOnline && (
            <span
              style={{
                width: "7px",
                height: "7px",
                borderRadius: "50%",
                background: "#22C55E",
                boxShadow: "0 0 6px #22C55E",
              }}
            />
          )}
        </button>
      </div>

      {/* ESP32 Status & Relay Host Settings Bar */}
      {cameraSource === "esp32" && (
        <div
          style={{
            background: "rgba(14, 165, 233, 0.07)",
            border: "1px solid rgba(14, 165, 233, 0.22)",
            borderRadius: "14px",
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            fontSize: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "3px 8px",
                  borderRadius: "8px",
                  fontSize: "11px",
                  fontWeight: 700,
                  background:
                    espStatus === null
                      ? "rgba(239, 68, 68, 0.15)"
                      : espStatus.espOnline
                      ? "rgba(34, 197, 94, 0.15)"
                      : "rgba(234, 179, 8, 0.15)",
                  color:
                    espStatus === null
                      ? "#EF4444"
                      : espStatus.espOnline
                      ? "#16A34A"
                      : "#CA8A04",
                }}
              >
                {espStatus === null ? (
                  <>
                    <WifiOff size={12} /> Relay Offline
                  </>
                ) : espStatus.espOnline ? (
                  <>
                    <Wifi size={12} /> ESP32 Online
                  </>
                ) : (
                  <>
                    <Radio size={12} /> ESP32 Siaga
                  </>
                )}
              </span>

              <span style={{ color: "var(--text-muted)", fontSize: "11px" }}>
                {isCameraActive
                  ? `${espFps} FPS • ${espStatus?.activeViewers ?? 1} viewer`
                  : `Host: ${espRelayHost}`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowRelaySettings(!showRelaySettings)}
              title="Atur Host Relay Backend"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                padding: "4px",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11px",
              }}
            >
              <Settings size={13} />
              <span>Host</span>
            </button>
          </div>

          {/* Config Input collapsible */}
          {showRelaySettings && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                paddingTop: "6px",
                borderTop: "1px dashed rgba(14, 165, 233, 0.2)",
              }}
            >
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="text"
                  value={customHostInput}
                  onChange={(e) => setCustomHostInput(e.target.value)}
                  placeholder="Host Relay (misal: localhost:5000)"
                  style={{
                    flex: 1,
                    background: "var(--bg-card)",
                    color: "var(--text-primary)",
                    border: "1px solid var(--border-card)",
                    borderRadius: "8px",
                    padding: "5px 8px",
                    fontSize: "11px",
                    outline: "none",
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = customHostInput.trim() || "localhost:5000";
                    setEspRelayHost(cleaned);
                    localStorage.setItem("iot_esp_relay_host", cleaned);
                    setShowRelaySettings(false);
                  }}
                  style={{
                    background: "#0EA5E9",
                    color: "white",
                    border: "none",
                    borderRadius: "8px",
                    padding: "5px 10px",
                    fontSize: "11px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Simpan
                </button>
              </div>

              {/* Direct Offline IP Quick Link */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: "var(--bg-card)",
                  border: "1px solid var(--border-card)",
                  borderRadius: "8px",
                  padding: "6px 8px",
                  fontSize: "11px",
                }}
              >
                <span style={{ color: "var(--text-muted)" }}>
                  🌐 Portal Web Diagnostik Offline:
                </span>
                <a
                  href="http://192.168.1.6/"
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    color: "#0EA5E9",
                    fontWeight: 700,
                    textDecoration: "underline",
                  }}
                >
                  Buka http://192.168.1.6/ ↗
                </a>
              </div>
            </div>
          )}

          {/* Selector Mode Streaming (Direct MJPEG vs WebSocket Relay) */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              paddingTop: "6px",
              borderTop: "1px dashed rgba(14, 165, 233, 0.2)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
              <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)" }}>
                Mode Streaming:
              </span>
              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    setEspStreamMode("direct");
                    localStorage.setItem("iot_esp_stream_mode", "direct");
                    if (isCameraActive) {
                      stopEspCamera();
                      setTimeout(startEspDirectStream, 300);
                    }
                  }}
                  style={{
                    padding: "3px 8px",
                    borderRadius: "6px",
                    border: "none",
                    fontSize: "10px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: espStreamMode === "direct" ? "#0EA5E9" : "var(--bg-card)",
                    color: espStreamMode === "direct" ? "white" : "var(--text-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  ⚡ Direct MJPEG (~20 FPS)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEspStreamMode("relay");
                    localStorage.setItem("iot_esp_stream_mode", "relay");
                    if (isCameraActive) {
                      stopEspCamera();
                      setTimeout(startEspWsStream, 300);
                    }
                  }}
                  style={{
                    padding: "3px 8px",
                    borderRadius: "6px",
                    border: "none",
                    fontSize: "10px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: espStreamMode === "relay" ? "#0EA5E9" : "var(--bg-card)",
                    color: espStreamMode === "relay" ? "white" : "var(--text-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  🌐 WS Relay
                </button>
              </div>
            </div>

            {/* Banner Jadwal Timelapse NTP Clock-Aligned */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "10.5px",
                color: "#10B981",
                background: "rgba(16, 185, 129, 0.08)",
                padding: "5px 8px",
                borderRadius: "6px",
                lineHeight: "1.3",
              }}
            >
              <Clock size={12} style={{ flexShrink: 0 }} />
              <span>
                <strong>NTP Sync:</strong> Foto berkala otomatis setiap jam (00:00, 01:00, 02:00, ... WIB) ke Supabase Cloud
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Mode Deteksi AI YOLOv11s & Status Model */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          background: "var(--bg-app)",
          borderRadius: "12px",
          padding: "8px 12px",
          fontSize: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <span style={{ color: "var(--text-muted)", fontWeight: 600, display: "flex", alignItems: "center", gap: "4px" }}>
            <Scan size={14} color="#3B82F6" />
            Mode Deteksi:
          </span>
          <select
            value={targetPreset}
            onChange={(e) => {
              const nextVal = e.target.value;
              setTargetPreset(nextVal);
              if (nextVal !== "auto") {
                runPresetSimulation(nextVal);
              } else {
                setActiveDiagnosis(null);
                setNoDetectionMessage(null);
              }
            }}
            style={{
              background: "var(--bg-card)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-card)",
              borderRadius: "8px",
              padding: "4px 8px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              outline: "none",
            }}
          >
            <option value="auto">⚡ AI YOLOv11s (Deteksi Nyata 6 Kelas)</option>
            <option value="ulat_grayak">🧪 Simulasi: Ulat Grayak</option>
            <option value="kutu_kebul">🧪 Simulasi: Kutu Kebul</option>
            <option value="ulat_penggulung">🧪 Simulasi: Ulat Penggulung Daun</option>
            <option value="kutu_daun_aphids">🧪 Simulasi: Kutu Daun (Aphids)</option>
            <option value="daun_layu_fusarium">🧪 Simulasi: Daun Layu (Fusarium)</option>
            <option value="tanaman_sehat">🧪 Simulasi: Tanaman Sehat</option>
          </select>
        </div>

        {targetPreset === "auto" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11px" }}>
            <span style={{ color: "var(--text-muted)" }}>
              Engine On-Device: <strong>YOLOv11s ONNX</strong> (Offline Ready)
            </span>
            <span
              style={{
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: "999px",
                background:
                  aiModelStatus === "ready"
                    ? "rgba(34, 197, 94, 0.14)"
                    : aiModelStatus === "loading"
                    ? "rgba(59, 130, 246, 0.14)"
                    : aiModelStatus === "error"
                    ? "rgba(239, 68, 68, 0.14)"
                    : "rgba(148, 163, 184, 0.16)",
                color:
                  aiModelStatus === "ready"
                    ? "#16A34A"
                    : aiModelStatus === "loading"
                    ? "#2563EB"
                    : aiModelStatus === "error"
                    ? "#DC2626"
                    : "var(--text-muted)",
              }}
            >
              {aiModelStatus === "ready"
                ? "Model Siap"
                : aiModelStatus === "loading"
                ? "Memuat Model..."
                : aiModelStatus === "error"
                ? "Model Error"
                : "Siaga"}
            </span>
          </div>
        )}
        {aiModelStatus === "error" && aiModelError && (
          <span style={{ fontSize: "11px", color: "#DC2626" }}>{aiModelError}</span>
        )}
      </div>

      {/* Camera Viewport / Stream Container */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: isCameraActive ? "260px" : "160px",
          background: "#0B1120",
          borderRadius: "18px",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          transition: "height 0.3s ease",
          boxShadow: "inset 0 2px 12px rgba(0,0,0,0.6)",
        }}
      >
        {/* Flash Effect on Capture */}
        {flashEffect && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "white",
              zIndex: 35,
              opacity: 0.9,
            }}
          />
        )}

        {/* Video Stream for Device/Webcam */}
        {cameraSource === "device" && (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: isCameraActive ? "block" : "none",
            }}
          />
        )}

        {/* Image Stream for ESP32-CAM (Binary JPEG over WebSocket) */}
        {cameraSource === "esp32" && (
          <>
            <img
              ref={espImgRef}
              alt="ESP32-CAM Live Feed"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: isCameraActive && hasReceivedFrame ? "block" : "none",
              }}
            />
            {isCameraActive && !hasReceivedFrame && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "10px",
                  color: "#94A3B8",
                  padding: "20px",
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "50%",
                    border: "3px solid rgba(14, 165, 233, 0.2)",
                    borderTopColor: "#0EA5E9",
                    animation: "spin 1s linear infinite",
                  }}
                />
                <span style={{ fontSize: "12px", fontWeight: 600, color: "#E2E8F0" }}>
                  Menerima stream dari ESP32-CAM...
                </span>
                <span style={{ fontSize: "11px", color: "#64748B" }}>
                  ESP32 sedang mengirim frame video real-time (QVGA Smooth 18 FPS)
                </span>
              </div>
            )}
          </>
        )}

        {/* Real-Time AI Scanner Crosshair & Bounding Box */}
        {isCameraActive && (
          <div
            style={{
              position: "absolute",
              inset: "20px",
              border: `2px dashed ${isScanning ? "#22C55E" : "rgba(96, 165, 250, 0.6)"}`,
              borderRadius: "14px",
              pointerEvents: "none",
              zIndex: 15,
              transition: "border-color 0.3s",
            }}
          >
            {/* Corner brackets */}
            <div style={{ position: "absolute", top: "-2px", left: "-2px", width: "16px", height: "16px", borderTop: "3px solid #3B82F6", borderLeft: "3px solid #3B82F6" }} />
            <div style={{ position: "absolute", top: "-2px", right: "-2px", width: "16px", height: "16px", borderTop: "3px solid #3B82F6", borderRight: "3px solid #3B82F6" }} />
            <div style={{ position: "absolute", bottom: "-2px", left: "-2px", width: "16px", height: "16px", borderBottom: "3px solid #3B82F6", borderLeft: "3px solid #3B82F6" }} />
            <div style={{ position: "absolute", bottom: "-2px", right: "-2px", width: "16px", height: "16px", borderBottom: "3px solid #3B82F6", borderRight: "3px solid #3B82F6" }} />

            {/* Target Label */}
            <div
              style={{
                position: "absolute",
                bottom: "8px",
                left: "50%",
                transform: "translateX(-50%)",
                background: "rgba(15, 23, 42, 0.75)",
                padding: "3px 10px",
                borderRadius: "10px",
                fontSize: "10.5px",
                fontWeight: 700,
                color: "#60A5FA",
                whiteSpace: "nowrap",
                backdropFilter: "blur(4px)",
              }}
            >
              {isScanning ? "🔎 Memindai Tekstur Daun & Hama..." : "🎯 Arahkan ke Daun / Ulat / Serangga"}
            </div>
          </div>
        )}

        {/* Laser Scan Animation Line */}
        {isScanning && (
          <motion.div
            initial={{ top: "5%" }}
            animate={{ top: ["5%", "90%", "5%"] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
            style={{
              position: "absolute",
              left: "10%",
              right: "10%",
              height: "3px",
              background: "linear-gradient(90deg, transparent, #22C55E, #4ADE80, transparent)",
              boxShadow: "0 0 14px #22C55E, 0 0 24px #4ADE80",
              zIndex: 25,
            }}
          />
        )}

        {/* Real-time Parameter Overlay during active camera */}
        {isCameraActive && (
          <div
            style={{
              position: "absolute",
              top: "12px",
              left: "12px",
              background: "rgba(15, 23, 42, 0.78)",
              backdropFilter: "blur(6px)",
              padding: "5px 12px",
              borderRadius: "12px",
              display: "flex",
              alignItems: "center",
              gap: "10px",
              zIndex: 20,
              border: "1px solid rgba(255,255,255,0.1)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <Droplets size={13} color="#60A5FA" />
              <span style={{ fontSize: "11.5px", fontWeight: 700, color: "white" }}>
                {sensorData.moisture.toFixed(1)}%
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <Activity size={13} color="#34D399" />
              <span style={{ fontSize: "11.5px", fontWeight: 700, color: "white" }}>
                pH {sensorData.ph.toFixed(1)}
              </span>
            </div>
          </div>
        )}

        {/* Top-Right Control: Front/Back camera toggle for Device, or Live FPS pill for ESP32 */}
        {isCameraActive && cameraSource === "device" && (
          <button
            type="button"
            onClick={toggleFacingMode}
            title="Ganti Kamera Depan/Belakang"
            style={{
              position: "absolute",
              top: "12px",
              right: "12px",
              background: "rgba(15, 23, 42, 0.78)",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: "10px",
              width: "34px",
              height: "34px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
              cursor: "pointer",
              zIndex: 20,
            }}
          >
            <RefreshCw size={15} />
          </button>
        )}

        {isCameraActive && cameraSource === "esp32" && (
          <div
            style={{
              position: "absolute",
              top: "12px",
              right: "12px",
              background: "rgba(15, 23, 42, 0.8)",
              border: "1px solid rgba(14, 165, 233, 0.3)",
              backdropFilter: "blur(6px)",
              borderRadius: "10px",
              padding: "4px 9px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              zIndex: 20,
            }}
          >
            <span
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                background: "#0EA5E9",
                boxShadow: "0 0 6px #0EA5E9",
              }}
            />
            <span style={{ fontSize: "11px", fontWeight: 700, color: "white" }}>
              ESP32 • {espFps} FPS
            </span>
          </div>
        )}

        {/* Inactive State / Placeholder */}
        {!isCameraActive && (
          <div style={{ textAlign: "center", padding: "16px", color: "#94A3B8" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                background: disconnectAlert ? "rgba(239, 68, 68, 0.18)" : "rgba(255,255,255,0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 8px",
              }}
            >
              {disconnectAlert ? (
                <WifiOff size={24} color="#EF4444" strokeWidth={1.8} />
              ) : cameraSource === "esp32" ? (
                <Radio size={24} color="#38BDF8" strokeWidth={1.8} />
              ) : (
                <Camera size={24} color="#CBD5E1" strokeWidth={1.8} />
              )}
            </div>
            <p
              style={{
                fontSize: "13px",
                fontWeight: 700,
                color: disconnectAlert ? "#FCA5A5" : "#E2E8F0",
                margin: "0 0 3px",
              }}
            >
              {disconnectAlert
                ? "Koneksi Kamera Terputus"
                : cameraSource === "esp32"
                ? "Kamera ESP32-CAM Siaga"
                : "Kamera Lapangan Siaga"}
            </p>
            <p
              style={{
                fontSize: "11.5px",
                color: disconnectAlert ? "#F87171" : "#94A3B8",
                margin: 0,
              }}
            >
              {disconnectAlert
                ? "Koneksi stream kamera terputus. Klik 'Hubungkan Ulang' untuk mencoba lagi."
                : cameraSource === "esp32"
                ? "Klik 'Hubungkan ESP32-CAM' untuk memicu kamera via MQTT & streaming on-demand"
                : "Aktifkan kamera untuk deteksi hama langsung atau unggah foto sampel"}
            </p>
          </div>
        )}
      </div>

      {/* Real-time Camera Disconnect Notification Banner */}
      <AnimatePresence>
        {disconnectAlert && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            style={{
              padding: "12px 14px",
              borderRadius: "14px",
              background:
                disconnectAlert.type === "error"
                  ? "linear-gradient(135deg, rgba(239, 68, 68, 0.12), rgba(185, 28, 28, 0.05))"
                  : "linear-gradient(135deg, rgba(245, 158, 11, 0.12), rgba(217, 119, 6, 0.05))",
              border: `1px solid ${
                disconnectAlert.type === "error"
                  ? "rgba(239, 68, 68, 0.35)"
                  : "rgba(245, 158, 11, 0.35)"
              }`,
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              boxShadow: "0 4px 14px rgba(0,0,0,0.05)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div
                  style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "8px",
                    background:
                      disconnectAlert.type === "error"
                        ? "rgba(239, 68, 68, 0.18)"
                        : "rgba(245, 158, 11, 0.18)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: disconnectAlert.type === "error" ? "#EF4444" : "#F59E0B",
                    flexShrink: 0,
                  }}
                >
                  {disconnectAlert.type === "error" ? (
                    <AlertCircle size={16} />
                  ) : (
                    <AlertTriangle size={16} />
                  )}
                </div>
                <div>
                  <div
                    style={{
                      fontSize: "13px",
                      fontWeight: 700,
                      color: disconnectAlert.type === "error" ? "#EF4444" : "#D97706",
                    }}
                  >
                    {disconnectAlert.title}
                  </div>
                  <div
                    style={{
                      fontSize: "10.5px",
                      color: "var(--text-secondary)",
                      marginTop: "1px",
                    }}
                  >
                    {disconnectAlert.timestamp}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDisconnectAlert(null)}
                title="Tutup Notifikasi"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  padding: "4px",
                  borderRadius: "6px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={16} />
              </button>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: "12px",
                lineHeight: 1.45,
                color: "var(--text-primary)",
              }}
            >
              {disconnectAlert.message}
            </p>

            {cameraSource === "esp32" && (
              <div style={{ display: "flex", gap: "8px", marginTop: "2px" }}>
                <button
                  type="button"
                  onClick={() => {
                    setDisconnectAlert(null);
                    startEspCamera();
                  }}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "8px",
                    background: "#0EA5E9",
                    color: "#FFFFFF",
                    border: "none",
                    fontSize: "11.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    boxShadow: "0 2px 6px rgba(14, 165, 233, 0.3)",
                  }}
                >
                  <RefreshCw size={13} />
                  Hubungkan Ulang
                </button>
                <button
                  type="button"
                  onClick={() => setDisconnectAlert(null)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "8px",
                    background: "var(--bg-hover)",
                    color: "var(--text-secondary)",
                    border: "1px solid var(--border-card)",
                    fontSize: "11.5px",
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  Abaikan
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Error message fallback if no disconnect alert */}
      {errorMsg && !disconnectAlert && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: "12px",
            background: "rgba(239, 68, 68, 0.1)",
            border: "1px solid rgba(239, 68, 68, 0.25)",
            display: "flex",
            alignItems: "flex-start",
            gap: "8px",
            fontSize: "12px",
            color: "#EF4444",
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Primary Action Buttons */}
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        {!isCameraActive ? (
          <>
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={handleStartActiveCamera}
              style={{
                flex: "1.5 1 150px",
                minWidth: 0,
                background: cameraSource === "esp32" ? "#0EA5E9" : "#3B82F6",
                color: "white",
                border: "none",
                borderRadius: "14px",
                padding: "12px 16px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                boxShadow:
                  cameraSource === "esp32"
                    ? "0 4px 14px rgba(14, 165, 233, 0.35)"
                    : "var(--glow-primary)",
              }}
            >
              {cameraSource === "esp32" ? (
                <>
                  <Radio size={18} strokeWidth={2.2} />
                  Hubungkan ESP32-CAM
                </>
              ) : (
                <>
                  <Camera size={18} strokeWidth={2.2} />
                  Buka Kamera Lapangan
                </>
              )}
            </motion.button>

            {cameraSource === "esp32" ? (
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={handleTriggerManualCapture}
                disabled={isCapturingManual}
                title="Perintahkan ESP32 untuk memotret sekarang dan simpan ke Cloud Supabase"
                style={{
                  flex: "1 1 130px",
                  minWidth: 0,
                  background: isCapturingManual ? "#059669" : "#10B981",
                  color: "white",
                  border: "none",
                  borderRadius: "14px",
                  padding: "12px 14px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: isCapturingManual ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  boxShadow: "0 4px 12px rgba(16, 185, 129, 0.25)",
                }}
              >
                <Cloud size={16} />
                {isCapturingManual ? "Memotret..." : "Potret Cloud (ESP32)"}
              </motion.button>
            ) : (
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  flex: "1 1 120px",
                  minWidth: 0,
                  background: "var(--bg-hover)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-card)",
                  borderRadius: "14px",
                  padding: "12px 14px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                }}
              >
                <Upload size={16} />
                Unggah Foto
              </motion.button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={handleImageUpload}
            />
          </>
        ) : (
          <>
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={takeSnapshotAndScan}
              disabled={isScanning}
              style={{
                flex: "1.8 1 170px",
                minWidth: 0,
                background: isScanning ? "#16A34A" : "#22C55E",
                color: "white",
                border: "none",
                borderRadius: "14px",
                padding: "12px 14px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                boxShadow: "var(--glow-success)",
                opacity: isScanning ? 0.75 : 1,
              }}
            >
              <Scan size={17} strokeWidth={2.2} />
              {isScanning ? "Menganalisis..." : "Pindai Hama AI & Ambil Foto"}
            </motion.button>

            {/* Tombol Rekam Video Demo (15 Detik Langsung) */}
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={isRecordingVideo ? stopVideoRecording : startVideoRecording}
              style={{
                flex: "1.2 1 130px",
                minWidth: 0,
                background: isRecordingVideo
                  ? "#EF4444"
                  : "linear-gradient(135deg, #0EA5E9, #2563EB)",
                color: "white",
                border: "none",
                borderRadius: "14px",
                padding: "12px 10px",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                boxShadow: isRecordingVideo
                  ? "0 0 12px rgba(239, 68, 68, 0.6)"
                  : "0 0 10px rgba(14, 165, 233, 0.35)",
              }}
            >
              {isRecordingVideo ? (
                <>
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      background: "white",
                      display: "inline-block",
                    }}
                  />
                  <span>Stop ({recordingSecondsLeft}s)</span>
                </>
              ) : (
                <>
                  <Video size={16} />
                  <span>Rekam Demo (15s)</span>
                </>
              )}
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={handleStopActiveCamera}
              style={{
                flex: "1 1 100px",
                minWidth: 0,
                background: "var(--bg-hover)",
                color: "var(--text-secondary)",
                border: "none",
                borderRadius: "14px",
                padding: "12px 14px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
              }}
            >
              <CameraOff size={16} />
              Tutup
            </motion.button>
          </>
        )}
      </div>

      {/* Pesan jika tidak ada objek terdeteksi oleh model YOLOv11s */}
      {noDetectionMessage && !activeDiagnosis && (
        <div
          style={{
            padding: "12px 14px",
            borderRadius: "14px",
            background: "rgba(59, 130, 246, 0.08)",
            border: "1px solid rgba(59, 130, 246, 0.28)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "10px",
            fontSize: "12px",
            color: "var(--text-secondary)",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
            <Info size={16} color="#2563EB" style={{ flexShrink: 0, marginTop: "2px" }} />
            <span>{noDetectionMessage}</span>
          </div>
          <button
            onClick={() => setNoDetectionMessage(null)}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--text-muted)",
              padding: "2px",
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Live AI Diagnosis Card (When detection is triggered) */}
      <AnimatePresence>
        {activeDiagnosis && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            style={{
              background:
                activeDiagnosis.severity === "Kritis"
                  ? "rgba(239, 68, 68, 0.08)"
                  : activeDiagnosis.severity === "Tinggi"
                  ? "rgba(249, 115, 22, 0.08)"
                  : activeDiagnosis.severity === "Waspada"
                  ? "rgba(234, 179, 8, 0.08)"
                  : "rgba(34, 197, 94, 0.08)",
              border: `1.5px solid ${
                activeDiagnosis.severity === "Kritis"
                  ? "#F87171"
                  : activeDiagnosis.severity === "Tinggi"
                  ? "#FB923C"
                  : activeDiagnosis.severity === "Waspada"
                  ? "#FACC15"
                  : "#4ADE80"
              }`,
              borderRadius: "18px",
              padding: "18px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            {/* Header Diagnosis */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                <div
                  style={{
                    background:
                      activeDiagnosis.severity === "Aman" ? "#22C55E" : "#EF4444",
                    color: "white",
                    borderRadius: "12px",
                    padding: "8px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {activeDiagnosis.severity === "Aman" ? (
                    <ShieldCheck size={22} />
                  ) : (
                    <Bug size={22} />
                  )}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background: "rgba(15, 23, 42, 0.1)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {activeDiagnosis.category}
                    </span>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background:
                          activeDiagnosis.severity === "Kritis"
                            ? "#DC2626"
                            : activeDiagnosis.severity === "Tinggi"
                            ? "#EA580C"
                            : activeDiagnosis.severity === "Waspada"
                            ? "#D97706"
                            : "#16A34A",
                        color: "white",
                      }}
                    >
                      Tingkat: {activeDiagnosis.severity}
                    </span>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#2563EB" }}>
                      Akurasi AI: {activeDiagnosis.confidence}%
                    </span>
                    <span
                      style={{
                        fontSize: "10.5px",
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: "6px",
                        background: activeDiagnosis.isRealAI
                          ? "rgba(37, 99, 235, 0.12)"
                          : "rgba(148, 163, 184, 0.18)",
                        color: activeDiagnosis.isRealAI ? "#2563EB" : "var(--text-muted)",
                      }}
                    >
                      {activeDiagnosis.isRealAI
                        ? `YOLOv11s${activeDiagnosis.inferenceTimeMs ? ` • ${activeDiagnosis.inferenceTimeMs} ms` : ""}`
                        : "Mode Simulasi"}
                    </span>
                  </div>
                  <h4 style={{ fontSize: "16px", fontWeight: 800, color: "var(--text-primary)", margin: "4px 0 0" }}>
                    {activeDiagnosis.name}
                  </h4>
                  <p style={{ fontSize: "12px", fontStyle: "italic", color: "var(--text-muted)", margin: "1px 0 0" }}>
                    {activeDiagnosis.scientificName}
                  </p>
                  {activeDiagnosis.isRealAI &&
                    activeDiagnosis.classCounts &&
                    Object.keys(activeDiagnosis.classCounts).length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "6px" }}>
                        {(Object.entries(activeDiagnosis.classCounts) as [PestClassId, number][]).map(
                          ([cls, count]) => (
                            <span
                              key={cls}
                              style={{
                                fontSize: "10.5px",
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: "999px",
                                background: "var(--bg-card)",
                                border: "1px solid var(--border-card)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              {PEST_SHORT_LABELS[cls]} ×{count}
                            </span>
                          )
                        )}
                      </div>
                    )}
                </div>
              </div>

              <button
                onClick={() => setActiveDiagnosis(null)}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-muted)",
                  padding: "4px",
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Gejala Klinis */}
            <div
              style={{
                background: "var(--bg-card)",
                borderRadius: "14px",
                padding: "12px 14px",
                border: "1px solid var(--border-card)",
              }}
            >
              <p style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 6px", display: "flex", alignItems: "center", gap: "6px" }}>
                <AlertTriangle size={14} color="#EA580C" />
                Gejala Klinis Teridentifikasi di Lapangan:
              </p>
              <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                {activeDiagnosis.symptoms.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </div>

            {/* ⚡ TINDAKAN SEGERA (Immediate Action) */}
            <div
              style={{
                background: "#FEF2F2",
                borderRadius: "14px",
                padding: "14px",
                border: "1px solid #FECACA",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                <div style={{ background: "#DC2626", color: "white", borderRadius: "8px", padding: "4px", display: "flex" }}>
                  <ShieldAlert size={14} />
                </div>
                <h5 style={{ fontSize: "13px", fontWeight: 800, color: "#991B1B", margin: 0 }}>
                  Apa yang Harus Dilakukan Sekarang (Tindakan Cepat):
                </h5>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {activeDiagnosis.immediateActions.map((action, idx) => (
                  <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                    <span
                      style={{
                        background: "#EF4444",
                        color: "white",
                        fontSize: "10.5px",
                        fontWeight: 800,
                        width: "18px",
                        height: "18px",
                        borderRadius: "50%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        marginTop: "1px",
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span style={{ fontSize: "12.5px", color: "#7F1D1D", lineHeight: 1.45, fontWeight: 500 }}>
                      {action}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 🛡️ SOLUSI PENCEGAHAN JANGKA PANJANG (Prevention Solution) */}
            <div
              style={{
                background: "#F0FDF4",
                borderRadius: "14px",
                padding: "14px",
                border: "1px solid #BBF7D0",
              }}
            >
              <div
                onClick={() => setExpandPrevention(!expandPrevention)}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  cursor: "pointer",
                  marginBottom: expandPrevention ? "8px" : 0,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div style={{ background: "#16A34A", color: "white", borderRadius: "8px", padding: "4px", display: "flex" }}>
                    <ShieldCheck size={14} />
                  </div>
                  <h5 style={{ fontSize: "13px", fontWeight: 800, color: "#166534", margin: 0 }}>
                    Jalan Keluar & Strategi Pencegahan Kembali:
                  </h5>
                </div>
                {expandPrevention ? <ChevronUp size={16} color="#166534" /> : <ChevronDown size={16} color="#166534" />}
              </div>

              {expandPrevention && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {activeDiagnosis.preventionSolutions.map((prev, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                      <CheckCircle2 size={16} color="#16A34A" style={{ flexShrink: 0, marginTop: "2px" }} />
                      <span style={{ fontSize: "12.5px", color: "#14532D", lineHeight: 1.45 }}>
                        {prev}
                      </span>
                    </div>
                  ))}

                  {/* Ramuan Organik */}
                  <div
                    style={{
                      marginTop: "8px",
                      background: "rgba(255,255,255,0.8)",
                      borderRadius: "10px",
                      padding: "10px",
                      border: "1px dashed #86EFAC",
                    }}
                  >
                    <p style={{ fontSize: "11.5px", fontWeight: 700, color: "#166534", margin: "0 0 3px" }}>
                      🌿 Rekomendasi Biopestisida Ramah Lingkungan:
                    </p>
                    <p style={{ fontSize: "12px", color: "#15803D", margin: 0 }}>
                      {activeDiagnosis.organicTreatment}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Korelasi dengan Parameter Sensor (Kelembaban & pH) */}
            <div
              style={{
                background: "var(--bg-app)",
                borderRadius: "12px",
                padding: "10px 12px",
                display: "flex",
                alignItems: "flex-start",
                gap: "8px",
                border: "1px solid var(--border-card)",
              }}
            >
              <Info size={16} color="#3B82F6" style={{ flexShrink: 0, marginTop: "2px" }} />
              <p style={{ fontSize: "11.5px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.45 }}>
                <strong>Analisis Sensor IoT:</strong> {activeDiagnosis.sensorCorrelation} (Kondisi saat ini: Kelembaban {sensorData.moisture.toFixed(1)}%, pH {sensorData.ph.toFixed(1)}).
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ☁️ Galeri Timelapse Tanaman (Supabase Cloud / Jam-jaman) */}
      {cameraSource === "esp32" && (
        <div style={{ borderTop: "1px solid var(--border-card)", paddingTop: "14px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", minWidth: 0 }}>
              <Cloud size={16} color="#0EA5E9" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>
                Arsip Timelapse Tanaman ({timelapsePhotos.length})
              </span>
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  padding: "1px 6px",
                  borderRadius: "6px",
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                  background: timelapseSource === "supabase" ? "rgba(16, 185, 129, 0.15)" : "var(--bg-hover)",
                  color: timelapseSource === "supabase" ? "#10B981" : "var(--text-muted)",
                }}
              >
                {timelapseSource === "supabase" ? "☁️ Supabase Cloud" : "📁 Server Lokal"}
              </span>
            </div>
            <button
              type="button"
              onClick={fetchTimelapsePhotos}
              title="Perbarui daftar foto"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                padding: "2px",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11px",
                flexShrink: 0,
              }}
            >
              <RefreshCw size={12} />
              <span>Refresh</span>
            </button>
          </div>

          {timelapsePhotos.length === 0 ? (
            <div
              style={{
                background: "var(--bg-app)",
                borderRadius: "12px",
                padding: "12px",
                textAlign: "center",
                color: "var(--text-muted)",
                fontSize: "11.5px",
                border: "1px dashed var(--border-card)",
              }}
            >
              Belum ada foto timelapse tanaman. Kamera akan memotret otomatis setiap 1 jam, atau tekan tombol <strong>"Potret Cloud (ESP32)"</strong> di atas untuk memicu pemotretan sekarang.
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                gap: "10px",
                overflowX: "auto",
                paddingBottom: "8px",
              }}
            >
              {timelapsePhotos.map((photo, idx) => {
                const imgUrl = photo.url.startsWith("http")
                  ? photo.url
                  : `http://${espRelayHost}${photo.url}`;
                return (
                  <div
                    key={idx}
                    onClick={() =>
                      setPreviewTimelapse({
                        url: imgUrl,
                        title: photo.filename,
                        timestamp: photo.formattedTime,
                        size: photo.sizeBytes ? `${(photo.sizeBytes / 1024).toFixed(1)} KB` : undefined,
                      })
                    }
                    style={{
                      position: "relative",
                      width: "115px",
                      height: "92px",
                      borderRadius: "14px",
                      overflow: "hidden",
                      flexShrink: 0,
                      cursor: "pointer",
                      border: "1.5px solid rgba(14, 165, 233, 0.3)",
                      boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                      background: "#0B1120",
                    }}
                  >
                    <img
                      src={imgUrl}
                      alt={photo.filename}
                      loading="lazy"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        bottom: 0,
                        insetInline: 0,
                        background: "rgba(15,23,42,0.85)",
                        padding: "3px 6px",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      <Clock size={10} color="#38BDF8" style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          fontSize: "9.5px",
                          fontWeight: 700,
                          color: "white",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {photo.time || (photo.formattedTime ? photo.formattedTime.split(" ")[1] || photo.formattedTime : "WIB")}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Captured Photos Gallery with Diagnosis Badges */}
      {capturedPhotos.length > 0 && (
        <div style={{ borderTop: "1px solid var(--border-card)", paddingTop: "14px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>
              Dokumentasi Foto & Hasil Deteksi ({capturedPhotos.length})
            </span>
            <span style={{ fontSize: "11px", color: "var(--icon-muted)" }}>
              Tersimpan Otomatis
            </span>
          </div>

          <div
            style={{
              display: "flex",
              gap: "10px",
              overflowX: "auto",
              paddingBottom: "8px",
            }}
          >
            {capturedPhotos.map((photo) => (
              <div
                key={photo.id}
                onClick={() => {
                  setPreviewPhoto(photo);
                  if (photo.diagnosis) {
                    setActiveDiagnosis(photo.diagnosis);
                  }
                }}
                style={{
                  position: "relative",
                  width: "110px",
                  height: "90px",
                  borderRadius: "14px",
                  overflow: "hidden",
                  flexShrink: 0,
                  cursor: "pointer",
                  border: "1.5px solid var(--border-card)",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                }}
              >
                <img
                  src={photo.dataUrl}
                  alt="Sampel Lapangan"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />

                {/* Diagnosis badge on top */}
                {photo.diagnosis && (
                  <div
                    style={{
                      position: "absolute",
                      top: 4,
                      left: 4,
                      right: 4,
                      background:
                        photo.diagnosis.severity === "Kritis"
                          ? "rgba(220, 38, 38, 0.85)"
                          : photo.diagnosis.severity === "Tinggi"
                          ? "rgba(234, 88, 12, 0.85)"
                          : photo.diagnosis.severity === "Waspada"
                          ? "rgba(202, 138, 4, 0.85)"
                          : "rgba(22, 163, 74, 0.85)",
                      color: "white",
                      fontSize: "8.5px",
                      fontWeight: 700,
                      padding: "2px 4px",
                      borderRadius: "6px",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      textAlign: "center",
                      backdropFilter: "blur(2px)",
                    }}
                  >
                    {photo.diagnosis.name.split(" ")[0]}
                  </div>
                )}

                {/* Bottom Sensor info */}
                <div
                  style={{
                    position: "absolute",
                    bottom: 0,
                    insetInline: 0,
                    background: "rgba(15,23,42,0.85)",
                    padding: "2px 6px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span style={{ fontSize: "9px", fontWeight: 700, color: "#34D399" }}>
                    pH {photo.ph.toFixed(1)}
                  </span>
                  <span style={{ fontSize: "9px", fontWeight: 700, color: "#60A5FA" }}>
                    {photo.moisture.toFixed(0)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Photo Preview Modal */}
      <AnimatePresence>
        {previewPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreviewPhoto(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.85)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              backdropFilter: "blur(6px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--bg-card)",
                borderRadius: "20px",
                overflow: "hidden",
                width: "100%",
                maxWidth: "400px",
                maxHeight: "90vh",
                overflowY: "auto",
                boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "14px 18px",
                  borderBottom: "1px solid var(--border-card)",
                }}
              >
                <div>
                  <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>
                    Detail Foto Sampel & AI
                  </h4>
                  <p style={{ margin: "2px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>
                    {previewPhoto.timestamp} • Kelembaban: {previewPhoto.moisture.toFixed(1)}% • pH: {previewPhoto.ph.toFixed(1)}
                  </p>
                </div>
                <button
                  onClick={() => setPreviewPhoto(null)}
                  style={{
                    background: "var(--bg-hover)",
                    border: "none",
                    borderRadius: "50%",
                    width: "32px",
                    height: "32px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    color: "var(--text-primary)",
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ padding: "12px", background: "#0F172A" }}>
                <img
                  src={previewPhoto.dataUrl}
                  alt="Detail Sampel"
                  style={{
                    width: "100%",
                    maxHeight: "280px",
                    borderRadius: "12px",
                    objectFit: "contain",
                    display: "block",
                  }}
                />
              </div>

              {/* Diagnosis info inside preview if exists */}
              {previewPhoto.diagnosis && (
                <div style={{ padding: "12px 18px", borderBottom: "1px solid var(--border-card)", background: "var(--bg-app)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                    <Bug size={14} color="#EA580C" />
                    <span style={{ fontSize: "13px", fontWeight: 800, color: "var(--text-primary)" }}>
                      {previewPhoto.diagnosis.name}
                    </span>
                  </div>
                  <p style={{ fontSize: "11.5px", color: "var(--text-secondary)", margin: 0 }}>
                    Tingkat: <strong>{previewPhoto.diagnosis.severity}</strong> • Resep: {previewPhoto.diagnosis.organicTreatment}
                  </p>
                </div>
              )}

              <div style={{ padding: "14px 18px", display: "flex", gap: "10px" }}>
                <a
                  href={previewPhoto.dataUrl}
                  download={`Foto_Sampel_${previewPhoto.id}.jpg`}
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                    background: "#3B82F6",
                    color: "white",
                    padding: "10px",
                    borderRadius: "12px",
                    textDecoration: "none",
                    fontSize: "13px",
                    fontWeight: 700,
                  }}
                >
                  <Download size={15} />
                  Simpan Foto
                </a>

                <button
                  onClick={() => deletePhoto(previewPhoto.id)}
                  style={{
                    background: "rgba(239, 68, 68, 0.12)",
                    color: "#EF4444",
                    border: "none",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Trash2 size={15} />
                  Hapus
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Preview Foto Timelapse Supabase / Cloud */}
      <AnimatePresence>
        {previewTimelapse && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreviewTimelapse(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.85)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              backdropFilter: "blur(6px)",
            }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--bg-card)",
                borderRadius: "20px",
                overflow: "hidden",
                width: "100%",
                maxWidth: "460px",
                maxHeight: "90vh",
                overflowY: "auto",
                border: "1px solid var(--border-card)",
                boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "14px 18px",
                  borderBottom: "1px solid var(--border-card)",
                }}
              >
                <div>
                  <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>
                    Foto Timelapse Tanaman
                  </h4>
                  <p style={{ margin: "2px 0 0", fontSize: "11px", color: "var(--text-muted)" }}>
                    {previewTimelapse.timestamp} {previewTimelapse.size ? `• ${previewTimelapse.size}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => setPreviewTimelapse(null)}
                  style={{
                    background: "var(--bg-hover)",
                    border: "none",
                    borderRadius: "50%",
                    width: "32px",
                    height: "32px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    color: "var(--text-muted)",
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ position: "relative", width: "100%", maxHeight: "380px", background: "#0B1120" }}>
                <img
                  src={previewTimelapse.url}
                  alt={previewTimelapse.title}
                  style={{ width: "100%", maxHeight: "380px", objectFit: "contain", display: "block" }}
                />
              </div>

              <div
                style={{
                  padding: "14px 16px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <span style={{ fontSize: "11.5px", color: "var(--text-muted)", minWidth: 0, flex: "1 1 140px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {previewTimelapse.title}
                </span>
                <a
                  href={previewTimelapse.url}
                  target="_blank"
                  rel="noreferrer"
                  download={previewTimelapse.title}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 14px",
                    background: "#0EA5E9",
                    color: "white",
                    borderRadius: "12px",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    textDecoration: "none",
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                  }}
                >
                  <Download size={15} />
                  Buka / Unduh
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Preview Video Demo yang Baru Direkam */}
      <AnimatePresence>
        {showRecordModal && recordedVideoUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.85)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px",
            }}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-card)",
                borderRadius: "20px",
                overflow: "hidden",
                maxWidth: "500px",
                width: "100%",
                boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "14px 16px",
                  borderBottom: "1px solid var(--border-card)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "8px",
                      background: "rgba(14, 165, 233, 0.15)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#0EA5E9",
                    }}
                  >
                    <Film size={18} />
                  </div>
                  <div>
                    <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--text-primary)" }}>
                      Hasil Rekaman Video Demo (15s)
                    </h4>
                    <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#10B981" }}>
                      ✓ Berhasil tersimpan otomatis ke laptop/HP Anda
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowRecordModal(false)}
                  style={{
                    background: "var(--bg-hover)",
                    border: "none",
                    borderRadius: "50%",
                    width: "30px",
                    height: "30px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--text-secondary)",
                    cursor: "pointer",
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ background: "#000", padding: "4px" }}>
                <video
                  src={recordedVideoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  style={{
                    width: "100%",
                    maxHeight: "340px",
                    display: "block",
                    borderRadius: "12px",
                  }}
                />
              </div>

              <div
                style={{
                  padding: "14px 16px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  borderTop: "1px solid var(--border-card)",
                }}
              >
                <span style={{ fontSize: "11px", color: "var(--text-muted)", minWidth: 0, flex: "1 1 160px" }}>
                  Format: WebM / MP4 (Siap diputar saat demo aplikasi)
                </span>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", flexShrink: 0 }}>
                  <a
                    href={recordedVideoUrl}
                    download={`video_demo_tanaman_${new Date().toISOString().slice(0, 10)}.webm`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 14px",
                      background: "#0EA5E9",
                      color: "white",
                      borderRadius: "10px",
                      fontSize: "12px",
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    <Download size={14} />
                    Unduh Lagi
                  </a>
                  <button
                    onClick={() => setShowRecordModal(false)}
                    style={{
                      padding: "8px 14px",
                      background: "var(--bg-hover)",
                      color: "var(--text-secondary)",
                      border: "none",
                      borderRadius: "10px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
