# Binary Stage 2 ONNX — calibration and evaluation

- Model: `models\weights\stage2_freshness.onnx`
- Data: `datasets\processed\stage2_crops\val`
- Images: **820**
- TTA: **False**
- Fitted temperature: **0.5300**

| Metric | Uncalibrated (T=1) | Calibrated |
| :--- | :---: | :---: |
| Accuracy | 0.9634 | 0.9634 |
| Macro F1 | 0.9634 | 0.9634 |
| NLL | 0.1540 | 0.1207 |
| ECE (10 bins) | 0.0661 | 0.0164 |

## Per class

| Class | Support | Precision | Recall | F1 |
| :--- | :---: | :---: | :---: | :---: |
| Fresh | 410 | 0.9589 | 0.9683 | 0.9636 |
| Rotten | 410 | 0.9680 | 0.9585 | 0.9632 |

## Honest note

The model was trained on isolated produce crops. This score does **not** prove performance on real phone photos of Indian thalis; run `models/evaluate_real_photos.py` on a labelled phone-photo set for that.
