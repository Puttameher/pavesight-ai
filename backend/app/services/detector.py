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

            return self.get_status()

    @property
    def is_ready(self) -> bool:
        with self._state_lock:
            return self._status == "loaded" and self._model is not None

    @property
    def checkpoint_filename(self) -> str:
        return "YOLO11n · RDD2022"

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
                raw_device = getattr(self, "_raw_device", "cpu")
                class_names = dict(self._class_names)
            if model is None:
                raise ModelNotReadyError("The detection engine is temporarily unavailable. Please try again.")

            start_t = time.perf_counter()
            results = model.predict(
                source=frame,
                conf=confidence_threshold,
                imgsz=image_size,
                device=raw_device,
                verbose=False,
            )
            inference_elapsed = time.perf_counter() - start_t

            if not results:
                return [], inference_elapsed

            result = results[0]
            boxes = getattr(result, "boxes", None)
            if boxes is None or len(boxes) == 0:
                return [], inference_elapsed

            boxes_cpu_np = boxes.cpu().numpy()
            xyxy_list = boxes_cpu_np.xyxy.tolist()
            conf_list = boxes_cpu_np.conf.tolist()
            cls_list = boxes_cpu_np.cls.astype(int).tolist()

            # Associate persistent IDs via BoT-SORT/ByteTrack WITHOUT letting tracker suppress valid boxes.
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
            for idx, (coords, conf, cls_id) in enumerate(zip(xyxy_list, conf_list, cls_list)):
                class_name = class_names.get(int(cls_id), str(cls_id))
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
