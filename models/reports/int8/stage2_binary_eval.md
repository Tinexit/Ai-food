# Binary Stage 2 ONNX — calibration and evaluation

- Model: `models\weights\stage2_freshness_int8.onnx`
- Data: `datasets\processed\stage2_crops\val`
- Images: **820**
- TTA: **False**
- Fitted temperature: **0.5750**

| Metric | Uncalibrated (T=1) | Calibrated |
| :--- | :---: | :---: |
| Accuracy | 0.9439 | 0.9439 |
| Macro F1 | 0.9439 | 0.9439 |
| NLL | 0.1805 | 0.1523 |
| ECE (10 bins) | 0.0585 | 0.0068 |

## Per class

| Class | Support | Precision | Recall | F1 |
| :--- | :---: | :---: | :---: | :---: |
| Fresh | 410 | 0.9573 | 0.9293 | 0.9431 |
| Rotten | 410 | 0.9313 | 0.9585 | 0.9447 |

## Honest note

The model was trained on isolated produce crops. This score does **not** prove performance on real phone photos of Indian thalis; run `models/evaluate_real_photos.py` on a labelled phone-photo set for that.
