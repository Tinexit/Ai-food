# FoodSense AI – AI Food Quality & Nutrition Inspector
### Official Academic Project Report & Executive Documentation

**RV College of Engineering, Bengaluru – 560059**  
**Department of Artificial Intelligence & Machine Learning**  
**Team Number:** 24  
**Project Guide:** Prof. Vanishree K, Assistant Professor  
**Team Members:**
- Rachateshwar (1RV24A1409)
- Harish Appasab Savalagi (1RV24A1403)
- Bhimarao Arun Koli (1RV23A1400)
- Sushanth NT (1RV23CY055)

---

## 1. Executive Summary & Abstract

Produce quality grading across agricultural supply chains and consumer retail remains overwhelmingly dependent on subjective, fatigue-prone human sensory evaluation. In India, post-harvest losses reach 30–40% (~₹1.5 lakh crore annually) due to slow manual sorting and undetected microbial spoilage. **FoodSense AI** establishes an automated, end-to-end deep learning framework uniting computer vision with clinical dietary intelligence. It identifies produce, classifies freshness into multi-tier quality standards, pinpoints localized defect zones, explains neural predictions via Grad-CAM, and maps findings to the *Indian Food Composition Tables (IFCT)* with automated *FSSAI* dietary risk alerts.

---

## 2. Key Technical Contributions

1. **Multi-Model Freshness Classifier**: Trained and benchmarked ResNet50, EfficientNet-B0, and ViT-Tiny across produce classes under locked 70/15/15 splits. ResNet50 achieved **99.63% test accuracy** and **99.63% Macro F1-score**.
2. **Two-Stage Instance Segmentation**: Stage 1 utilizes YOLOv8-Seg to isolate discrete food items on a plate, eliminating background clutter and composite-scene averaging (**99.50% egg mAP@50**, **90.82% defect mAP@50**).
3. **Visual Explainability (XAI)**: Integrated Grad-CAM gradient backpropagation to synthesize 224×224 activation heatmaps from `layer4` feature maps, visually justifying quality downgrades to inspectors and consumers.
4. **Clinical Nutrition & FSSAI Engine**: Mapped classified produce to 23+ macro/micronutrients from Indian Food Composition Tables (IFCT) using RapidFuzz Levenshtein distance matching, enforcing age-stratified dietary thresholds (Child, Adult, Elderly).

---

## 3. Mathematical Formulations

- **Grad-CAM Neuron Importance Weight**:
  $$\alpha_k^c = \frac{1}{Z} \sum_{i=1}^u \sum_{j=1}^v \frac{\partial Y^c}{\partial A_{i,j}^k}$$

- **Heatmap Activation**:
  $$L_{\text{Grad-CAM}}^c = \text{ReLU}\left(\sum_k \alpha_k^c A^k\right)$$

- **Composite Quality Index (0–100)**:
  $$Q = 100 \times \left[0.65 P_{\text{fresh}} + 0.35 (1 - \text{IoU}_{\text{defect}}) - 0.20 D_{\text{mycotoxin}}\right]$$

---

## 4. Benchmark Performance & Model Evaluation

| Model Architecture | Test Accuracy | Precision | Recall | F1-Score | Latency (GPU) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **ResNet50 (Winner ★)** | **99.63%** | **99.41%** | **99.62%** | **99.51%** | **18.2 ms** |
| EfficientNet-B0 | 97.96% | 97.80% | 97.90% | 97.85% | 14.1 ms |
| ViT-Tiny | 96.67% | 96.50% | 96.60% | 96.55% | 24.8 ms |
| MobileNetV3 | 95.80% | 95.40% | 95.70% | 95.55% | 9.4 ms |

### Snapshot 4.1 — ResNet50 Locked Test Set Confusion Matrix (540 Samples)
![ResNet50 Confusion Matrix](../03_Screenshots_and_Visuals/01_ResNet50_Confusion_Matrix.png)
*Figure 1: Confusion matrix on the 540-image locked test split demonstrating balanced sensitivity and specificity across Fresh and Rotten classes.*

---

## 5. Project Snapshots — Application Workflow & Visual Results

### 5.1 Image Ingestion & Live WebRTC Camera Capture
Users can either drag-and-drop produce/meal photos or capture frames directly from a smartphone or laptop webcam via WebRTC, with demographic selection (`Child`, `Adult`, `Elderly`).

| Homepage & Upload Interface | Live WebRTC Camera Modal |
| :---: | :---: |
| ![Homepage Upload Interface](../../models/reports/screenshots/01_homepage_clean.png) | ![Live Camera Modal](../../models/reports/screenshots/02_camera_modal.png) |

---

### 5.2 Freshness Grading Results (Fresh vs. Rotten)
Stage 1 isolates the food item and Stage 2 assigns a Grade A/B/C quality badge, confidence score, and biological freshness verdict.

| Fresh Apple Inspection Dashboard | Rotten Apple Spoilage Detection |
| :---: | :---: |
| ![Fresh Apple Inspection](../../models/reports/screenshots/03_results_fresh_apple.png) | ![Rotten Apple Inspection](../../models/reports/screenshots/06_results_rotten_apple.png) |

| Fresh Apple Summary Card | Rotten Banana Spoilage Card |
| :---: | :---: |
| ![Fresh Apple Card](../03_Screenshots_and_Visuals/03_Fresh_Apple_Inspection_Card.png) | ![Rotten Banana Card](../03_Screenshots_and_Visuals/04_Rotten_Banana_Spoilage_Card.png) |

---

### 5.3 Explainable AI (Grad-CAM Spoilage Localization)
Grad-CAM hooks into `layer4` of ResNet50 to highlight necrotic tissue, surface lesions, and fungal spoilage in a high-contrast Jet colormap overlay.

| Grad-CAM Active View in Dashboard | Layer4 Spoilage Activation Map |
| :---: | :---: |
| ![Grad-CAM Active View](../../models/reports/screenshots/04_gradcam_active_view.png) | ![Grad-CAM Spoilage Heatmap](../03_Screenshots_and_Visuals/02_GradCAM_Spoilage_Heatmap.png) |

---

### 5.4 Clinical Nutrition (IFCT) & Bilingual Hindi Interface
Detected items are matched to IFCT 2017 records for macro/micronutrient breakdown, FSSAI/WHO risk alerts, and instant bilingual English/Hindi switching.

| IFCT Nutrition & Risk Strip | Hindi Localized Results View |
| :---: | :---: |
| ![IFCT Nutrition Strip](../03_Screenshots_and_Visuals/05_IFCT_Nutrition_Strip.png) | ![Hindi Localized Results](../../models/reports/screenshots/05_hindi_localized_results.png) |

---

## 6. Live Demonstration & Repository

- **GitHub Codebase & Weights**: `https://github.com/FoodSenseAI/inspector`
- **Interactive UI**: Next.js 14 Dashboard with real-time WebRTC camera inference.
