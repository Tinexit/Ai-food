"""Two-stage inference: YOLO segmentation -> freshness classifier -> explainability.

The backend uses ONNX Runtime for the main path. Real Grad-CAM is used when the
optional PyTorch checkpoint and torch are present; otherwise an ONNX occlusion
map is returned and clearly labelled.
"""

from __future__ import annotations

import ast
import json
import logging
import math
import time
from dataclasses import dataclass
from itertools import islice
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from PIL import Image

from config import Settings
from explain import Explainer, NoopExplainer, OcclusionExplainer
from image_utils import (
    assess_quality,
    encode_data_url,
    expand_box,
    letterbox,
    load_image,
    map_box_from_letterbox,
    mask_to_polygon,
    safe_crop,
)
from nutrition import (
    build_fssai_note,
    build_health_risks,
    localized_name,
    lookup_food,
    quality_grade,
    risks_for_language,
)
from schemas import (
    AgeGroup,
    HealthRisk,
    ImageQuality,
    InspectedItem,
    LanguageCode,
    NutritionData,
    PredictResponse,
)

LOGGER = logging.getLogger(__name__)

DISCLAIMER_EN = (
    "This is an AI screening tool, not medical advice. Visual freshness checks "
    "cannot detect invisible pathogens; when in doubt, throw the food out."
)
DISCLAIMER_HI = (
    "यह एक एआई स्क्रीनिंग टूल है, चिकित्सा सलाह नहीं। दिखने से न पकड़े जाने वाले "
    "रोगाणु इस जांच में नहीं आते; संदेह हो तो भोजन फेंक दें।"
)

STAGE1_LABELS_HI = {
    "rice": "चावल",
    "egg": "अंडा",
    "tomato": "टमाटर",
    "vegetable": "सब्ज़ी",
    "roti": "रोटी",
    "dal": "दाल",
    "food item": "खाद्य पदार्थ",
}


class PipelineError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        message_hi: str,
        *,
        status_code: int = 422,
        retryable: bool = True,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.message_hi = message_hi
        self.status_code = status_code
        self.retryable = retryable
        self.details = details or {}


@dataclass
class Detection:
    class_id: int
    label: str
    confidence: float
    bbox: list[float]
    polygon: list[list[float]]
    alternatives: tuple[str, ...] = ()


@dataclass
class Stage2Prediction:
    freshness_probs: np.ndarray
    produce_probs: np.ndarray | None
    produce_classes: list[str]
    mode: str


# ---------------------------------------------------------------------------
# ONNX helpers
# ---------------------------------------------------------------------------


def _session(path: Path, threads: int) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    options.intra_op_num_threads = max(1, threads)
    options.inter_op_num_threads = 1
    options.log_severity_level = 3
    return ort.InferenceSession(
        str(path), sess_options=options, providers=["CPUExecutionProvider"]
    )


def _softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits.astype(np.float64) / max(float(temperature), 1e-3)
    scaled -= scaled.max(axis=1, keepdims=True)
    exp = np.exp(scaled)
    return exp / exp.sum(axis=1, keepdims=True)


def _nms(boxes: np.ndarray, scores: np.ndarray, iou_threshold: float) -> list[int]:
    order = scores.argsort()[::-1]
    keep: list[int] = []
    while order.size:
        index = int(order[0])
        keep.append(index)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(boxes[index, 0], boxes[rest, 0])
        yy1 = np.maximum(boxes[index, 1], boxes[rest, 1])
        xx2 = np.minimum(boxes[index, 2], boxes[rest, 2])
        yy2 = np.minimum(boxes[index, 3], boxes[rest, 3])
        inter = np.clip(xx2 - xx1, 0, None) * np.clip(yy2 - yy1, 0, None)
        area_i = max(0.0, (boxes[index, 2] - boxes[index, 0])) * max(
            0.0, (boxes[index, 3] - boxes[index, 1])
        )
        area_r = np.clip(boxes[rest, 2] - boxes[rest, 0], 0, None) * np.clip(
            boxes[rest, 3] - boxes[rest, 1], 0, None
        )
        union = area_i + area_r - inter
        iou = np.where(union > 0, inter / union, 0.0)
        order = rest[iou <= iou_threshold]
    return keep


# ---------------------------------------------------------------------------
# Stage 1
# ---------------------------------------------------------------------------


