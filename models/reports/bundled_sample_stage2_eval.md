# Real-phone Stage 2 evaluation

- Model: `stage2_freshness.onnx`
- Images: 24
- Temperature: 0.53 | Threshold: 0.65 | TTA: True

| Metric | Value |
| :--- | ---: |
| Accuracy (abstentions counted as errors) | 0.6667 |
| Forced-choice accuracy | 0.7083 |
| Macro F1 | 0.6846 |
| Coverage at threshold | 0.9167 |
| Selective accuracy | 0.7273 |
| NLL | 0.7428 |
| ECE (10 bins) | 0.1884 |

| Class | Support | Precision | Recall | F1 |
| :--- | ---: | ---: | ---: | ---: |
| Fresh | 12 | 0.7143 | 0.8333 | 0.7692 |
| Rotten | 12 | 0.7500 | 0.5000 | 0.6000 |

Confusion matrix (with Uncertain column): `[[10, 2, 0], [4, 6, 2], [0, 0, 0]]`

Abstentions are counted as errors in accuracy/recall, so a model cannot look better by refusing hard photos. Selective accuracy is reported separately on the covered subset.
