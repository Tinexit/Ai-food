const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

function getBase64(filePath) {
  if (fs.existsSync(filePath)) {
    const ext = path.extname(filePath).replace('.', '');
    const data = fs.readFileSync(filePath).toString('base64');
    return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${data}`;
  }
  return '';
}

const headerLogoB64 = getBase64('C:/Users/Rachateshwar/.gemini/antigravity/brain/652a695b-fa8f-49df-8e53-893559172a5c/template_media/ppt/media/image2.png');
const cmResnetB64 = getBase64('D:/intership/AI-food/models/reports/confusion_matrix_resnet50.png');
const ssLandingB64 = getBase64('D:/intership/AI-food/models/reports/screenshots/01_homepage_upload.png');
const ssResultsB64 = getBase64('D:/intership/AI-food/models/reports/screenshots/03_results_fresh_apple.png');
const ssGradcamB64 = getBase64('D:/intership/AI-food/models/reports/screenshots/04_gradcam_active_view.png');

const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>FoodSense AI - Phase II Project Review</title>
  <style>
    @page {
      size: 10in 5.625in;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: 'Times New Roman', Times, serif;
      background-color: #f1f5f9;
      color: #1e293b;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .slide {
      width: 10in;
      height: 5.625in;
      position: relative;
      background: #ffffff;
      page-break-after: always;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .slide-header {
      width: 100%;
      height: 1.1in;
      padding: 0.15in 0.4in 0.05in 0.4in;
      display: flex;
      align-items: center;
      justify-content: space-between;
      position: relative;
    }
    .header-logo-img {
      height: 0.9in;
      object-fit: contain;
    }
    .slide-title-area {
      position: absolute;
      top: 0.22in;
      left: 0;
      right: 0;
      text-align: center;
      pointer-events: none;
    }
    .slide-title {
      font-family: 'Times New Roman', serif;
      font-size: 27pt;
      font-weight: bold;
      color: #c00000;
      letter-spacing: 0.5px;
    }
    .content-area {
      padding: 0.1in 0.55in 0.35in 0.55in;
      flex: 1;
      display: flex;
      flex-direction: column;
    }

    /* Common Card Styles */
    .card {
      background: #ffffff;
      border: 1.5px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px 14px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    }
    .card-title-red {
      font-size: 13pt;
      font-weight: bold;
      color: #c00000;
      margin-bottom: 8px;
      border-bottom: 1.5px solid #fecaca;
      padding-bottom: 4px;
    }
    .card-title-navy {
      font-size: 13pt;
      font-weight: bold;
      color: #000099;
      margin-bottom: 8px;
      border-bottom: 1.5px solid #bfdbfe;
      padding-bottom: 4px;
    }
    .card-title-blue {
      font-size: 13pt;
      font-weight: bold;
      color: #0070c0;
      margin-bottom: 8px;
      border-bottom: 1.5px solid #bae6fd;
      padding-bottom: 4px;
    }

    ul.clean-list {
      list-style-type: none;
    }
    ul.clean-list li {
      font-size: 9.8pt;
      line-height: 1.35;
      margin-bottom: 6px;
      color: #1e293b;
    }
    ul.clean-list li strong {
      color: #0f172a;
    }

    /* Slide 1 Layout */
    .slide-1-content {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      text-align: center;
      padding: 0.2in 0.8in;
    }
    .p-tag {
      font-size: 21pt;
      font-weight: bold;
      color: #c00000;
      margin-bottom: 2px;
    }
    .review-tag {
      font-size: 19pt;
      font-weight: bold;
      color: #c00000;
      margin-bottom: 12px;
    }
    .proj-title {
      font-family: 'Cambria', serif;
      font-size: 17pt;
      font-weight: bold;
      color: #990000;
      margin-bottom: 24px;
      padding: 6px 18px;
      background: #fff1f2;
      border: 1px solid #fecdd3;
      border-radius: 8px;
    }
    .meta-box {
      width: 100%;
      max-width: 8.5in;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 16px;
    }

    /* Slide 2 */
    .two-col-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 12px;
    }
    .pipeline-bar {
      background: #eef2f6;
      border: 1.5px solid #0070c0;
      border-radius: 10px;
      padding: 8px 12px;
      text-align: center;
    }
    .pipeline-flow {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin: 4px 0;
      font-size: 9.5pt;
      font-weight: bold;
    }
    .flow-step {
      background: #ffffff;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      color: #0f172a;
    }
    .flow-arrow {
      color: #c00000;
      font-weight: bold;
    }

    /* Tables */
    table.custom-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.8pt;
      background: #ffffff;
    }
    table.custom-table th {
      background-color: #c00000;
      color: #ffffff;
      font-weight: bold;
      padding: 6px 8px;
      text-align: left;
      border: 1px solid #b91c1c;
    }
    table.custom-table td {
      padding: 5px 8px;
      border: 1px solid #cbd5e1;
      color: #1e293b;
      vertical-align: middle;
    }
    table.custom-table tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .badge-completed {
      background: #dcfce7;
      color: #15803d;
      font-weight: bold;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 8.5pt;
      display: inline-block;
    }
    .badge-progress {
      background: #fef3c7;
      color: #b45309;
      font-weight: bold;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 8.5pt;
      display: inline-block;
    }

    /* Slide 5 Columns */
    .five-col-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 10px;
      height: 100%;
    }
    .stage-card {
      background: #ffffff;
      border-radius: 10px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
    }
    .stage-title {
      font-size: 9.8pt;
      font-weight: bold;
      text-align: center;
      padding-bottom: 4px;
      margin-bottom: 6px;
      border-bottom: 1.5px solid;
    }

    /* Slide 6 Modules */
    .modules-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      grid-template-rows: 1fr 1fr;
      gap: 12px;
      margin-bottom: 8px;
      height: 3.4in;
    }
    .module-card {
      background: #ffffff;
      border-radius: 10px;
      padding: 8px 10px;
      border: 1.5px solid;
    }

    /* Slide 7 Layout */
    .slide7-grid {
      display: grid;
      grid-template-columns: 1.05fr 0.95fr;
      gap: 14px;
      height: 100%;
    }
    .screenshots-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .ss-top {
      width: 100%;
      height: 1.85in;
      object-fit: cover;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
    }
    .ss-bottom-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      height: 1.85in;
    }
    .ss-sub {
      width: 100%;
      height: 1.85in;
      object-fit: cover;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
    }

    /* Slide 9 */
    .thankyou-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      text-align: center;
      padding: 0.4in;
    }
  </style>
</head>
<body>

  <!-- SLIDE 1 -->
  <div class="slide" id="slide-1">
    <div class="slide-header" style="height: 1.3in;">
      <img src="${headerLogoB64}" class="header-logo-img" style="height: 1.1in; width: 100%;" />
    </div>
    <div class="slide-1-content">
      <div class="p-tag">Internship Phase II</div>
      <div class="review-tag">Project Review</div>
      <div class="proj-title">“FoodSense AI – AI Food Quality & Nutrition Inspector”</div>
      
      <div class="meta-box">
        <p style="font-size: 10.5pt; font-weight: bold; color: #64748b; margin-bottom: 4px;">Submitted by Team Members:</p>
        <p style="font-size: 12.5pt; font-weight: bold; color: #1e293b; margin-bottom: 2px;">
          Rachateshwar (1RV24A1409) &nbsp;&nbsp;•&nbsp;&nbsp; Harish Appasab Savalagi (1RV24A1403)
        </p>
        <p style="font-size: 12.5pt; font-weight: bold; color: #1e293b; margin-bottom: 8px;">
          Bhimarao Arun Koli (1RV23A1400) &nbsp;&nbsp;•&nbsp;&nbsp; Sushanth NT (1RV23CY055)
        </p>
        <p style="font-size: 10.5pt; color: #64748b;">Under the Guidance of :</p>
        <p style="font-size: 13pt; font-weight: bold; color: #0070c0; margin-bottom: 2px;">Prof. Vanishree K, Assistant Professor</p>
        <p style="font-size: 10.5pt; color: #334155;">Center for Computer Vision Research (CCVR) | Dept. of AI & ML, RVCE</p>
      </div>
    </div>
  </div>

  <!-- SLIDE 2 -->
  <div class="slide" id="slide-2">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">Introduction</div>
      </div>
    </div>
    <div class="content-area">
      <div class="two-col-grid">
        <div class="card" style="border-color: #fca5a5;">
          <div class="card-title-red">Problem Statement & Limitations</div>
          <ul class="clean-list">
            <li><strong>• Subjective Manual Sorting:</strong> Visual inspection in supply chains, wholesale mandis, and canteens is slow, non-standardized, and prone to inspector fatigue.</li>
            <li><strong>• Fragmented Task Silos:</strong> Conventional systems evaluate fruit identification and defect detection separately, failing to yield holistic quality decisions.</li>
            <li><strong>• Hidden Nutritional Degradation:</strong> Visual grading alone ignores internal micronutrient density, spoilage indicators, and dietary safety boundaries.</li>
            <li><strong>• Black-Box Predictions:</strong> Standard deep neural networks fail to provide visual accountability or defect evidence to consumers and inspectors.</li>
          </ul>
        </div>

        <div class="card" style="border-color: #93c5fd;">
          <div class="card-title-navy">Proposed Solution: FoodSense AI</div>
          <ul class="clean-list">
            <li><strong>• Multi-Produce Freshness Engine:</strong> Deep transfer learning (ResNet50 / EfficientNet / ViT) for 6-class produce freshness classification.</li>
            <li><strong>• YOLOv8 Defect Localization:</strong> Spatial bounding-box detection localizing physical surface blemishes, cuts, bruising, and fungal mold.</li>
            <li><strong>• Grad-CAM Explainable AI:</strong> Gradient activation heatmaps reveal the exact surface regions driving the model's quality prediction.</li>
            <li><strong>• IFCT Nutrition & FSSAI Risk:</strong> Zero-null Indian Food Composition reference database; automated alerts for excess sodium, sugar, and fat.</li>
          </ul>
        </div>
      </div>

      <div class="pipeline-bar">
        <p style="font-size: 10.5pt; font-weight: bold; color: #0070c0; margin-bottom: 4px;">End-to-End System Processing Pipeline:</p>
        <div class="pipeline-flow">
          <div class="flow-step">Produce Image Input</div>
          <div class="flow-arrow">➔</div>
          <div class="flow-step">Preprocessing (224x224)</div>
          <div class="flow-arrow">➔</div>
          <div class="flow-step">ResNet50 Classification</div>
          <div class="flow-arrow">➔</div>
          <div class="flow-step">YOLOv8 Defect Boxes</div>
          <div class="flow-arrow">➔</div>
          <div class="flow-step">Grad-CAM Heatmap</div>
          <div class="flow-arrow">➔</div>
          <div class="flow-step">IFCT Nutrition & FSSAI Rules</div>
          <div class="flow-arrow">➔</div>
          <div class="flow-step">0-100 Quality Dashboard</div>
        </div>
        <p style="font-size: 8.5pt; font-style: italic; color: #64748b; margin-top: 4px;">Scope Boundary: Observable visual quality inspection; non-destructive visual audit, not a chemical food safety certification.</p>
      </div>
    </div>
  </div>

  <!-- SLIDE 3 -->
  <div class="slide" id="slide-3">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">Research Gap & Base Paper</div>
      </div>
    </div>
    <div class="content-area">
      <div class="two-col-grid" style="grid-template-columns: 1.15fr 0.85fr; height: 100%;">
        <div class="card" style="border-color: #fca5a5;">
          <div class="card-title-red">A. Research Gaps & FoodSense AI Contributions</div>
          <ul class="clean-list" style="font-size: 9.2pt;">
            <li style="margin-bottom: 8px;">
              <strong>1. Coarse Binary Freshness Labels:</strong><br/>
              <span style="color: #64748b;">• Literature:</span> Prior studies classify produce simply as Fresh/Rotten or single-crop ripeness.<br/>
              <span style="color: #000099; font-weight: bold;">• FoodSense AI:</span> Granular multi-class freshness combined with a calibrated 0–100 quality scoring engine.
            </li>
            <li style="margin-bottom: 8px;">
              <strong>2. Siloed Vision Tasks:</strong><br/>
              <span style="color: #64748b;">• Literature:</span> Classification, defect detection, and quality scoring are addressed as disjoint problems.<br/>
              <span style="color: #000099; font-weight: bold;">• FoodSense AI:</span> Fused pipeline combining ResNet50 classification + YOLOv8 defect bounding boxes.
            </li>
            <li style="margin-bottom: 8px;">
              <strong>3. Lack of Visual Explainability:</strong><br/>
              <span style="color: #64748b;">• Literature:</span> Opaque CNN predictions provide no visual justification for rejected food.<br/>
              <span style="color: #000099; font-weight: bold;">• FoodSense AI:</span> Layer-hooked Grad-CAM heatmaps highlighting exact spatial degradation cues.
            </li>
            <li>
              <strong>4. Omission of Nutritional & Health Standards:</strong><br/>
              <span style="color: #64748b;">• Literature:</span> Computer vision grading completely overlooks dietary value and health thresholds.<br/>
              <span style="color: #000099; font-weight: bold;">• FoodSense AI:</span> Indian Food Composition Tables (IFCT) + automated FSSAI/WHO dietary risk warnings.
            </li>
          </ul>
        </div>

        <div class="card" style="border-color: #93c5fd;">
          <div class="card-title-blue">B. Base Research Paper</div>
          <div style="font-size: 9pt; line-height: 1.38; color: #1e293b;">
            <p style="margin-bottom: 6px;"><strong>Title:</strong> <span style="color: #990000; font-weight: bold;">Fruit ripeness identification using YOLOv8 model</span></p>
            <p style="margin-bottom: 6px;"><strong>Authors:</strong> B. Xiao, M. Nguyen, and W. Q. Yan</p>
            <p style="margin-bottom: 6px;"><strong>Journal & Year:</strong> <em>Multimedia Tools and Applications</em> (Springer), Vol. 83, pp. 28039–28056, 2024</p>
            <p style="margin-bottom: 6px;"><strong>Model / Method:</strong> YOLOv8 deep neural network for one-stage produce localization and maturity classification.</p>
            <p style="margin-bottom: 6px;"><strong>Main Contribution:</strong> Proved that single-stage CNN architectures achieve superior mAP and real-time efficiency for produce state detection under variable illumination.</p>
            <p style="margin-bottom: 6px;"><strong>Why It Supports FoodSense AI:</strong> Directly validates our choice of YOLOv8 for defect region localization; FoodSense AI extends Xiao et al. by integrating comparative ResNet50/ViT classification, Grad-CAM interpretability, and full-stack IFCT nutrition delivery.</p>
            <p style="font-size: 8.5pt; color: #64748b; margin-top: 6px;"><strong>Complementary Reference:</strong> L. G. Fahad et al., 'Fruits & Veg Freshness Categorization,' CMC 2022.</p>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- SLIDE 4 -->
  <div class="slide" id="slide-4">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">Objectives Revisited</div>
      </div>
    </div>
    <div class="content-area">
      <table class="custom-table">
        <thead>
          <tr>
            <th style="width: 5%; text-align: center;">#</th>
            <th style="width: 25%;">Phase I Objective</th>
            <th style="width: 55%;">Phase II Deliverables & Implementation Evidence</th>
            <th style="width: 15%; text-align: center;">Phase II Status</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="text-align: center; font-weight: bold;">O1</td>
            <td><strong>Food Image Dataset Preparation</strong></td>
            <td>Standardized 3,600+ produce dataset across 6 classes (2,520 train / 540 val / 540 locked test split); automated Kaggle acquisition pipelines.</td>
            <td style="text-align: center;"><span class="badge-completed">COMPLETED</span></td>
          </tr>
          <tr>
            <td style="text-align: center; font-weight: bold;">O2</td>
            <td><strong>Freshness Classification & Benchmarking</strong></td>
            <td>Trained & benchmarked ResNet50, EfficientNet-B0, and ViT-Tiny under identical splits. ResNet50 achieved 99.63% test accuracy (champion model).</td>
            <td style="text-align: center;"><span class="badge-completed">COMPLETED</span></td>
          </tr>
          <tr>
            <td style="text-align: center; font-weight: bold;">O3</td>
            <td><strong>Visible Defect Region Localization</strong></td>
            <td>Trained YOLOv8n for defect bounding boxes (mAP@50: 90.82%, Precision: 87.00%, Recall: 82.41%) on dedicated defect_region annotations.</td>
            <td style="text-align: center;"><span class="badge-completed">COMPLETED</span></td>
          </tr>
          <tr>
            <td style="text-align: center; font-weight: bold;">O4</td>
            <td><strong>Grad-CAM Explainable AI</strong></td>
            <td>Implemented layer hook in inference engine generating Jet colormap overlays highlighting genuine physical spoilage areas.</td>
            <td style="text-align: center;"><span class="badge-completed">COMPLETED</span></td>
          </tr>
          <tr>
            <td style="text-align: center; font-weight: bold;">O5</td>
            <td><strong>Nutrition Database & Health Scoring</strong></td>
            <td>Integrated 23+ zero-null IFCT records with RapidFuzz fuzzy matching; built automated FSSAI/WHO dietary risk rule engine.</td>
            <td style="text-align: center;"><span class="badge-completed">COMPLETED</span></td>
          </tr>
          <tr>
            <td style="text-align: center; font-weight: bold;">O6</td>
            <td><strong>Full-Stack Web Interface & API</strong></td>
            <td>Built production FastAPI backend (/api/predict) and responsive Next.js 14 frontend with live WebRTC camera capture & English/Hindi toggle.</td>
            <td style="text-align: center;"><span class="badge-completed">COMPLETED</span></td>
          </tr>
          <tr>
            <td style="text-align: center; font-weight: bold;">O7</td>
            <td><strong>External Mobile Generalization</strong></td>
            <td>Tested live camera captures and arbitrary smartphone images; cross-domain illumination robustness testing and ONNX mobile runtime underway.</td>
            <td style="text-align: center;"><span class="badge-progress">IN PROGRESS</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <!-- SLIDE 5 -->
  <div class="slide" id="slide-5">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">Methodology</div>
      </div>
    </div>
    <div class="content-area">
      <div class="five-col-grid">
        <div class="stage-card" style="border: 1.5px solid #c00000;">
          <div class="stage-title" style="color: #c00000; border-color: #fca5a5;">Stage 1: Data Pipeline</div>
          <ul class="clean-list" style="font-size: 8.5pt;">
            <li><strong>• Acquisition:</strong> Multi-source Kaggle produce datasets (Fruits/Vegetables Quality).</li>
            <li><strong>• Taxonomy:</strong> Standardization into unified class_mapping.json.</li>
            <li><strong>• Split:</strong> Locked 70% Train, 15% Val, 15% Test (3,600 images).</li>
            <li><strong>• Augment:</strong> RandomResizedCrop(224), ColorJitter, RandomRotation(15°).</li>
          </ul>
        </div>

        <div class="stage-card" style="border: 1.5px solid #000099;">
          <div class="stage-title" style="color: #000099; border-color: #bfdbfe;">Stage 2: Model Training</div>
          <ul class="clean-list" style="font-size: 8.5pt;">
            <li><strong>• Backbones:</strong> ResNet50, EfficientNet-B0, ViT-Tiny (timm).</li>
            <li><strong>• Transfer:</strong> ImageNet-1k pre-trained feature weights.</li>
            <li><strong>• Optimizer:</strong> AdamW, Cosine Annealing, Label Smoothing (0.1).</li>
            <li><strong>• Metrics:</strong> Test Accuracy, Macro-F1, Confusion Matrix.</li>
          </ul>
        </div>

        <div class="stage-card" style="border: 1.5px solid #0070c0;">
          <div class="stage-title" style="color: #0070c0; border-color: #bae6fd;">Stage 3: Defect Detect</div>
          <ul class="clean-list" style="font-size: 8.5pt;">
            <li><strong>• Architecture:</strong> Ultralytics YOLOv8n single-stage detector.</li>
            <li><strong>• Targets:</strong> Bounding boxes for defect_region surface cuts/bruises.</li>
            <li><strong>• Performance:</strong> mAP@50: 90.82%, Precision: 87.0%, Recall: 82.4%.</li>
            <li><strong>• Severity:</strong> Spatial area ratio calculation for scoring penalty.</li>
          </ul>
        </div>

        <div class="stage-card" style="border: 1.5px solid #990000;">
          <div class="stage-title" style="color: #990000; border-color: #fecdd3;">Stage 4: Explainability</div>
          <ul class="clean-list" style="font-size: 8.5pt;">
            <li><strong>• Method:</strong> Gradient-weighted Class Activation Mapping (Grad-CAM).</li>
            <li><strong>• Layer Hook:</strong> Target final convolutional/feature norm layer.</li>
            <li><strong>• Heatmap:</strong> ReLU gradient backprop, normalized Jet colormap overlay.</li>
            <li><strong>• Transparency:</strong> Interactive raw vs heatmap toggle in UI.</li>
          </ul>
        </div>

        <div class="stage-card" style="border: 1.5px solid #10955d;">
          <div class="stage-title" style="color: #10955d; border-color: #bbf7d0;">Stage 5: Nutrition & UI</div>
          <ul class="clean-list" style="font-size: 8.5pt;">
            <li><strong>• Database:</strong> Indian Food Composition Tables (IFCT 2017).</li>
            <li><strong>• Entity Match:</strong> RapidFuzz fuzzy lookup for produce & dishes.</li>
            <li><strong>• Safety Rules:</strong> FSSAI & WHO sodium, sugar, fat warnings.</li>
            <li><strong>• Full-Stack:</strong> FastAPI REST API + Next.js 14 bilingual UI.</li>
          </ul>
        </div>
      </div>
    </div>
  </div>

  <!-- SLIDE 6 -->
  <div class="slide" id="slide-6">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">Project Work</div>
      </div>
    </div>
    <div class="content-area">
      <div class="modules-grid">
        <div class="module-card" style="border-color: #c00000;">
          <p style="font-size: 10pt; font-weight: bold; color: #c00000; margin-bottom: 4px;">MODULE 1: Dataset & Taxonomy</p>
          <ul class="clean-list" style="font-size: 8.3pt;">
            <li>• Curated 3,600 produce images (6 classes)</li>
            <li>• Standardized taxonomy: class_mapping.json</li>
            <li>• Zero-null IFCT nutrition reference table (23+ items)</li>
            <li>• Automated Kaggle dataset ingestion scripts</li>
          </ul>
        </div>

        <div class="module-card" style="border-color: #000099;">
          <p style="font-size: 10pt; font-weight: bold; color: #000099; margin-bottom: 4px;">MODULE 2: Deep Classifier Engine</p>
          <ul class="clean-list" style="font-size: 8.3pt;">
            <li>• Champion Architecture: ResNet50 (Transfer)</li>
            <li>• Trained models: EfficientNet-B0 & ViT-Tiny</li>
            <li>• Test Accuracy: 99.63% | Macro-F1: 0.9963</li>
            <li>• Softmax confidence & fresh/rotten status</li>
          </ul>
        </div>

        <div class="module-card" style="border-color: #0070c0;">
          <p style="font-size: 10pt; font-weight: bold; color: #0070c0; margin-bottom: 4px;">MODULE 3: YOLO Defect Detector</p>
          <ul class="clean-list" style="font-size: 8.3pt;">
            <li>• Ultralytics YOLOv8n object detection backbone</li>
            <li>• Trained for defect_region bounding boxes</li>
            <li>• mAP@50: 90.82% | Precision: 87.0%</li>
            <li>• Detects surface cuts, bruises, mold, & spots</li>
          </ul>
        </div>

        <div class="module-card" style="border-color: #990000;">
          <p style="font-size: 10pt; font-weight: bold; color: #990000; margin-bottom: 4px;">MODULE 4: Explainable AI (Grad-CAM)</p>
          <ul class="clean-list" style="font-size: 8.3pt;">
            <li>• Feature layer gradient backpropagation</li>
            <li>• Generates 224x224 activation heatmaps</li>
            <li>• Jet colormap visual overlay on original image</li>
            <li>• Interactive toggle between raw image & heatmap</li>
          </ul>
        </div>

        <div class="module-card" style="border-color: #10955d;">
          <p style="font-size: 10pt; font-weight: bold; color: #10955d; margin-bottom: 4px;">MODULE 5: Nutrition & Health Rules</p>
          <ul class="clean-list" style="font-size: 8.3pt;">
            <li>• RapidFuzz fuzzy extraction against IFCT</li>
            <li>• Extracts Calories, Carbs, Protein, Fat, Fiber</li>
            <li>• FSSAI & WHO dietary compliance threshold flags</li>
            <li>• Calibrated 0-100 Quality Score & Health Score</li>
          </ul>
        </div>

        <div class="module-card" style="border-color: #6d28d9;">
          <p style="font-size: 10pt; font-weight: bold; color: #6d28d9; margin-bottom: 4px;">MODULE 6: Full-Stack Web App</p>
          <ul class="clean-list" style="font-size: 8.3pt;">
            <li>• Stateless FastAPI asynchronous REST backend</li>
            <li>• Next.js 14 frontend with Motion Primitives</li>
            <li>• Live WebRTC camera capture modal</li>
            <li>• Full English and Hindi (हिन्दी) bilingual UI</li>
          </ul>
        </div>
      </div>

      <div style="background: #eef2f6; border: 1.5px solid #0070c0; border-radius: 8px; padding: 6px 12px; text-align: center; font-size: 8.5pt;">
        <strong>System Data Flow:</strong> Client Upload / Camera ➔ FastAPI (/api/predict) ➔ InferenceService (ResNet50 + YOLO + Grad-CAM) ➔ NutritionService (IFCT) ➔ HealthRiskService ➔ Next.js UI
      </div>
    </div>
  </div>

  <!-- SLIDE 7 -->
  <div class="slide" id="slide-7">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">Implementation & Results</div>
      </div>
    </div>
    <div class="content-area">
      <div class="slide7-grid">
        <!-- Left: Metrics -->
        <div class="card" style="border-color: #fca5a5; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <p style="font-size: 10pt; font-weight: bold; color: #c00000; margin-bottom: 6px;">Real Model Evaluation Metrics (Locked Test Set: 540 Images)</p>
            <table class="custom-table" style="font-size: 8pt; margin-bottom: 8px;">
              <thead>
                <tr>
                  <th>Architecture</th>
                  <th style="text-align: center;">Test Acc</th>
                  <th style="text-align: center;">Macro F1</th>
                  <th style="text-align: center;">Precision</th>
                  <th style="text-align: center;">Recall</th>
                </tr>
              </thead>
              <tbody>
                <tr style="background: #ecfdf5; font-weight: bold; color: #15803d;">
                  <td>ResNet50 (Champion)</td>
                  <td style="text-align: center;">99.63%</td>
                  <td style="text-align: center;">0.9963</td>
                  <td style="text-align: center;">0.9963</td>
                  <td style="text-align: center;">0.9963</td>
                </tr>
                <tr>
                  <td>EfficientNet-B0</td>
                  <td style="text-align: center;">97.96%</td>
                  <td style="text-align: center;">0.9796</td>
                  <td style="text-align: center;">0.9800</td>
                  <td style="text-align: center;">0.9796</td>
                </tr>
                <tr>
                  <td>ViT-Tiny</td>
                  <td style="text-align: center;">96.67%</td>
                  <td style="text-align: center;">0.9669</td>
                  <td style="text-align: center;">0.9683</td>
                  <td style="text-align: center;">0.9667</td>
                </tr>
              </tbody>
            </table>

            <p style="font-size: 9pt; font-weight: bold; color: #000099; margin-bottom: 4px;">YOLOv8n Defect Detection Results (Epoch 4):</p>
            <table class="custom-table" style="font-size: 8pt; margin-bottom: 8px;">
              <thead>
                <tr style="background-color: #000099;">
                  <th style="text-align: center; background-color: #000099;">mAP@50</th>
                  <th style="text-align: center; background-color: #000099;">mAP@50-95</th>
                  <th style="text-align: center; background-color: #000099;">Precision</th>
                  <th style="text-align: center; background-color: #000099;">Recall</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="text-align: center; font-weight: bold;">90.82%</td>
                  <td style="text-align: center; font-weight: bold;">58.04%</td>
                  <td style="text-align: center; font-weight: bold;">87.00%</td>
                  <td style="text-align: center; font-weight: bold;">82.41%</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style="text-align: center;">
            <p style="font-size: 8pt; font-weight: bold; color: #64748b; margin-bottom: 2px;">ResNet50 Confusion Matrix (Test Split)</p>
            <img src="${cmResnetB64}" style="width: 82%; height: 1.45in; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 6px;" />
          </div>
        </div>

        <!-- Right: Real App Screenshots -->
        <div class="card" style="border-color: #93c5fd; padding: 10px;">
          <p style="font-size: 10pt; font-weight: bold; color: #0070c0; margin-bottom: 6px;">FoodSense AI Live Application Captures</p>
          <div class="screenshots-col">
            <img src="${ssResultsB64}" class="ss-top" />
            <div class="ss-bottom-row">
              <img src="${ssGradcamB64}" class="ss-sub" />
              <img src="${ssLandingB64}" class="ss-sub" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- SLIDE 8 -->
  <div class="slide" id="slide-8">
    <div class="slide-header">
      <img src="${headerLogoB64}" class="header-logo-img" />
      <div class="slide-title-area">
        <div class="slide-title">References</div>
      </div>
    </div>
    <div class="content-area">
      <div class="card" style="border-color: #e2e8f0; height: 100%; padding: 10px 14px;">
        <ol style="margin-left: 18px; font-size: 8.8pt; line-height: 1.35; color: #1e293b;">
          <li style="margin-bottom: 4px;"><strong>B. Xiao, M. Nguyen, and W. Q. Yan</strong>, “Fruit ripeness identification using YOLOv8 model,” <em>Multimedia Tools and Applications</em>, vol. 83, pp. 28039–28056, 2024.</li>
          <li style="margin-bottom: 4px;"><strong>B. Xiao, M. Nguyen, and W. Q. Yan</strong>, “Apple ripeness identification from digital images using transformers,” <em>Multimedia Tools and Applications</em>, vol. 83, pp. 7811–7825, 2024.</li>
          <li style="margin-bottom: 4px;"><strong>L. G. Fahad, et al.</strong>, “Fruits and Vegetables Freshness Categorization Using Deep Learning,” <em>Computers, Materials & Continua</em>, vol. 71, no. 3, pp. 5083–5098, 2022.</li>
          <li style="margin-bottom: 4px;"><strong>E. Tapia-Mendez, et al.</strong>, “Deep Learning-Based Method for Classification and Ripeness Assessment of Fruits and Vegetables,” <em>Applied Sciences</em>, vol. 13, no. 22, p. 12504, 2023.</li>
          <li style="margin-bottom: 4px;"><strong>K. He, X. Zhang, S. Ren, and J. Sun</strong>, “Deep Residual Learning for Image Recognition,” in <em>IEEE Conference on Computer Vision and Pattern Recognition (CVPR)</em>, 2016, pp. 770–778.</li>
          <li style="margin-bottom: 4px;"><strong>M. Tan and Q. V. Le</strong>, “EfficientNet: Rethinking Model Scaling for Convolutional Neural Networks,” in <em>Proc. 36th Int. Conf. on Machine Learning (ICML)</em>, 2019, pp. 6105–6114.</li>
          <li style="margin-bottom: 4px;"><strong>R. R. Selvaraju, et al.</strong>, “Grad-CAM: Visual Explanations from Deep Networks via Gradient-Based Localization,” in <em>IEEE Int. Conf. on Computer Vision (ICCV)</em>, 2017, pp. 618–626.</li>
          <li style="margin-bottom: 4px;"><strong>G. Jocher, et al.</strong>, “Ultralytics YOLOv8,” version 8.4, 2024. [Online]. Available: https://github.com/ultralytics/ultralytics.</li>
          <li style="margin-bottom: 4px;"><strong>ICMR - National Institute of Nutrition (NIN)</strong>, “Indian Food Composition Tables (IFCT),” Hyderabad, India: Indian Council of Medical Research, 2017.</li>
          <li><strong>Food Safety and Standards Authority of India (FSSAI)</strong>, “Guidance Document on Food Safety & Quality Parameters,” Ministry of Health and Family Welfare, Govt. of India, 2022.</li>
        </ol>
      </div>
    </div>
  </div>

  <!-- SLIDE 9 -->
  <div class="slide" id="slide-9">
    <div class="slide-header" style="height: 1.1in;">
      <img src="${headerLogoB64}" class="header-logo-img" style="height: 0.9in;" />
    </div>
    <div class="thankyou-box">
      <h1 style="font-size: 58pt; font-weight: bold; color: #c00000; margin-bottom: 12px;">Thank You</h1>
      <p style="font-family: 'Cambria', serif; font-size: 18pt; font-weight: bold; color: #1e293b; margin-bottom: 16px;">
        FoodSense AI – AI Food Quality & Nutrition Inspector
      </p>
      <p style="font-size: 14pt; font-weight: bold; color: #000099; margin-bottom: 4px;">
        Center for Computer Vision Research (CCVR)
      </p>
      <p style="font-size: 12.5pt; color: #334155; margin-bottom: 16px;">
        R.V. College of Engineering®, Bengaluru – 560059
      </p>
      <p style="font-size: 15pt; font-style: italic; font-weight: bold; color: #0070c0;">
        Questions & Discussion
      </p>
    </div>
  </div>

</body>
</html>
`;

const htmlFilePath = path.resolve(__dirname, 'slides.html');
fs.writeFileSync(htmlFilePath, htmlContent);
console.log('Saved slides.html');

async function render() {
  console.log('Launching browser to render PDF & slide images...');
  const browser = await puppeteer.launch({
    headless: 'new',
    defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 2 },
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();
  await page.goto('file:///' + htmlFilePath.replace(/\\\\/g, '/'), { waitUntil: 'networkidle0' });

  // 1. Generate PDF
  const pdfOutPath1 = 'D:/intership/FoodSense_AI_Phase_II_Project_Review.pdf';
  const pdfOutPath2 = path.resolve(__dirname, '../../FoodSense_AI_Phase_II_Project_Review.pdf');
  const pdfOutPath3 = 'C:/Users/Rachateshwar/.gemini/antigravity/brain/652a695b-fa8f-49df-8e53-893559172a5c/FoodSense_AI_Phase_II_Project_Review.pdf';

  console.log('Generating PDF...');
  await page.pdf({
    path: pdfOutPath1,
    width: '10in',
    height: '5.625in',
    printBackground: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 }
  });
  fs.copyFileSync(pdfOutPath1, pdfOutPath2);
  fs.copyFileSync(pdfOutPath1, pdfOutPath3);
  console.log(`PDF saved to: ${pdfOutPath1}`);
  console.log(`PDF copied to workspace: ${pdfOutPath2}`);
  console.log(`PDF copied to artifacts: ${pdfOutPath3}`);

  // 2. Generate individual slide screenshots
  const slidesDir = 'C:/Users/Rachateshwar/.gemini/antigravity/brain/652a695b-fa8f-49df-8e53-893559172a5c/rendered_slides';
  if (!fs.existsSync(slidesDir)) {
    fs.mkdirSync(slidesDir, { recursive: true });
  }

  for (let i = 1; i <= 9; i++) {
    const slideElem = await page.$(`#slide-${i}`);
    if (slideElem) {
      const slideImgPath = path.join(slidesDir, `slide_0${i}.png`);
      await slideElem.screenshot({ path: slideImgPath });
      console.log(`Rendered slide image: ${slideImgPath}`);
    }
  }

  await browser.close();
  console.log('PDF and slide images rendering completed successfully!');
}

render().catch(err => {
  console.error('Error rendering presentation:', err);
  process.exit(1);
});