class Stage1Segmenter:
    def __init__(self, path: Path, threads: int, conf: float, iou: float) -> None:
        self.session = _session(path, threads)
        self.input_name = self.session.get_inputs()[0].name
        self.conf = conf
        self.iou = iou
        self.input_size = int(self.session.get_inputs()[0].shape[2])
        self.names = self._read_names()
        self.num_classes = len(self.names)
        # Warm up so the first user request is not charged for allocation.
        self.session.run(None, {self.input_name: np.zeros((1, 3, self.input_size, self.input_size), dtype=np.float32)})

    def _read_names(self) -> list[str]:
        try:
            raw = None
            for prop in self.session.get_modelmeta().custom_metadata_map.items():
                if prop[0] == "names":
                    raw = prop[1]
                    break
            if raw:
                mapping = ast.literal_eval(raw)
                if isinstance(mapping, dict):
                    return [str(mapping[i]) for i in sorted(mapping)]
        except Exception as exc:  # noqa: BLE001
            LOGGER.warning("Could not read YOLO class names: %s", exc)
        return ["rice", "egg", "tomato", "vegetable", "roti", "dal"]

    def predict(self, image: Image.Image) -> list[Detection]:
        letterboxed = letterbox(image, self.input_size)
        array = np.asarray(letterboxed.image, dtype=np.float32) / 255.0
        tensor = array.transpose(2, 0, 1)[None, ...]
        outputs = self.session.run(None, {self.input_name: tensor})
        raw = outputs[0][0].transpose(1, 0)  # anchors x (4 + classes + 32)
        protos = outputs[1][0] if len(outputs) > 1 else None

        boxes_cxcywh = raw[:, :4]
        class_scores = raw[:, 4 : 4 + self.num_classes]
        if class_scores.size == 0:
            return []
        class_ids = class_scores.argmax(axis=1)
        confidences = class_scores.max(axis=1)
        keep = np.where(confidences >= self.conf)[0]
        if keep.size == 0:
            return []

        boxes = np.empty((keep.size, 4), dtype=np.float32)
        selected = raw[keep, :4]
        boxes[:, 0] = selected[:, 0] - selected[:, 2] / 2.0
        boxes[:, 1] = selected[:, 1] - selected[:, 3] / 2.0
        boxes[:, 2] = selected[:, 0] + selected[:, 2] / 2.0
        boxes[:, 3] = selected[:, 1] + selected[:, 3] / 2.0

        # Class-agnostic NMS: one apple should not appear simultaneously as
        # "vegetable", "tomato" and "roti". Food items rarely sit exactly on top
        # of each other in a top-down plate photo.
        final_indices = _nms(boxes, confidences[keep], self.iou)[:12]

        proto_h, proto_w = (protos.shape[1], protos.shape[2]) if protos is not None else (0, 0)
        mask_coeffs = raw[keep, 4 + self.num_classes :]
        detections: list[Detection] = []

        for idx in final_indices:
            box = boxes[idx]
            orig_box = map_box_from_letterbox(
                box.tolist(),
                letterboxed.ratio,
                letterboxed.pad_x,
                letterboxed.pad_y,
                image.width,
                image.height,
            )
            polygon: list[list[float]] = []
            if protos is not None and proto_h and proto_w and mask_coeffs.shape[1] > 0:
                try:
                    coeff = mask_coeffs[idx]
                    flat = coeff @ protos.reshape(protos.shape[0], -1)
                    mask = (1.0 / (1.0 + np.exp(-np.clip(flat, -30, 30)))).reshape(
                        proto_h, proto_w
                    )
                    x1 = max(0, int(math.floor(box[0] / self.input_size * proto_w)))
                    y1 = max(0, int(math.floor(box[1] / self.input_size * proto_h)))
                    x2 = min(proto_w, int(math.ceil(box[2] / self.input_size * proto_w)))
                    y2 = min(proto_h, int(math.ceil(box[3] / self.input_size * proto_h)))
                    if x2 > x1 and y2 > y1:
                        # Build the hull at native proto resolution (e.g. 20x30)
                        # and scale it up. Resizing the mask to the full crop
                        # first and hulling every pixel costs seconds.
                        crop_mask = mask[y1:y2, x1:x2]
                        local_points = mask_to_polygon(crop_mask.astype(np.float32))
                        scale_x = (orig_box[2] - orig_box[0]) / max(1, crop_mask.shape[1])
                        scale_y = (orig_box[3] - orig_box[1]) / max(1, crop_mask.shape[0])
                        polygon = [
                            [
                                round(orig_box[0] + point[0] * scale_x, 1),
                                round(orig_box[1] + point[1] * scale_y, 1),
                            ]
                            for point in local_points
                        ]
                except Exception as exc:  # noqa: BLE001
                    LOGGER.debug("Mask decode skipped: %s", exc)

            if not polygon:
                polygon = [
                    [orig_box[0], orig_box[1]],
                    [orig_box[2], orig_box[1]],
                    [orig_box[2], orig_box[3]],
                    [orig_box[0], orig_box[3]],
                ]

            detections.append(
                Detection(
                    class_id=int(class_ids[keep][idx]),
                    label=self.names[int(class_ids[keep][idx])],
                    confidence=float(confidences[keep][idx]),
                    bbox=orig_box,
                    polygon=polygon,
                    alternatives=tuple(
                        self.names[j] for j in class_scores[keep[idx]].argsort()[::-1][1:3]
                        if class_scores[keep[idx], j] >= 0.01
                    ),
                )
            )
        return detections


