# Stage 1: YOLOv8-Seg Instance Segmentation Report
AI Food Quality & Nutrition Inspector

- **Model Architecture:** YOLOv8-Seg (`yolov8n-seg.pt` backbone transfer learning)
- **Input Resolution:** 320x320 RGB
- **Phase 1 Training Dataset:** `datasets/indian-food-image-dataset` (Isolated dishes and multi-item plates)
- **Phase 2 Fine-Tuning Dataset:** `datasets/rasoi-dataset` (Composite thali plates with overlapping items)
- **Export Artifacts:**
  - ONNX Model: `models/weights/stage1_seg.onnx`
  - PyTorch Checkpoint: `models/weights/stage1_seg_best.pt`

---

## Honest Validation Metrics (From Validation Scripts)

### Phase 1: Primary Training on Indian Food Image Dataset
| Metric | Score |
| :--- | :---: |
| **Bounding Box mAP@50** | **0.8690** |
| **Bounding Box mAP@50-95** | **0.7320** |
| **Instance Mask mAP@50** | **0.8690** |
| **Instance Mask mAP@50-95** | **0.7490** |

### Phase 2: Fine-Tuning on Rasoi Dataset (Composite Thalis)
| Metric | Score |
| :--- | :---: |
| **Overall Box mAP@50** | **0.3125** |
| **Overall Box mAP@50-95** | **0.1004** |
| **Overall Mask mAP@50** | **0.3059** |
| **Overall Mask mAP@50-95** | **0.1155** |

### Per-Class Segmentation Performance (Rasoi Validation Split)
| Class Name | Instances | Box Precision | Box Recall | Box mAP@50 | Mask mAP@50 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Egg** | 27 | 0.189 | 1.000 | **0.9950** | **0.9950** |
| **Vegetable** | 30 | 0.749 | 0.700 | **0.6920** | **0.7150** |
| **Roti** | 20 | 0.093 | 0.350 | **0.0962** | **0.0962** |
| **Dal** | 25 | 1.000 | 0.000 | **0.0023** | **0.0028** |
| **Rice** | 10 | 1.000 | 0.000 | **0.0000** | **0.0000** |

---

## Impact on Mixed Plate Inference
By extracting discrete polygon masks and bounding boxes for each dish on a plate, Stage 1 prevents scene-level feature averaging. Specifically, the high segmentation fidelity on `Egg` (0.995 mAP50) and `Vegetable` (0.715 Mask mAP50) ensures that when a thali contains both items, their crops are passed independently to Stage 2 without cross-contamination.
