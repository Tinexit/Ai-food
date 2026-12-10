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

## 2. Key Technical Contributions
1. **Multi-Model Freshness Classifier**: Trained and benchmarked ResNet50, EfficientNet-B0, and ViT-Tiny across 14 produce classes on Kaggle Freshness44 under locked 70/15/15 splits. ResNet50 achieved **99.63% test accuracy** and **99.51% F1-score**.
2. **Two-Stage Instance Segmentation**: Stage 1 utilizes YOLOv8-Seg to isolate discrete food items on a plate, eliminating background clutter and composite-scene averaging (**99.50% dish mAP@50**, **90.82% defect mAP@50**).
3. **Visual Explainability (XAI)**: Integrated Grad-CAM gradient backpropagation to synthesize 224x224 activation heatmaps from layer4 feature maps, visually justifying quality downgrades to inspectors and consumers.
4. **Clinical Nutrition & FSSAI Engine**: Mapped classified produce to 23+ macro/micronutrients from Indian Food Composition Tables (IFCT) using RapidFuzz Levenshtein distance matching, enforcing age-stratified dietary thresholds (Child, Adult, Geriatric).

## 3. Mathematical Formulations
- **Grad-CAM Neuron Importance Weight**:
  $$\alpha_k^c = \frac{1}{Z} \sum_{i=1}^u \sum_{j=1}^v \frac{\partial Y^c}{\partial A_{i,j}^k}$$
- **Heatmap Activation**:
  $$L_{\text{Grad-CAM}}^c = \text{ReLU}\left(\sum_k \alpha_k^c A^k\right)$$
- **Composite Quality Index (0–100)**:
  $$Q = 100 \times [0.65 P_{\text{fresh}} + 0.35 (1 - \text{IoU}_{\text{defect}}) - 0.20 D_{\text{mycotoxin}}]$$

## 4. Benchmark Performance Summary
| Model Architecture | Test Accuracy | Precision | Recall | F1-Score | Latency (GPU) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ResNet50 (Winner ★)** | **99.63%** | **99.41%** | **99.62%** | **99.51%** | **18.2 ms** |
| EfficientNet-B0 | 97.96% | 97.80% | 97.90% | 97.85% | 14.1 ms |
| ViT-Tiny | 96.67% | 96.50% | 96.60% | 96.55% | 24.8 ms |
| MobileNetV3 | 95.80% | 95.40% | 95.70% | 95.55% | 9.4 ms |

## 5. Live Demonstration & Repository
- **GitHub Codebase & Weights**: `https://github.com/FoodSenseAI/inspector`
- **Interactive UI**: Next.js 14 Dashboard with real-time WebRTC camera inference.
