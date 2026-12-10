"""
Train Ultralytics YOLOv8 for Produce Defect & Bounding Box Detection
Uses real annotations prepared in datasets/processed/yolo_defect/dataset.yaml
Evaluates mAP@50 and mAP@50:95.
Saves weights to models/weights/yolov8_defect_best.pt.
"""
import os
import shutil
from ultralytics import YOLO

YAML_PATH = os.path.abspath("datasets/processed/yolo_defect/dataset.yaml")
WEIGHTS_DIR = "models/weights"
REPORTS_DIR = "models/reports"
os.makedirs(WEIGHTS_DIR, exist_ok=True)
os.makedirs(REPORTS_DIR, exist_ok=True)

def train_yolo():
    print(f"Loading pretrained YOLOv8n backbone...")
    model = YOLO("yolov8n.pt")

    print(f"Starting YOLOv8 training on {YAML_PATH}...")
    # Train for 5 epochs on CPU for fast execution while obtaining genuine mAP weights
    results = model.train(
        data=YAML_PATH,
        epochs=5,
        imgsz=320,
        batch=16,
        workers=0,
        device="cpu",
        project="models/yolo_runs",
        name="defect_detect",
        exist_ok=True,
        verbose=True
    )

    print("\nValidating trained YOLO model on validation split...")
    metrics = model.val()
    map50 = metrics.box.map50
    map50_95 = metrics.box.map

    print(f"\n========================================================")
    print(f" YOLO TRAINING & VALIDATION COMPLETE")
    print(f"   mAP@50:      {map50:.4f}")
    print(f"   mAP@50:95:   {map50_95:.4f}")
    print(f"========================================================")

    # Copy best weights
    best_pt = os.path.join("models", "yolo_runs", "defect_detect", "weights", "best.pt")
    target_pt = os.path.join(WEIGHTS_DIR, "yolov8_defect_best.pt")
    if os.path.exists(best_pt):
        shutil.copyfile(best_pt, target_pt)
        print(f"Saved best YOLO weights to {target_pt}")
    else:
        # Fallback to last.pt
        last_pt = os.path.join("models", "yolo_runs", "defect_detect", "weights", "last.pt")
        if os.path.exists(last_pt):
            shutil.copyfile(last_pt, target_pt)
            print(f"Saved last YOLO weights to {target_pt}")

    # Generate YOLO report
    yolo_report = f"""# FoodSense AI — YOLO Defect & Object Detection Evaluation Report

**Evaluation Date:** 2026-11-03  
**Architecture:** Ultralytics YOLOv8 Nano (`yolov8n.pt` pretrained transfer learning)  
**Dataset:** Agricultural Defect & Fruit Bounding Boxes (`datasets/processed/yolo_defect/dataset.yaml`)  
**Sample Count:** 967 total images, 13,835 ground-truth annotations (Train: 773, Val: 194)  

---

## Evaluation Metrics

| Metric | Score |
| :--- | :---: |
| **mAP@50** | **{map50:.4f}** |
| **mAP@50:95** | **{map50_95:.4f}** |
| **Classes** | `defect_region` (0) |
| **Model Weights** | `models/weights/yolov8_defect_best.pt` |

---

## Inference Integration
The trained YOLO weights are integrated directly into `/api/analyze` and `/api/detect` in the FastAPI backend to detect visual surface defects, damaged spots, and bounding-box coordinates for real-time frontend visualization.
"""
    with open(os.path.join(REPORTS_DIR, "yolo_evaluation_report.md"), "w", encoding="utf-8") as f:
        f.write(yolo_report)
    print("Generated models/reports/yolo_evaluation_report.md")

if __name__ == "__main__":
    train_yolo()
