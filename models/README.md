# Model pipeline

Two-stage inference:

```
photo -> quality gates -> YOLO11s-seg / YOLOv8n-seg (Stage 1)
      -> per-item crops -> EfficientNetV2-S (Stage 2: freshness + produce)
      -> IFCT nutrition (RapidFuzz >= 80) -> FSSAI/WHO age-aware alerts
```

The API in `backend/` consumes ONNX only. The scripts here produce the
checkpoints, ONNX files and honest reports.

## Environment

```powershell
# From the repository root. Use Python 3.10–3.12 for best wheel coverage.
python -m venv .venv-train
.\.venv-train\Scripts\python.exe -m pip install -r models\requirements-train.txt
```

`models/requirements-train.txt` adds torch, torchvision, ultralytics, onnx,
onnxruntime and PyYAML. The backend venv stays lean (ONNX Runtime only).

## Stage 2 — 14-produce freshness + produce classifier

### 1. Prepare a grouped, leakage-safe manifest

Expected input (two common layouts are accepted):

```text
datasets/fruits-and-vegetables-quality/
  Apple/fresh/*.jpg
  Apple/rotten/*.jpg
  ...
datasets/food-freshness-dataset/
  fresh/banana/*.jpg
  rotten/banana/*.jpg
  ...
```

Folder names may also be `fresh_apple`, `apple_fresh`, `Fresh Apple`,
`rotten-banana`, etc. Supported produce names: apple, banana, orange, tomato,
potato, capsicum, carrot, cucumber, guava, pomegranate, jujube, bitter gourd,
mango, strawberry.

```powershell
python models\prepare_stage2_14produce.py `
  --root datasets\fruits-and-vegetables-quality `
  --root datasets\food-freshness-dataset `
  --output-dir datasets\processed\stage2_14produce
```

Outputs:

- `manifest.csv` — one row per image with `split,produce,quality,group`.
- `summary.json` — per-class/per-split counts, duplicate handling, warnings.

Splits are assigned **per source group**, not per image. Exact duplicate files
are detected and unioned before splitting. The script refuses to write a
manifest if a group appears in two splits. It also refuses to proceed when no
labelled images are found instead of fabricating a dataset.

Smoke test on data that exists in this checkout:

```powershell
python models\prepare_stage2_14produce.py `
  --root datasets\processed\classification_split `
  --output-dir datasets\processed\stage2_14produce_smoke `
  --overwrite
```

Verified result: 3,600 images, 3 produce types (apple/banana/orange),
420 train / 90 val / 90 test per class, leakage check passed. That is **not**
the full 14-produce dataset; the script warns about it.

### 2. Train EfficientNetV2-S (multi-task)

```powershell
python models\train_stage2_14produce.py `
  --manifest datasets\processed\stage2_14produce\manifest.csv `
  --epochs 25 --batch-size 16 --device cpu --threads 4
```

- Backbone: `torchvision.models.efficientnet_v2_s` (ImageNet pretrained).
- Heads: freshness (2 classes) + produce (N classes), shared features.
- Augmentation: RandomResizedCrop, flips, ColorJitter, RandAugment, RandomErasing.
- Class-weighted cross-entropy for both heads, label smoothing 0.05.
- Freeze the backbone for 2 epochs, then unfreeze the last 3 feature blocks.
- Model selection: validation freshness macro-F1 + 0.25 × produce accuracy.
- Temperature scaling is fitted **on validation only**; the test split is
  evaluated once at the end.
- Horizontal-flip TTA is on by default for the final val/test reports.
- Outputs: `models/weights/stage2_14produce_best.pt`,
  `models/reports/stage2_14produce_{val,test}.{json,md}`.

The script exits with a clear message if torch/torchvision are missing. It does
not silently train a smaller model or invent metrics.

### 3. Evaluate real phone photos

```powershell
python models\evaluate_real_photos.py --template real_photos.csv
# Fill image_path,expected_quality (Fresh/Rotten), optional expected_produce
python models\evaluate_real_photos.py `
  --manifest real_photos.csv `
  --model models\weights\stage2_14produce.onnx `
  --metadata models\weights\stage2_14produce_metadata.json `
  --threshold 0.65
```

The report includes:

- Accuracy with abstentions counted as errors, plus forced-choice accuracy.
- Per-class precision/recall/F1 and a confusion matrix with an **Uncertain**
  column.
- Coverage and selective accuracy at the threshold.
- NLL and 10-bin ECE (temperature applied).
- Per-row predictions so mistakes can be inspected.

Relative `image_path` values are resolved relative to the CSV file.

Verified command on the 24 bundled samples with the legacy binary artifact
(these are demo images, not phone photos):

```powershell
python models\evaluate_real_photos.py `
  --manifest <generated samples.csv> `
  --model models\weights\stage2_freshness.onnx
```

Result: forced-choice accuracy 0.7083, accuracy with abstentions 0.6667,
coverage 0.9167, macro F1 0.6846. Saved as
`models/reports/bundled_sample_stage2_eval.json`. This is the honest Stage 2
number for the bundled demo images; it is not a field benchmark.

### 4. Export the final ONNX

```powershell
python models\export_final_onnx.py `
  --checkpoint models\weights\stage2_14produce_best.pt `
  --output models\weights\stage2_14produce.onnx `
  --metadata models\weights\stage2_14produce_metadata.json `
  --report models\reports\stage2_14produce_test.json
```

The exporter rebuilds the exact architecture, exports a dynamic batch axis,
checks ONNX validity, compares PyTorch vs ONNX logits (`max_abs_diff` and top-1
agreement), checks batch sizes 1 and 4, and writes real SHA-256 hashes.

