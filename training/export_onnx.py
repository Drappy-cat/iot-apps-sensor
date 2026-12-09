import json
import os
import shutil
import subprocess
import sys

_CONDA_TF_PYTHON = r"C:\Users\Lenovo\anaconda3\envs\tensorflow\python.exe"
try:
    import cv2
    import numpy as np
    import onnxruntime as ort
    from ultralytics import YOLO
except ModuleNotFoundError:
    if (
        os.path.isfile(_CONDA_TF_PYTHON)
        and os.path.normcase(os.path.abspath(sys.executable))
        != os.path.normcase(os.path.abspath(_CONDA_TF_PYTHON))
    ):
        print(f"Mengalihkan ke environment conda 'tensorflow': {_CONDA_TF_PYTHON}")
        raise SystemExit(subprocess.call([_CONDA_TF_PYTHON, *sys.argv]))
    raise


BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BEST_PT_PATH = os.path.join(
    BASE_DIR, "models", "trained_weights", "yolo11s_6cls_e50", "weights", "best.pt"
)
PUBLIC_MODELS_DIR = os.path.join(BASE_DIR, "public", "models")
OUTPUT_ONNX_PATH = os.path.join(PUBLIC_MODELS_DIR, "pest_yolo11s.onnx")
OUTPUT_META_PATH = os.path.join(PUBLIC_MODELS_DIR, "pest_model_meta.json")
TEST_IMAGES_DIR = os.path.join(BASE_DIR, "dataset_merged", "test", "images")

INPUT_SIZE = 640
DEFAULT_CONF_THRESHOLD = 0.35
DEFAULT_IOU_THRESHOLD = 0.45


def letterbox_rgb(img_bgr: np.ndarray, size: int = 640):
    h, w = img_bgr.shape[:2]
    scale = min(size / w, size / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    pad_x = (size - nw) // 2
    pad_y = (size - nh) // 2

    resized = cv2.resize(img_bgr, (nw, nh), interpolation=cv2.INTER_LINEAR)
    canvas = np.full((size, size, 3), 114, dtype=np.uint8)
    canvas[pad_y : pad_y + nh, pad_x : pad_x + nw] = resized

    rgb = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    chw = np.transpose(rgb, (2, 0, 1))[None, ...]
    return np.ascontiguousarray(chw), scale, pad_x, pad_y


def decode_onnx_top(output: np.ndarray, conf_thresh: float = 0.25):
    # output shape: [1, 4 + nc, 8400]
    preds = output[0]
    class_scores = preds[4:, :]
    best_cls_ids = np.argmax(class_scores, axis=0)
    best_scores = class_scores[best_cls_ids, np.arange(class_scores.shape[1])]
    mask = best_scores >= conf_thresh
    if not np.any(mask):
        return None
    idx = int(np.argmax(best_scores))
    return int(best_cls_ids[idx]), float(best_scores[idx])


def export_and_verify() -> None:
    if not os.path.isfile(BEST_PT_PATH):
        raise FileNotFoundError(f"Model best.pt tidak ditemukan di: {BEST_PT_PATH}")

    os.makedirs(PUBLIC_MODELS_DIR, exist_ok=True)
    print(f"Memuat model PyTorch: {BEST_PT_PATH}")
    model = YOLO(BEST_PT_PATH)
    class_names = [model.names[i] for i in sorted(model.names.keys())]
    print(f"Kelas ({len(class_names)}): {class_names}")

    print("Mengekspor ke ONNX (opset=12, simplify=True, imgsz=640, FP32)...")
    exported_path = model.export(
        format="onnx",
        imgsz=INPUT_SIZE,
        opset=12,
        simplify=True,
        dynamic=False,
        nms=False,
        half=False,
    )
    exported_path = str(exported_path)
    shutil.copy2(exported_path, OUTPUT_ONNX_PATH)
    size_mb = os.path.getsize(OUTPUT_ONNX_PATH) / (1024 ** 2)
    print(f"Model ONNX tersimpan di: {OUTPUT_ONNX_PATH} ({size_mb:.2f} MB)")

    sess = ort.InferenceSession(OUTPUT_ONNX_PATH, providers=["CPUExecutionProvider"])
    input_meta = sess.get_inputs()[0]
    output_meta = sess.get_outputs()[0]
    print(
        f"ONNX I/O -> input: {input_meta.name} {input_meta.shape}, "
        f"output: {output_meta.name} {output_meta.shape}"
    )

    meta = {
        "modelName": "pest_yolo11s",
        "architecture": "YOLOv11s",
        "format": "onnx-fp32",
        "opset": 12,
        "inputName": input_meta.name,
        "outputName": output_meta.name,
        "inputSize": INPUT_SIZE,
        "defaultConfThreshold": DEFAULT_CONF_THRESHOLD,
        "defaultIouThreshold": DEFAULT_IOU_THRESHOLD,
        "classes": class_names,
        "sizeMB": round(size_mb, 2),
        "metrics": {
            "precision": 0.7515,
            "recall": 0.7415,
            "mAP50": 0.7454,
            "mAP50_95": 0.4802,
            "epochs": 50,
        },
    }
    with open(OUTPUT_META_PATH, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=2)
    print(f"Metadata tersimpan di: {OUTPUT_META_PATH}")

    # Uji paritas PyTorch vs ONNX Runtime pada sampel dari tiap prefix dataset test
    if os.path.isdir(TEST_IMAGES_DIR):
        prefixes = ["aphids__", "armyworm__", "fusarium__", "leafroller__", "whitefly__", "plantvillage__"]
        all_files = sorted(os.listdir(TEST_IMAGES_DIR))
        sample_files = []
        for pfx in prefixes:
            match = next((f for f in all_files if f.startswith(pfx)), None)
            if match:
                sample_files.append(os.path.join(TEST_IMAGES_DIR, match))

        print(f"\nUji paritas PyTorch vs ONNX pada {len(sample_files)} gambar test:")
        for img_path in sample_files:
            pt_res = model.predict(img_path, imgsz=INPUT_SIZE, conf=0.25, verbose=False)[0]
            pt_top = (
                (int(pt_res.boxes.cls[0].item()), float(pt_res.boxes.conf[0].item()))
                if len(pt_res.boxes) > 0
                else None
            )

            img_bgr = cv2.imread(img_path)
            tensor, _, _, _ = letterbox_rgb(img_bgr, INPUT_SIZE)
            ort_out = sess.run([output_meta.name], {input_meta.name: tensor})[0]
            ort_top = decode_onnx_top(ort_out, conf_thresh=0.25)

            fname = os.path.basename(img_path)
            pt_str = f"{class_names[pt_top[0]]} ({pt_top[1]:.3f})" if pt_top else "none"
            ort_str = f"{class_names[ort_top[0]]} ({ort_top[1]:.3f})" if ort_top else "none"
            same = (pt_top is None and ort_top is None) or (
                pt_top is not None and ort_top is not None and pt_top[0] == ort_top[0]
            )
            status = "MATCH" if same else "DIFF"
            print(f"  [{status}] {fname[:32]:<32} | PT: {pt_str:<28} | ONNX: {ort_str}")


if __name__ == "__main__":
    export_and_verify()
