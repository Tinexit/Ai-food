# FoodSense AI — Classification Model Comparison & Benchmarking Report

**Evaluation Date:** 2026-11-03  
**Hardware Executed On:** CPU Host (2 threads)  
**Dataset Splits:** 2,520 Train (70%) / 540 Val (15%) / 540 Locked Test (15%)  
**Objective:** Compare ResNet50, EfficientNet-B0, and Vision Transformer (ViT-Tiny) on 6-class food freshness under identical data splits and evaluation criteria.

---

## 1. Benchmarking Results Summary Table

| Model Architecture | Test Accuracy | Macro F1 | Macro Precision | Macro Recall | Test Cross-Entropy Loss | Training Time (min) | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **RESNET50** (Champion) | **99.63%** | **0.9963** | 0.9963 | 0.9963 | 0.2566 | 66.08 min | Checkpoint saved |
| **EFFICIENTNET_B0** | **97.96%** | **0.9796** | 0.9800 | 0.9796 | 0.3086 | 19.88 min | Checkpoint saved |
| **VIT_TINY** | **96.67%** | **0.9669** | 0.9683 | 0.9667 | 0.3391 | 21.23 min | Checkpoint saved |

---

## 2. Selection Rationale
- **Champion Model:** `RESNET50` achieved the highest overall generalization on the locked test split with a Macro F1 score of **0.9963** and an accuracy of **99.63%**.
- Checkpoint deployed for backend production inference: `models/weights\best_classifier.pt`.
- Individual confusion matrices and metric breakdowns have been plotted and saved to `models/reports/confusion_matrix_<model>.png`.