To activate it:

```powershell
$env:STAGE2_ONNX="stage2_14produce.onnx"
$env:METADATA_PATH="stage2_14produce_metadata.json"
```

The backend detects two-output models and uses the 2-class head for freshness,
the larger head for produce names, and `preprocessing: "resize shorter side to
256, center crop 224"` from metadata. The legacy single-output path remains the
default.

## Model selection and CPU budget

### Stage 1: YOLO11s-seg at 640, not another 320 px nano model

The active demo artifact is YOLOv8n-seg at 320 px. It is fast, but it already
fails the cases this project cares about: mask mAP@50 is 0.096 for roti, 0.003
for dal and 0.000 for rice on its validation split, and single produce is often
labelled "Mixed vegetable". A smaller/faster model would make that worse.

Recommendation: **YOLO11s-seg at 640 px**, trained on the merged Indian-food
sources with rare-class oversampling. It is heavier than the nano model, but
640 px is needed for small items and overlapping thali components, and the
YOLO11 segmentation head is a better accuracy/compute trade-off than a 320 px
nano model. This is a recommendation, not a measured win: the extra datasets
are absent here, so the retrained artifact and its latency were not produced.

### Stage 2: EfficientNetV2-S at 224

Recommendation: **EfficientNetV2-S**, the architecture of the only calibrated
artifact in this checkout.

- 96.34% accuracy / macro F1 on 820 isolated validation crops; ECE improved
  from 6.61% to 1.64% with T = 0.53 fitted on validation only.
- About 21.5M parameters, smaller than ResNet50 (~25.6M) and much smaller than
  ConvNeXt-S (~50M), with ONNX Runtime CPU inference that fits a batch of 8
  crops in roughly half a second on this machine.
- The ResNet50 99.63% figure in the old notes came from a 3-fruit / 6-class
  task and is not comparable. The ConvNeXt metadata was internally
  inconsistent. Neither is used as evidence here.
- No head-to-head training or latency benchmark of ResNet50/ConvNeXt was run
  in this environment, so no accuracy or speed comparison is claimed for them.

### Measured budget (24 bundled demo images)

```powershell
backend\.venv\Scripts\python.exe models\benchmark_latency.py --passes 2
```

| Component | Median | p95 |
| :--- | ---: | ---: |
| Stage 1 (YOLOv8n-seg 320, active demo) | 108 ms | 148 ms |
| Stage 2 (EfficientNetV2-S, up to 8 crops) | 534 ms | 671 ms |
| Full pipeline (no heatmap) | 666 ms | 924 ms |

`models/reports/latency_breakdown.json` holds the full measurement. Repeat
runs gave 0.60–0.72 s medians. The 150 ms target is not met by this two-stage
FP32 pipeline on CPU; getting there would require a smaller classifier/resolution
and would trade away accuracy. Dynamic INT8 was rejected after measuring it
~15× slower than FP32 on this CPU (3.2 s vs 0.22 s per batch of 4), despite
shrinking the model from 76.8 MB to 20.1 MB.

## Stage 1 — YOLO11s-seg at 640

```powershell
python models\train_stage1_yolo11.py `
  --data datasets\rasoi-dataset\data.yaml `
  --data datasets\indian-food-image-dataset\data.yaml `
  --epochs 100 --imgsz 640 --batch 16 --device 0
```

What the script does:

1. Loads every source YAML, builds a unified class map and remaps label indices.
2. Copies images/labels into `datasets/processed/stage1_yolo11_merged`.
3. Oversamples rare classes (default target = 50% of the largest class, max 4×).
4. Trains `yolo11s-seg.pt` with mosaic, mixup, copy-paste, HSV/geometric
   augmentation, cosine LR, AdamW and early stopping.
5. Validates box/mask mAP@50 and mAP@50-95, evaluates a test split if present.
6. Exports raw-output ONNX (no NMS; the backend applies class-agnostic NMS) at
   the selected image size.

Outputs:

- `models/weights/stage1_yolo11_best.pt`
- `models/weights/stage1_yolo11_seg.onnx`
- `models/weights/stage1_yolo11_metadata.json`
- `models/reports/stage1_yolo11_report.md`

Preview the merge without training (needs only PyYAML, not Ultralytics):

```powershell
python models\train_stage1_yolo11.py --dry-run
```

The dry run writes `models/reports/stage1_yolo11_dry_run.json` with the resolved
class list, per-split image counts, invalid-label counts and missing-label
counts. It does not write a merged dataset.

`--activate` backs up and replaces `stage1_seg.onnx` after a successful export.
Only use it after checking the report.

## Current artifacts vs. recommended artifacts

| Stage | Active artifact | Status | Recommended |
| :--- | :--- | :--- | :--- |
| Stage 1 | YOLOv8n-seg, 320 px, 6 classes | Works; weak on rice/dal/roti and single produce | YOLO11s-seg, 640 px, merged data |
| Stage 2 | EfficientNetV2-S, 224 px, binary Fresh/Rotten | 96.34% on 820 isolated val crops; 70.8% forced on 24 bundled demo images | Multi-task 14-produce + freshness |

## What is not verified here

- The full 14-produce source folders are **absent** from this checkout, so the
  new Stage 2 training and final ONNX export have not been executed.
- `torch`, `torchvision` and `ultralytics` are **not installed** in the backend
  venv, so training/Grad-CAM/export scripts were syntax-checked, not run.
- No labelled real-phone test set exists, so the project does not claim
  real-world accuracy. Use `evaluate_real_photos.py` with your own photos.
- The merged Stage 1 training has not been run against the extra Indian-food
  dataset because that dataset is not present here.
