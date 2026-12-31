"""Reusable Ultralytics YOLO road-damage detector and tracker wrapper.

The model checkpoint is loaded once and reused across frames and inspections.
If weights are missing, fail to load, or contain non-road-damage classes (such as
a generic COCO checkpoint), the service reports a clear non-ready state instead
of fabricating detections or mapping unrelated classes.
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass
from typing import Any

import numpy as np

from app.config import (
    EXPECTED_DAMAGE_CLASSES,
    Settings,
    get_display_name,
    is_road_damage_class_set,
)
from app.services.tracker import reset_ultralytics_tracker_state

logger = logging.getLogger(__name__)


@dataclass
class DetectionPrediction:
    class_id: int
    class_name: str
    display_name: str
    confidence: float
    x1: float
    y1: float
    x2: float
    y2: float
    track_id: int | None = None


def _box_iou(a: list[float], b: list[float]) -> float:
    x1 = max(a[0], b[0])
    y1 = max(a[1], b[1])
    x2 = min(a[2], b[2])
    y2 = min(a[3], b[3])
    inter_w = max(0.0, x2 - x1)
    inter_h = max(0.0, y2 - y1)
    inter = inter_w * inter_h
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    denom = area_a + area_b - inter
    return inter / denom if denom > 0.0 else 0.0


def _merge_with_nms(
    detections: list[tuple[list[float], float, int, str]],
    iou_threshold: float = 0.45,
) -> list[tuple[list[float], float, int, str]]:
    """Class-aware greedy NMS to avoid double-counting overlapping boxes."""
    ordered = sorted(detections, key=lambda item: item[1], reverse=True)
    kept: list[tuple[list[float], float, int, str]] = []
    for cand in ordered:
        c_box, _, c_cls_id, _ = cand
        if any(c_cls_id == k[2] and _box_iou(c_box, k[0]) >= iou_threshold for k in kept):
            continue
        kept.append(cand)
    return kept


def _merge_primary_priority(
    primary: list[tuple[list[float], float, int, str]],
    secondary: list[tuple[list[float], float, int, str]],
    *,
    primary_iou: float = 0.45,
    cross_iou: float = 0.30,
) -> list[tuple[list[float], float, int, str]]:
    """Keep primary model boxes first so companion specialist boxes never overwrite tighter detections."""
    kept = _merge_with_nms(primary, iou_threshold=primary_iou)
    for cand in sorted(secondary, key=lambda item: item[1], reverse=True):
        c_box, _, c_cls_id, _ = cand
        if any(c_cls_id == k[2] and _box_iou(c_box, k[0]) >= cross_iou for k in kept):
            continue
        kept.append(cand)
    return kept


class ModelNotReadyError(RuntimeError):
    """Raised when inference is requested without a valid road-damage model."""

    def __init__(self, message: str, error_code: str = "MODEL_NOT_CONFIGURED") -> None:
        super().__init__(message)
        self.error_code = error_code


class RoadDamageDetector:
    """Thread-safe wrapper around an Ultralytics YOLO model."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._state_lock = threading.Lock()
        self._inference_lock = threading.Lock()

        self._model: Any = None
        self._pothole_model: Any = None
        self._pothole_class_names: dict[int, str] = {}
        self._status: str = "not_configured"
        self._error_message: str | None = None
        self._device: str = "cpu"
        self._device_label: str = "Standard CPU"
        self._cuda_available: bool = False
        self._class_names: dict[int, str] = {}
        self._active_tracker_resolved: str | None = None
        self._active_tracker_conf: float | None = None
        self._tracker: Any = None

        self.load()

    def _detect_compute_device(self) -> tuple[str, str, str, bool]:
        """Returns (raw_torch_device, public_device_id, public_label, cuda_available)."""
        try:
            import torch

            if torch.cuda.is_available():
                return "0", "gpu", "GPU Accelerated", True
            return "cpu", "cpu", "Standard CPU", False
        except Exception:
            return "cpu", "cpu", "Standard CPU", False

    def load(self) -> dict[str, Any]:
        """Load or reload the configured YOLO checkpoint atomically."""
        with self._inference_lock:
            raw_device, public_device, device_label, cuda_available = self._detect_compute_device()
            model_path = self.settings.resolved_model_path

            next_model: Any = None
            next_status = "not_configured"
            next_error: str | None = None
            next_classes: dict[int, str] = {}

            if not model_path.exists():
                next_status = "not_configured"
                next_error = "The detection engine is currently unavailable. Please try again later."
                logger.info("Model weights missing at %s — running in not_configured mode.", model_path)
            else:
                try:
                    from ultralytics import YOLO

                    model = YOLO(str(model_path))
                    raw_names = getattr(model, "names", {})
                    if isinstance(raw_names, list):
                        parsed_names = {idx: str(name) for idx, name in enumerate(raw_names)}
                    elif isinstance(raw_names, dict):
                        parsed_names = {int(k): str(v) for k, v in raw_names.items()}
                    else:
                        parsed_names = {}

                    compatible, matched = is_road_damage_class_set(
                        parsed_names,
                        allow_custom=self.settings.allow_custom_class_names,
                    )
                    next_classes = parsed_names

                    if not compatible:
                        next_status = "unsupported_classes"
                        next_error = "The detection engine is currently incompatible or unavailable."
                        logger.warning(
                            "Rejected incompatible checkpoint %s (%d classes).",
                            model_path,
                            len(parsed_names),
                        )
                    else:
                        next_model = model
                        next_status = "loaded"
                        logger.info(
                            "Loaded road-damage model %s on %s with matched classes: %s",
                            model_path.name,
                            device_label,
                            ", ".join(matched),
                        )
                except Exception:
                    next_status = "error"
                    next_error = "The detection engine failed to initialize. Please try again later."
                    logger.exception("Failed to load model weights from %s", model_path)

            with self._state_lock:
                self._raw_device = raw_device
                self._device = public_device
                self._device_label = device_label
                self._cuda_available = cuda_available
                self._model = next_model
                self._class_names = next_classes
                self._status = next_status
                self._error_message = next_error
                self._active_tracker_resolved = None
                self._active_tracker_conf = None
                self._tracker = None

            # Optional companion pothole specialist model (e.g. Samdutse/pothole-yolov8)
            next_pothole_model: Any = None
            next_pothole_names: dict[int, str] = {}
            pothole_path = self.settings.resolved_pothole_model_path
            if next_status == "loaded" and pothole_path.exists():
                try:
                    from ultralytics import YOLO

                    pm = YOLO(str(pothole_path))
                    p_raw = getattr(pm, "names", {})
                    if isinstance(p_raw, list):
                        p_names = {idx: str(name) for idx, name in enumerate(p_raw)}
                    elif isinstance(p_raw, dict):
                        p_names = {int(k): str(v) for k, v in p_raw.items()}
                    else:
                        p_names = {}
                    if any("pothole" in v.strip().lower() for v in p_names.values()):
                        next_pothole_model = pm
                        next_pothole_names = p_names
                        logger.info(
                            "Loaded companion pothole specialist model %s with classes: %s",
                            pothole_path.name,
                            ", ".join(p_names.values()),
                        )
                    else:
                        logger.warning(
                            "Skipped companion model %s: no pothole class found (%s).",
                            pothole_path.name,
                            p_names,
                        )
                except Exception:
                    logger.exception("Failed to load companion pothole model %s", pothole_path)

            with self._state_lock:
                self._pothole_model = next_pothole_model
                self._pothole_class_names = next_pothole_names

            return self.get_status()

    @property
    def is_ready(self) -> bool:
        with self._state_lock:
            return self._status == "loaded" and self._model is not None

    @property
    def checkpoint_filename(self) -> str:
        with self._state_lock:
            has_specialist = self._pothole_model is not None
        if has_specialist:
            return "YOLO11s Unified + YOLOv8s Pothole"
        return "YOLO11s Unified"

    def get_status(self) -> dict[str, Any]:
        """Return a public-safe snapshot of engine readiness (no internal paths)."""
        with self._state_lock:
            status = self._status
            loaded = status == "loaded" and self._model is not None
            device = self._device
            device_label = self._device_label
            cuda_available = self._cuda_available
            class_names = dict(self._class_names)
            error_message = self._error_message

        supported_classes = {str(idx): name for idx, name in sorted(class_names.items())}
        display_names = {name: get_display_name(name) for name in class_names.values()}

        return {
            "status": status,
            "loaded": loaded,
            "device": device,
            "device_label": device_label,
            "cuda_available": cuda_available,
            "tracker": self.settings.tracker,
            "confidence_threshold": self.settings.confidence_threshold,
            "inference_image_size": self.settings.inference_image_size,
            "frame_sample_fps": self.settings.frame_sample_fps,
            "supported_classes": supported_classes,
            "class_display_names": display_names,
            "expected_classes": dict(EXPECTED_DAMAGE_CLASSES),
            "error_message": error_message,
        }

    def ensure_ready(self) -> None:
        """Raise ModelNotReadyError if inference cannot run safely."""
        with self._state_lock:
            if self._status == "loaded" and self._model is not None:
                return
            status = self._status
            error_message = self._error_message

        code_map = {
            "not_configured": "MODEL_NOT_CONFIGURED",
            "unsupported_classes": "MODEL_UNSUPPORTED_CLASSES",
            "error": "MODEL_LOAD_ERROR",
        }
        code = code_map.get(status, "MODEL_NOT_CONFIGURED")
        message = error_message or "The detection engine is currently unavailable. Please try again later."
        raise ModelNotReadyError(message, error_code=code)

    def _build_tracker(self, tracker_config: str, confidence_threshold: float) -> Any:
        """Instantiate an Ultralytics BoT-SORT/ByteTrack tracker directly from YAML config."""
        import yaml
        from ultralytics.trackers import BOTSORT, BYTETracker
        from ultralytics.utils import IterableSimpleNamespace
        from ultralytics.utils.checks import check_yaml

        cfg_path = check_yaml(tracker_config)
        with open(cfg_path, "r", encoding="utf-8") as fh:
            raw_cfg = yaml.safe_load(fh) or {}

        # Ensure tracker thresholds never silently hide detections already accepted by conf.
        safe_conf = float(max(0.05, min(0.95, confidence_threshold)))
        raw_cfg["track_high_thresh"] = min(float(raw_cfg.get("track_high_thresh", 0.25)), max(0.15, safe_conf))
        raw_cfg["new_track_thresh"] = min(float(raw_cfg.get("new_track_thresh", 0.25)), max(0.15, safe_conf))
        raw_cfg["track_low_thresh"] = min(float(raw_cfg.get("track_low_thresh", 0.10)), raw_cfg["track_high_thresh"])

        args = IterableSimpleNamespace(**raw_cfg)
        tracker_type = str(raw_cfg.get("tracker_type", "botsort")).lower()
        if tracker_type == "bytetrack":
            return BYTETracker(args)
        return BOTSORT(args)

    def reset_tracker(self) -> None:
        """Clear tracker state between inspections so IDs never bleed over."""
        with self._inference_lock:
            self._tracker = None
            self._active_tracker_resolved = None
            self._active_tracker_conf = None
            if self._model is not None:
                cleared = reset_ultralytics_tracker_state(self._model)
                if cleared:
                    logger.debug("Reset %d tracker instance(s) before new inspection.", cleared)

    def detect_and_track(
        self,
        frame: np.ndarray,
        *,
        confidence_threshold: float,
        image_size: int,
        tracker_config: str,
    ) -> tuple[list[DetectionPrediction], float]:
        """Run YOLO detection and associate persistent track IDs without dropping detections."""
        self.ensure_ready()

        with self._inference_lock:
            with self._state_lock:
                model = self._model
                pothole_model = self._pothole_model
                pothole_class_names = dict(self._pothole_class_names)
                raw_device = getattr(self, "_raw_device", "cpu")
                class_names = dict(self._class_names)
            if model is None:
                raise ModelNotReadyError("The detection engine is temporarily unavailable. Please try again.")

            frame_h, frame_w = frame.shape[:2]
            frame_area = float(max(1, frame_h * frame_w))
            max_pothole_ratio = float(getattr(self.settings, "max_pothole_area_ratio", 0.10))
            pothole_imgsz = max(int(image_size), int(getattr(self.settings, "pothole_image_size", 960)))
            pothole_conf = max(
                float(confidence_threshold),
                float(getattr(self.settings, "pothole_min_confidence", 0.40)),
            )

            start_t = time.perf_counter()
            results = model.predict(
                source=frame,
                conf=confidence_threshold,
                imgsz=image_size,
                device=raw_device,
                verbose=False,
            )

            primary_dets: list[tuple[list[float], float, int, str]] = []
            if results:
                boxes = getattr(results[0], "boxes", None)
                if boxes is not None and len(boxes) > 0:
                    b_np = boxes.cpu().numpy()
                    for coords, conf, cls_id in zip(
                        b_np.xyxy.tolist(),
                        b_np.conf.tolist(),
                        b_np.cls.astype(int).tolist(),
                    ):
                        cls_name = class_names.get(int(cls_id), str(cls_id))
                        x1, y1, x2, y2 = (float(coords[0]), float(coords[1]), float(coords[2]), float(coords[3]))
                        if cls_name.strip().lower() in {"d40", "pothole", "potholes"}:
                            area_ratio = (max(0.0, x2 - x1) * max(0.0, y2 - y1)) / frame_area
                            if area_ratio > max_pothole_ratio:
                                continue
                        primary_dets.append(([x1, y1, x2, y2], float(conf), int(cls_id), cls_name))

            # Run optional companion pothole specialist model (catches out-of-distribution
            # top-down / muddy / dry low-angle potholes) and keep primary boxes first.
            secondary_dets: list[tuple[list[float], float, int, str]] = []
            if pothole_model is not None:
                pothole_cls_id = next(
                    (
                        idx
                        for idx, name in class_names.items()
                        if name.strip().lower() in {"d40", "pothole", "potholes"}
                    ),
                    3,
                )
                pothole_cls_name = class_names.get(pothole_cls_id, "D40")
                p_results = pothole_model.predict(
                    source=frame,
                    conf=pothole_conf,
                    imgsz=pothole_imgsz,
                    device=raw_device,
                    verbose=False,
                )
                if p_results:
                    p_boxes = getattr(p_results[0], "boxes", None)
                    if p_boxes is not None and len(p_boxes) > 0:
                        pb_np = p_boxes.cpu().numpy()
                        for coords, conf, cls_id in zip(
                            pb_np.xyxy.tolist(),
                            pb_np.conf.tolist(),
                            pb_np.cls.astype(int).tolist(),
                        ):
                            raw_label = pothole_class_names.get(int(cls_id), "").strip().lower()
                            if "pothole" not in raw_label:
                                continue
                            x1, y1, x2, y2 = (float(coords[0]), float(coords[1]), float(coords[2]), float(coords[3]))
                            area_ratio = (max(0.0, x2 - x1) * max(0.0, y2 - y1)) / frame_area
                            if area_ratio > max_pothole_ratio:
                                continue
                            secondary_dets.append(([x1, y1, x2, y2], float(conf), int(pothole_cls_id), pothole_cls_name))

            inference_elapsed = time.perf_counter() - start_t

            if not primary_dets and not secondary_dets:
                return [], inference_elapsed

            merged = _merge_primary_priority(primary_dets, secondary_dets, primary_iou=0.45, cross_iou=0.30)

            xyxy_list = [m[0] for m in merged]
            conf_list = [m[1] for m in merged]
            cls_list = [m[2] for m in merged]
            cls_name_list = [m[3] for m in merged]

            # Build a native Ultralytics Boxes object so BoT-SORT / ByteTrack associates IDs
            # cleanly across the merged dual-model detections without dropping valid boxes.
            import torch
            from ultralytics.engine.results import Boxes

            tensor_rows = [
                [coords[0], coords[1], coords[2], coords[3], conf, float(cls_id)]
                for coords, conf, cls_id in zip(xyxy_list, conf_list, cls_list)
            ]
            boxes_cpu_np = Boxes(torch.tensor(tensor_rows, dtype=torch.float32), (frame_h, frame_w)).cpu().numpy()

            id_by_det_idx: dict[int, int] = {}
            tracker = getattr(self, "_tracker", None)
            tracker_conf = getattr(self, "_active_tracker_conf", None)
            if (
                tracker is None
                or self._active_tracker_resolved != tracker_config
                or tracker_conf != confidence_threshold
            ):
                try:
                    tracker = self._build_tracker(tracker_config, confidence_threshold)
                    self._tracker = tracker
                    self._active_tracker_resolved = tracker_config
                    self._active_tracker_conf = confidence_threshold
                except Exception as exc:
                    logger.warning("Failed to initialize tracker '%s': %s", tracker_config, exc)
                    tracker = None
                    self._tracker = None

            if tracker is not None:
                try:
                    tracks = tracker.update(boxes_cpu_np, frame)
                    if tracks is not None and len(tracks) > 0:
                        for row in tracks:
                            # Ultralytics tracker rows: [x1, y1, x2, y2, track_id, conf, cls, det_idx]
                            if len(row) >= 8:
                                det_idx = int(row[-1])
                                tid = int(row[4])
                                if 0 <= det_idx < len(xyxy_list):
                                    id_by_det_idx[det_idx] = tid
                except Exception as exc:
                    logger.warning("Tracker update skipped on frame due to error: %s", exc)

            predictions: list[DetectionPrediction] = []
            for idx, (coords, conf, cls_id, class_name) in enumerate(
                zip(xyxy_list, conf_list, cls_list, cls_name_list)
            ):
                predictions.append(
                    DetectionPrediction(
                        class_id=int(cls_id),
                        class_name=class_name,
                        display_name=get_display_name(class_name),
                        confidence=float(conf),
                        x1=float(coords[0]),
                        y1=float(coords[1]),
                        x2=float(coords[2]),
                        y2=float(coords[3]),
                        track_id=id_by_det_idx.get(idx),
                    )
                )

            return predictions, inference_elapsed