# ---------------------------------------------------------------------------
# Stage 2
# ---------------------------------------------------------------------------


class Stage2Classifier:
    def __init__(self, path: Path, threads: int, metadata: dict[str, Any]) -> None:
        self.session = _session(path, threads)
        self.input_name = self.session.get_inputs()[0].name
        self.input_size = int(self.session.get_inputs()[0].shape[2] or 224)
        self.outputs = self.session.get_outputs()
        self.metadata = metadata
        stage2_meta = metadata.get("stage2", {}) if isinstance(metadata, dict) else {}
        meta_classes = (
            stage2_meta.get("quality_classes")
            or metadata.get("quality_classes")
            or stage2_meta.get("classes")
            or metadata.get("classes")
            or []
        )
        meta_produce = (
            stage2_meta.get("produce_classes")
            or metadata.get("produce_classes")
            or []
        )
        preprocessing = str(metadata.get("preprocessing", "")).lower()
        self.preprocess_mode = (
            "center_crop" if "center crop" in preprocessing else "squash"
        )

        self.mode, self.freshness_classes, self.produce_classes = self._detect_mode(
            meta_classes, meta_produce
        )
        self.temperature = self._detect_temperature(stage2_meta, metadata)

        self.session.run(
            None,
            {
                self.input_name: np.zeros(
                    (1, 3, self.input_size, self.input_size), dtype=np.float32
                )
            },
        )
        LOGGER.info(
            "Stage 2 mode=%s freshness=%s produce=%s temperature=%s preprocess=%s",
            self.mode,
            self.freshness_classes,
            self.produce_classes,
            self.temperature,
            self.preprocess_mode,
        )

    def _detect_mode(
        self, meta_classes: list[str], meta_produce: list[str]
    ) -> tuple[str, list[str], list[str]]:
        shapes = [list(output.shape) for output in self.outputs]
        if len(self.outputs) >= 2:
            freshness_idx = 0
            produce_idx = 1
            if int(self.outputs[1].shape[-1] or 0) == 2:
                freshness_idx, produce_idx = 1, 0
            produce_count = int(self.outputs[produce_idx].shape[-1] or 0)
            freshness = ["Fresh", "Rotten"]
            if isinstance(meta_classes, list) and len(meta_classes) == 2:
                freshness = [str(item) for item in meta_classes]
            produce = [f"produce_{i}" for i in range(produce_count)]
            if isinstance(meta_produce, list) and len(meta_produce) == produce_count:
                produce = [str(item) for item in meta_produce]
            return "multitask", freshness, produce

        final_dim = int(self.outputs[0].shape[-1] or 0)
        if final_dim == 2:
            return "binary", ["Fresh", "Rotten"], []
        if final_dim and isinstance(meta_classes, list) and len(meta_classes) == final_dim:
            produce: list[str] = []
            for name in meta_classes:
                text = str(name).lower()
                produce.append(
                    text.replace("fresh_", "").replace("rotten_", "").replace("_fresh", "").replace("_rotten", "")
                )
            return "combined", ["Fresh", "Rotten"], sorted(set(produce))
        LOGGER.warning(
            "Unexpected Stage 2 output shape %s; falling back to binary mode", shapes
        )
        return "binary", ["Fresh", "Rotten"], []

    def _detect_temperature(
        self, stage2_meta: dict[str, Any], top_level: dict[str, Any]
    ) -> float | dict[str, float]:
        value = stage2_meta.get("temperature")
        if value is None:
            value = top_level.get("temperature")
        if isinstance(value, dict):
            return {
                "freshness": float(value.get("freshness", 1.0) or 1.0),
                "produce": float(value.get("produce", 1.0) or 1.0),
            }
        if value is not None:
            try:
                return float(value)
            except (TypeError, ValueError):
                pass
        return 1.0

    def _temperature_for(self, head: str) -> float:
        if isinstance(self.temperature, dict):
            return float(self.temperature.get(head, 1.0))
        return float(self.temperature)

    def _preprocess(self, images: list[Image.Image]) -> np.ndarray:
        batch = np.empty(
            (len(images), 3, self.input_size, self.input_size), dtype=np.float32
        )
        mean = np.asarray([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.asarray([0.229, 0.224, 0.225], dtype=np.float32)
        for index, image in enumerate(images):
            converted = image.convert("RGB")
            if self.preprocess_mode == "center_crop":
                width, height = converted.size
                scale = 256.0 / max(min(width, height), 1)
                resized = converted.resize(
                    (
                        max(self.input_size, round(width * scale)),
                        max(self.input_size, round(height * scale)),
                    ),
                    Image.Resampling.BICUBIC,
                )
                left = max((resized.width - self.input_size) // 2, 0)
                top = max((resized.height - self.input_size) // 2, 0)
                converted = resized.crop(
                    (left, top, left + self.input_size, top + self.input_size)
                )
            else:
                converted = converted.resize(
                    (self.input_size, self.input_size), Image.Resampling.BILINEAR
                )
            array = np.asarray(converted, dtype=np.float32) / 255.0
            array = (array - mean) / std
            batch[index] = array.transpose(2, 0, 1)
        return batch

    def _run(self, images: list[Image.Image]) -> tuple[np.ndarray, np.ndarray | None]:
        outputs = self.session.run(
            None, {self.input_name: self._preprocess(images)}
        )
        if self.mode == "binary":
            probs = _softmax(
                np.asarray(outputs[0]), self._temperature_for("freshness")
            )
            return probs, None
        if self.mode == "multitask":
            if int(outputs[1].shape[-1]) == 2:
                freshness_logits, produce_logits = outputs[1], outputs[0]
            else:
                freshness_logits, produce_logits = outputs[0], outputs[1]
            freshness = _softmax(
                np.asarray(freshness_logits), self._temperature_for("freshness")
            )
            produce = _softmax(
                np.asarray(produce_logits), self._temperature_for("produce")
            )
            return freshness, produce

        # Combined 28-class model: sum probabilities into freshness groups.
        probs = _softmax(np.asarray(outputs[0]), self._temperature_for("freshness"))
        freshness = np.zeros((probs.shape[0], 2), dtype=np.float64)
        produce_labels = sorted(set(self.produce_classes))
        produce = np.zeros((probs.shape[0], len(produce_labels)), dtype=np.float64)
        for index, name in enumerate(self.produce_classes):
            produce_index = produce_labels.index(name)
            produce[:, produce_index] += probs[:, index]
            if "rotten" in str(self.metadata.get("stage2", {}).get("classes", [])[index]).lower():
                freshness[:, 1] += probs[:, index]
            else:
                freshness[:, 0] += probs[:, index]
        return freshness, produce

    def predict_probs_for_images(self, images: list[Image.Image]) -> np.ndarray:
        freshness, _ = self._run(images)
        return freshness

    def predict(self, crops: list[Image.Image], tta: bool = False) -> Stage2Prediction:
        if not crops:
            empty = np.zeros((0, 2), dtype=np.float64)
            return Stage2Prediction(empty, None, self.produce_classes, self.mode)
        if not tta:
            freshness, produce = self._run(crops)
            return Stage2Prediction(
                freshness, produce, self.produce_classes, self.mode
            )

        flipped = [crop.transpose(Image.Transpose.FLIP_LEFT_RIGHT) for crop in crops]
        freshness_a, produce_a = self._run(crops)
        freshness_b, produce_b = self._run(flipped)
        freshness = (freshness_a + freshness_b) / 2.0
        produce = (
            (produce_a + produce_b) / 2.0
            if produce_a is not None and produce_b is not None
            else produce_a
        )
        return Stage2Prediction(freshness, produce, self.produce_classes, self.mode)


# ---------------------------------------------------------------------------
# Registry + pipeline
# ---------------------------------------------------------------------------


class ModelRegistry:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.stage1: Stage1Segmenter | None = None
        self.stage2: Stage2Classifier | None = None
        self.explainer: Explainer | NoopExplainer = NoopExplainer()
        self.metadata: dict[str, Any] = {}
        self.providers = ["CPUExecutionProvider"]
        self.stage2_mode = "unavailable"
        self._load()

    def _load(self) -> None:
        if self.settings.metadata_path.exists():
            try:
                self.metadata = json.loads(
                    self.settings.metadata_path.read_text(encoding="utf-8")
                )
            except Exception as exc:  # noqa: BLE001
                LOGGER.warning("Could not read model metadata: %s", exc)

        if self.settings.stage1_onnx.exists():
            try:
                self.stage1 = Stage1Segmenter(
                    self.settings.stage1_onnx,
                    self.settings.onnx_threads,
                    self.settings.stage1_conf,
                    self.settings.stage1_iou,
                )
                LOGGER.info("Stage 1 loaded from %s", self.settings.stage1_onnx)
            except Exception as exc:  # noqa: BLE001
                LOGGER.exception("Stage 1 failed to load: %s", exc)
        else:
            LOGGER.warning("Stage 1 ONNX missing: %s", self.settings.stage1_onnx)

        if self.settings.stage2_onnx.exists():
            try:
                self.stage2 = Stage2Classifier(
                    self.settings.stage2_onnx,
                    self.settings.onnx_threads,
                    self.metadata,
                )
                self.stage2_mode = self.stage2.mode
                LOGGER.info("Stage 2 loaded from %s", self.settings.stage2_onnx)
            except Exception as exc:  # noqa: BLE001
                LOGGER.exception("Stage 2 failed to load: %s", exc)
        else:
            LOGGER.warning("Stage 2 ONNX missing: %s", self.settings.stage2_onnx)

        if self.stage2 and self.settings.explain_mode != "none":
            try:
                if self.settings.explain_mode == "occlusion":
                    self.explainer = OcclusionExplainer(self.stage2)
                    LOGGER.info("Explainability ready: occlusion sensitivity")
                else:
                    candidate = Explainer(
                        self.settings.stage2_torch, self.stage2
                    )
                    if candidate.torch.available:
                        self.explainer = candidate
                        LOGGER.info("Explainability ready: real Grad-CAM")
                    else:
                        # Deliberate: do not silently pay ~1 s/item for an
                        # occlusion map. Ask for it with EXPLAIN_MODE=occlusion.
                        LOGGER.info(
                            "torch/checkpoint unavailable; no heatmap. "
                            "Set EXPLAIN_MODE=occlusion for the ONNX fallback."
                        )
            except Exception as exc:  # noqa: BLE001
                LOGGER.exception("Explainer failed to load: %s", exc)


class FoodInspectionPipeline:
    """Frozen research protocol for models/benchmark and spot checks only."""
    def __init__(self, registry: ModelRegistry) -> None:
        self.registry = registry
        self.settings = registry.settings

    def inspect(
        self,
        raw: bytes,
        lang: LanguageCode = "en",
        age_group: AgeGroup = "Adult",
    ) -> tuple[PredictResponse, Image.Image]:
        started = time.perf_counter()
        if not self.registry.stage2:
            raise PipelineError(
                "model_unavailable",
                "The freshness model is not available on the server. Try again later.",
                "सर्वर पर ताजगी मॉडल उपलब्ध नहीं है। बाद में पुनः प्रयास करें।",
                status_code=503,
                retryable=True,
            )

        image = load_image(raw, max_side=self.settings.max_image_side)
        quality = assess_quality(
            image,
            blur_reject=self.settings.blur_reject_threshold,
            blur_warn=self.settings.blur_warn_threshold,
            dark_reject=self.settings.dark_reject_threshold,
            bright_reject=self.settings.bright_reject_threshold,
        )
        if not quality.acceptable:
            raise self._quality_error(quality)

        detections = self.registry.stage1.predict(image) if self.registry.stage1 else []
        segmentation_fallback = False
        if not detections:
            segmentation_fallback = True
            box = expand_box(
                [0.04 * image.width, 0.04 * image.height, 0.96 * image.width, 0.96 * image.height],
                image.width,
                image.height,
                padding=0.0,
            )
            detections = [
                Detection(
                    class_id=-1,
                    label="food item",
                    confidence=1.0,
                    bbox=box,
                    polygon=[
                        [box[0], box[1]],
                        [box[2], box[1]],
                        [box[2], box[3]],
                        [box[0], box[3]],
                    ],
                )
            ]

        detections = sorted(
            detections, key=lambda item: item.confidence, reverse=True
        )[: self.settings.max_detections]
        crops = [safe_crop(image, detection.bbox) for detection in detections]
        prediction = self.registry.stage2.predict(
            crops, tta=self.settings.enable_tta
        )

        items: list[InspectedItem] = []
        best_confidence = 0.0
        for index, (detection, crop, fresh_probs) in enumerate(
            zip(detections, crops, prediction.freshness_probs, strict=False)
        ):
            fresh_probability = float(fresh_probs[0])
            rotten_probability = float(fresh_probs[1])
            is_fresh = fresh_probability >= rotten_probability
            confidence = max(fresh_probability, rotten_probability)
            best_confidence = max(best_confidence, confidence)

            quality_class = "Fresh" if is_fresh else "Rotten"
            is_uncertain = confidence < self.settings.uncertain_threshold
            if is_uncertain:
                quality_class = "Uncertain"

            label = detection.label
            label_source = "segmentation" if detection.class_id >= 0 else "fallback"
            produce_confidence = 0.0
            if prediction.produce_probs is not None and prediction.produce_classes:
                produce_index = int(prediction.produce_probs[index].argmax())
                produce_confidence = float(prediction.produce_probs[index, produce_index])
                candidate = prediction.produce_classes[produce_index]
                if (
                    produce_confidence >= 0.50
                    and candidate
                    and candidate not in {"other", "background", "unknown"}
                ):
                    label = candidate
                    label_source = "classifier"

            lookup = lookup_food(label)
            label_en = lookup.label_en if lookup.key else (
                label if label != "food item" else "Food item"
            )
            if lookup.key:
                label_hi = lookup.label_hi
            elif label in STAGE1_LABELS_HI:
                label_hi = STAGE1_LABELS_HI[label]
            else:
                label_hi = localized_name(None, label, "hi")

            nutrition = lookup.nutrition
            risks, health_score, status_en, status_hi = build_health_risks(
                nutrition, quality_class, confidence, age_group, lang  # type: ignore[arg-type]
            )

            quality_score = round(fresh_probability * 100.0, 1)
            grade = quality_grade(quality_class, quality_score)  # type: ignore[arg-type]

            if quality_class == "Fresh":
                explanation_en = (
                    "Surface colour and texture look consistent with fresh produce. "
                    "No visible mould or shrivelling detected."
                )
                explanation_hi = (
                    "रंग और बनावट ताज़ा भोजन जैसी दिख रही है। कोई दिखाई देने वाला "
                    "फफूंद या सिकुड़न नहीं मिली।"
                )
            elif quality_class == "Rotten":
                explanation_en = (
                    "The model found visual spoilage cues such as discolouration, "
                    "soft spots or surface damage. Discard this item."
                )
                explanation_hi = (
                    "मॉडल को खराबी के संकेत मिले, जैसे रंग बदलना, नरम दाग या सतह "
                    "पर क्षति। इस भोजन को फेंक दें।"
                )
            else:
                explanation_en = (
                    "The model is not confident enough to judge freshness. "
                    "Retake the photo in bright, even light."
                )
                explanation_hi = (
                    "मॉडल ताजगी का निर्णय लेने के लिए पर्याप्त निश्चित नहीं है। "
                    "अच्छी रोशनी में फोटो दोबारा लें।"
                )

            local_risks = risks_for_language(risks, lang)
            # Keep both languages on the payload so the UI can toggle without
            # re-running inference.
            nutrition.fssai_note = build_fssai_note(nutrition, "en")
            nutrition.fssai_note_hi = build_fssai_note(nutrition, "hi")

            items.append(
                InspectedItem(
                    item_id=index + 1,
                    label=label_en,
                    label_localized=label_hi,
                    label_hi=label_hi,
                    label_confidence=round(
                        max(detection.confidence, produce_confidence), 3
                    ),
                    label_source=label_source,  # type: ignore[arg-type]
                    quality_class=quality_class,  # type: ignore[arg-type]
                    is_fresh=is_fresh and not is_uncertain,
                    is_uncertain=is_uncertain,
                    confidence=round(confidence, 4),
                    quality_score=max(0.0, min(100.0, quality_score)),
                    quality_grade=grade,  # type: ignore[arg-type]
                    health_score=round(health_score, 1),
                    health_status=status_hi if lang == "hi" else status_en,
                    health_status_hi=status_hi,
                    bbox=[round(value, 2) for value in detection.bbox],
                    mask_polygon=detection.polygon,
                    nutrition=nutrition,
                    health_risks=local_risks,
                    gradcam_base64="",
                    explanation=explanation_en,
                    explanation_hi=explanation_hi,
                )
            )

        # Do not guess on a non-food or unusable photo. If segmentation produced
        # real detections we keep uncertain items visible; without detections we
        # require a confident classifier result.
        if segmentation_fallback and best_confidence < self.settings.no_food_threshold:
            raise PipelineError(
                "no_food_detected",
                "We could not find a clear food item. Center one plate or fruit in the frame and try again.",
                "साफ खाद्य पदार्थ नहीं मिला। एक थाली या फल को फ्रेम के बीच में रखकर दोबारा कोशिश करें।",
                details={"best_confidence": round(best_confidence, 4)},
            )
        if all(item.is_uncertain for item in items) and best_confidence < 0.50:
            raise PipelineError(
                "low_confidence",
                "The photo is too unclear to judge safely. Move closer, use bright light, and retake it.",
                "फोटो इतनी स्पष्ट नहीं है कि सुरक्षित निर्णय हो सके। पास जाएं, तेज रोशनी लें और दोबारा फोटो लें।",
                details={"best_confidence": round(best_confidence, 4)},
            )

        # Explanations for the strongest few items only, to protect CPU latency
        # and response size on large thalis.
        if self.registry.explainer.available and self.settings.max_explained_items > 0:
            for item, detection, crop, fresh_probs in islice(
                zip(
                    items,
                    detections,
                    crops,
                    prediction.freshness_probs,
                    strict=False,
                ),
                self.settings.max_explained_items,
            ):
                target_class = 0 if float(fresh_probs[0]) >= float(fresh_probs[1]) else 1
                item.gradcam_base64 = self.registry.explainer.explain(
                    crop, target_class
                )

        verdict, summary_en, summary_hi = self._verdict(items, lang)
        fresh_count = sum(1 for item in items if item.quality_class == "Fresh")
        rotten_count = sum(1 for item in items if item.quality_class == "Rotten")
        uncertain_count = sum(1 for item in items if item.quality_class == "Uncertain")

        message_en = self._short_message(verdict, len(items), fresh_count, rotten_count, uncertain_count, "en")
        message_hi = self._short_message(verdict, len(items), fresh_count, rotten_count, uncertain_count, "hi")
        first = items[0]
        explained = any(item.gradcam_base64 for item in items)
        method = self.registry.explainer.method if explained else "none"

        response = PredictResponse(
            status="uncertain" if any(item.is_uncertain for item in items) else "ok",
            plate_verdict=verdict,
            verdict_summary=summary_en,
            verdict_summary_hi=summary_hi,
            message=message_en if lang == "en" else message_hi,
            message_hi=message_hi,
            total_items_detected=len(items),
            fresh_items_count=fresh_count,
            rotten_items_count=rotten_count,
            uncertain_items_count=uncertain_count,
            items=items,
            target_age_group=age_group,
            language=lang,
            image_width=image.width,
            image_height=image.height,
            image_quality=quality,
            segmentation_fallback=segmentation_fallback,
            stage1_classes=(
                self.registry.stage1.names if self.registry.stage1 else []
            ),
            explanation_method=method,  # type: ignore[arg-type]
            processing_ms=round((time.perf_counter() - started) * 1000.0, 1),
            disclaimer=DISCLAIMER_EN,
            disclaimer_hi=DISCLAIMER_HI,
            food_name=first.label,
            food_name_localized=first.label_localized,
            is_fresh=first.is_fresh,
            quality_label=self._quality_label(first.quality_class, lang),
            quality_score=first.quality_score,
            confidence=first.confidence,
            health_score=first.health_score,
            health_status=first.health_status,
            freshness_explanation=first.explanation_hi if lang == "hi" else first.explanation,
            nutrition=first.nutrition,
            health_risks=first.health_risks,
            gradcam_heatmap_base64=first.gradcam_base64,
        )
        return response, image

    def _quality_error(self, quality: ImageQuality) -> PipelineError:
        if quality.warning == "too_dark":
            return PipelineError(
                "image_too_dark",
                "The photo is too dark. Move to a brighter place or turn on a light, then retake it.",
                "फोटो बहुत अंधेरी है। अधिक रोशनी में या लाइट जलाकर दोबारा फोटो लें।",
                details={"brightness": quality.brightness},
            )
        if quality.warning == "too_bright":
            return PipelineError(
                "image_too_bright",
                "The photo is overexposed. Avoid direct flash or harsh sunlight and retake it.",
                "फोटो बहुत अधिक चमकीली है। सीधी फ्लैश या तेज धूप से बचें और दोबारा फोटो लें।",
                details={"brightness": quality.brightness},
            )
        return PipelineError(
            "image_too_blurry",
            "The photo is too blurry. Hold the phone steady, tap to focus, and retake it.",
            "फोटो बहुत धुंधली है। फोन स्थिर रखें, फोकस करें और दोबारा फोटो लें।",
            details={"blur_score": quality.blur_score},
        )

    @staticmethod
    def _verdict(
        items: list[InspectedItem], lang: LanguageCode
    ) -> tuple[str, str, str]:
        confident_rotten = any(
            item.quality_class == "Rotten" and item.confidence >= 0.70
            for item in items
        )
        any_rotten = any(item.quality_class == "Rotten" for item in items)
        any_uncertain = any(item.is_uncertain for item in items)
        any_warning = any(
            risk.level == "warning"
            for item in items
            for risk in item.health_risks
        )
        if confident_rotten:
            verdict = "Unsafe"
        elif any_rotten or any_uncertain or any_warning:
            verdict = "Caution"
        else:
            verdict = "Safe"

        count = len(items)
        if verdict == "Unsafe":
            summary_en = (
                f"Do not eat: at least one of the {count} detected items looks spoiled."
            )
            summary_hi = (
                f"न खाएं: पहचाने गए {count} में से कम से कम एक खाद्य पदार्थ खराब दिख रहा है।"
            )
        elif verdict == "Caution":
            summary_en = (
                f"Check before eating: some of the {count} detected items need a closer look or a smaller portion."
            )
            summary_hi = (
                f"खाने से पहले जांचें: पहचाने गए {count} में से कुछ पर और ध्यान दें या मात्रा कम रखें।"
            )
        else:
            summary_en = (
                f"No visible spoilage detected."
            )
            summary_hi = (
                f"खराब होने के संकेत नहीं दिखे।"
            )
        return verdict, summary_en, summary_hi

    @staticmethod
    def _short_message(
        verdict: str,
        total: int,
        fresh: int,
        rotten: int,
        uncertain: int,
        lang: LanguageCode,
    ) -> str:
        if lang == "hi":
            if verdict == "Unsafe":
                return "यह थाली सुरक्षित नहीं है। खराब दिखने वाला भोजन फेंक दें।"
            if verdict == "Caution":
                return "कुछ चीजें साफ नहीं हैं। बेहतर फोटो लें या मात्रा कम रखें।"
            return "खराब होने के संकेत नहीं दिखे।"
        if verdict == "Unsafe":
            return "This plate is not safe. Throw away the spoiled item."
        if verdict == "Caution":
            return "Some items need a closer look. Retake the photo or keep the portion small."
        return "No visible spoilage detected."

    @staticmethod
    def _quality_label(quality_class: str, lang: LanguageCode) -> str:
        labels = {
            "Fresh": ("No visible spoilage detected", "खराब होने के संकेत नहीं दिखे"),
            "Rotten": ("Rotten (do not eat)", "खराब (न खाएं)"),
            "Uncertain": ("Needs a clearer photo", "स्पष्ट फोटो चाहिए"),
        }
        pair = labels.get(quality_class, labels["Uncertain"])
        return pair[1] if lang == "hi" else pair[0]


__all__ = [
    "FoodInspectionPipeline",
    "ModelRegistry",
    "PipelineError",
    "Stage1Segmenter",
    "Stage2Classifier",
]
