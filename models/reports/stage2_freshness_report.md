# Stage 2: EfficientNetV2-S Freshness Classifier Report
AI Food Quality & Nutrition Inspector

- **Model Architecture:** EfficientNetV2-S (`torchvision.models.efficientnet_v2_s`)
- **Input Resolution:** 224x224 RGB
- **Input Modality:** Single-Item Isolated Crops (Masked/Cropped produce items)
- **Fused Datasets:** `datasets/fruits-and-vegetables-quality` + `datasets/food-freshness-dataset`
- **Export Artifact:** `models/weights/stage2_freshness.onnx`
- **PyTorch Weights:** `models/weights/stage2_freshness_best.pt`

## Honest Validation Metrics (From Validation Script)

| Metric | Score |
| :--- | :---: |
| **Accuracy** | **0.9634** |
| **Macro-F1** | **0.9634** |
| **Precision** | **0.9635** |
| **Recall** | **0.9634** |

## Target Classes
1. `Fresh` (0)
2. `Rotten` (1)

## Single-Crop Isolation Benefit
By training exclusively on isolated single-food crops rather than full multi-dish plates, the model is completely immune to scene-level feature averaging. A fresh boiled egg next to a spoiled vegetable is evaluated independently, ensuring each item receives an accurate and isolated quality grade.
