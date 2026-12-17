# NutriLens Thali v2

API 2.2 adds a ten-class classifier for individual crops. Run the v1 training
steps below, then run `python models/train_thali.py`. Package `backend/thali.npz`
alongside both v1 artifacts. It uses frozen MobileNet features, reviewed
curd-like regions, plate annotations and single-dish training photos.
The detector considers two scales. A second search checks uncovered regions
for rice and flatbread. A light-block check supplements the paneer classifier.
No visual test establishes a dish's ingredients or dietary compatibility.

Run `python models/check_thalis.py --fetch` and then
`python models/check_thalis.py` from the repository root with the ML environment.
The script lists the filenames on Wikimedia Commons. Source pages, credits
and licenses are available at https://commons.wikimedia.org/wiki/File: followed
by each filename. Photos remain in ignored local data. No customer photos
were used. These 20 development photos informed tuning. Sixteen returned
multiple regions and four were rejected, including a plate with a false face
detection. This measures response coverage only. We observed papad mistaken
for roti, a missed paneer dish and confusion among gravies. A chicken curry
originally labeled paneer now remains unspecified.

On the same 12 annotated multi-item examples described below, 18 of 56
eligible broad-class regions matched at IoU ≥ 0.5, up from 13. Seven plates
had at least two matches, up from six. This comparison groups paneer curry
and dal under curry. It cannot establish accuracy for specific recipes.
Numbers from a development set are not estimates of accuracy on new phone photos.

The review screen shows a 100 g reference until the user changes a portion.
Rice, roti and curd use the existing USDA catalog. Plain paneer uses the
[Dairy Valley nutrition panel](https://www.tesco.com/shop/en-GB/products/390095103).
Dal, paneer curry, sabzi, salad, raita, chole, vegetable pulao and biryani
use illustrative ingredient weights in frontend/src/lib/nutrition.ts.
Unknown curry needs user selection. Unknown nutrients propagate to meal totals.

## Archived baseline — Indian Meals v1

The 2.1 inference service uses only local model weights for meal scans. The browser sends the photo through the existing application API. The inference service screens faces, fruit and non-food first. The separate freshness path is unchanged.

## Training and reproduction

Use Python 3.13, the backend test requirements, PyArrow, ONNX and CPU PyTorch. Run from the repository root. Keep the training photos outside Git.

1. Place the three original Parquet files from [Indian foods dataset](https://huggingface.co/datasets/bharat-raghunathan/indian-foods-dataset) (dataset card declares CC0) in `datasets/raw`. Keep their original names.
2. Put the 377 JPGs and matching TXT labels from [SohlHealth multi-dish dataset](https://huggingface.co/datasets/SohlHealth/sohl-multidish-yolo-dataset) (dataset card declares MIT) together in `datasets/sohl`. Keep the full filenames. Do not use the published numeric class list without checking the boxes. The order differs from the annotated crops. The four categories scored here use 2 for bread, 3 for curry, 10 for rice and 11 for salad. Labels include noise.
3. Use the MobileNetV2 and YuNet weights pinned in `backend/food_gate.py`. Run `python models/train_indian.py` and `python models/train_plates.py`. The first command caches logits alongside the Parquet files. Use fresh caches if the source or preprocessing changes. Rerunning training replaces the two generated backend weights.
4. Run `python models/eval_indian.py` and `python models/eval_indian.py --second`. These run local inference only. Include both `backend/indian.npz` and `backend/plates.onnx` in every inference deployment.

The ridge head uses centered, normalized MobileNetV2 outputs from 3,293 unique single-dish images plus 314 plate views. The plate head uses frozen MobileNetV2 layers and learns center positions, offsets, sizes and broad categories. The model averages original and flipped predictions and suppresses overlapping boxes. The original segmentation model remains available when neither new head can resolve a dish. No calibrated probabilities or weights are available from the new heads. The review screen keeps alternatives and serving sizes editable.

## Checks for the deployed weights

| Check | Earlier scanner | Version 2.1 |
| --- | ---: | ---: |
| First name correct, first 5 eligible photos per class | 0/75 | 59/75 |
| First name correct, next 5 per class | 0/75 | 57/75 |
| Broad category and box overlap of at least 0.5 IoU | 0/56 | 13/56 |
| Plates with at least two matched regions | 0/12 | 6/12 |

The baseline used the same quality checks and original six-class detector. Most names on the single-dish benchmark were outside its vocabulary. Missed and rejected photos count as misses. The isolated classifier ranked the correct dish first in 687 of 751 photos when restricted to the 15 known dishes. Full scanner results include screening, plate routing and abstentions.

Exact image duplicates are excluded by SHA-256 for single dishes. Visually similar pictures may remain. Plate filenames are grouped before the .rf. suffix so transformations stay in one split. Of 63 reserved variants, one per family was considered and 12 photos had two or more eligible boxes. Category and location must both match, with each reference box matched at most once. The first single-dish sample and plate checks informed threshold choices. Only the second single-dish sample was run separately after deployment. These are development measurements, not a population accuracy estimate. Side dishes, overlapping bowls and angled photos are particularly unreliable.

Live checks used three public dataset examples and two Commons photos, [Indian homemade thali](https://commons.wikimedia.org/wiki/File:Indian_homemade_thali.jpg) and [Thali with chapati and rice on leaf](https://commons.wikimedia.org/wiki/File:Thali_with_chapati_and_rice_on_leaf,_Hampi_2025.jpg). The production API returned multiple regions on both. No customer images were used for training.
