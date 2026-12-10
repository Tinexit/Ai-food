# FoodSense-AI: IEEE Conference Paper Submission Package

**Paper Title:**  
*FoodSense-AI: Two-Stage Explainable Deep Vision Framework for Real-Time Produce Freshness Assessment and Nutritional Risk Quantification*

**Target Venues:** IEEE Academic Conferences in AI, Machine Learning, and Computer Vision (e.g., IEEE AIML, IEEE INDICON, IEEE TENCON, IEEE Access).

---

## 👥 Authors and Affiliations

1. **Rachateshwar** (USN: `1RV24A1409`)  
   Department of Artificial Intelligence and Machine Learning (AIML)  
   RV College of Engineering, Bengaluru, Karnataka, India  
   Email: `rachateshwar.ai24@rvce.edu.in`

2. **Harish Appasab Savalagi** (USN: `1RV24A1403`)  
   Department of Artificial Intelligence and Machine Learning (AIML)  
   RV College of Engineering, Bengaluru, Karnataka, India  
   Email: `harishas.ai24@rvce.edu.in`

3. **Bhimarao Arun Koli** (USN: `1RV23A1400`)  
   Department of Artificial Intelligence and Machine Learning (AIML)  
   RV College of Engineering, Bengaluru, Karnataka, India  
   Email: `bhimaraoarunk.ai24@rvce.edu.in`

4. **Sushanth NT** (USN: `1RV23CY055`)  
   Department of Computer Science and Engineering (Cybersecurity)  
   RV College of Engineering, Bengaluru, Karnataka, India  
   Email: `sushanthnt.cy23@outlook.com`

### 🎓 Under the Guidance of:
**Dr. Vanishree K**  
Associate Professor  
Department of Information Science and Engineering (ISE)  
RV College of Engineering, Bengaluru, Karnataka, India  
Email: `vanishreek@rvce.edu.in`

---

## 📁 Package Directory Structure

```
ieee_paper/
├── FoodSense_AI_IEEE_Conference_Paper.pdf  # Compiled, publication-ready IEEE formatted PDF
├── main.tex                                # Complete, rigorously humanized LaTeX source code
├── references.bib                          # 15 peer-reviewed BibTeX citations
├── IEEEtran.cls                            # Official IEEE conference LaTeX document class
├── paper_preview.html                      # Standalone HTML/CSS 2-column print-ready template
├── figures/                                # High-resolution (300 DPI) publication figures
│   ├── fig1_architecture.png              # System Architecture (Ingestion, Stage 1, Stage 2, XAI, IFCT)
│   ├── fig2_model_accuracy.png             # Multi-Metric Classification & Latency Trade-offs
│   ├── fig3_confusion_matrix.png           # ResNet50 Normalized Confusion Matrix (540 test samples)
│   ├── fig4_latency_breakdown.png          # Sub-140ms Component-wise Latency Breakdown
│   ├── fig5_yolo_performance.png           # YOLOv8-Seg Dish & Defect Detection PR Curves
│   └── fig6_gradcam_flow.png               # Grad-CAM Mathematical Gradient Backprop Workflow
└── README.md                               # This documentation and submission guide
```

---

## ⚡ How to Compile `main.tex`

### Option 1: On Overleaf (Recommended for Conference Submission)
1. Zip the entire `ieee_paper` folder (or upload `main.tex`, `references.bib`, `IEEEtran.cls`, and the `figures/` folder).
2. Set compiler to **pdfLaTeX** or **XeLaTeX**.
3. Overleaf will automatically link the bibliography and render the PDF without missing dependencies.

### Option 2: Local Compilation via Command Line (TeX Live / MiKTeX)
```bash
cd ieee_paper
pdflatex main.tex
bibtex main
pdflatex main.tex
pdflatex main.tex
```

---

## 📊 Key Highlights & Novelties of the Paper

1. **Resolves the Mixed-Food Contamination Dilemma:**  
   Single-stage classifiers fail on composite plates (e.g., Indian thali) by issuing a blanket "Rotten" verdict when a single vegetable is spoiled. FoodSense-AI decouples Stage 1 instance segmentation (YOLOv8-Seg) from Stage 2 fine-grained residual classification (ResNet50), mathematically proven via **Proposition 1 (Receptive Field Disentanglement)**.
2. **Empirical Benchmarks:**  
   - Freshness Classification Top-1 Accuracy: **99.63%** (ResNet50), outperforming EfficientNetV2-S (97.96%) and ViT-Tiny (96.67%).
   - Defect Region Localization mAP@50: **90.82%**; Egg Instance mAP@50: **99.50%**.
   - End-to-End Latency: **106.2 ms** (CPU), well under the real-time budget of 140 ms.
3. **Transparent Explainability (Grad-CAM):**  
   Produces high-contrast gradient activation heatmaps pinpointing epicuticular fungal hyphae and soft-rot necrotic margins.
4. **Clinical Nutrition Integration:**  
   Links visual detection to the 2017 Indian Food Composition Tables (IFCT) using RapidFuzz Levenshtein matching and computes the composite **Food Quality Index (FAQI)** aligned with FSSAI and WHO dietary guidelines.
