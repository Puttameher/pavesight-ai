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
from pathlib import Path
from typing import Any

import numpy as np

from app.config import (
    EXPECTED_DAMAGE_CLASSES,
    Settings,
    get_display_name,
    is_road_damage_class_set,
)
from app.services.tracker import reset_ultralytics_tracker_state, resolve_tracker_config

logger = logging.getLogger(__name__)


SETUP_INSTRUCTIONS = (
    "Place a trained road-damage YOLO checkpoint at backend/models/best.pt "
    "(or set MODEL_PATH in backend/.env). Expected RDD2022 classes: "
    "D00 (Longitudinal crack), D10 (Transverse crack), D20 (Alligator crack), D40 (Pothole). "
    "Generic COCO checkpoints (such as yolo11n.pt) are rejected because they do not detect road damage. "
    "To prepare the RDD2022 China Drone subset, run backend/scripts/convert_voc_to_yolo.py "
    "and fine-tune using backend/scripts/train_rdd2022.py."
)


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
        self._device_label: str = "CPU"
        self._cuda_available: bool = False
        self._class_names: dict[int, str] = {}
        self._active_tracker_resolved: str | None = None

        self.load()

    def _detect_compute_device(self) -> tuple[str, str, bool]:
        try:
            import torch

            if torch.cuda.is_available():
                gpu_name = torch.cuda.get_device_name(0)
                return "0", f"GPU ({gpu_name})", True
            return "cpu", "CPU (CUDA unavailable)", False
        except Exception:
            return "cpu", "CPU (PyTorch unavailable)", False

    def load(self) -> dict[str, Any]:
        """Load or reload the configured YOLO checkpoint."""
        with self._state_lock, self._inference_lock:
            self._model = None
            self._class_names = {}
            self._active_tracker_resolved = None
            self._error_message = None

            self._device, self._device_label, self._cuda_available = self._detect_compute_device()
            model_path = self.settings.resolved_model_path

            if not model_path.exists():
                self._status = "not_configured"
                self._error_message = (
                    f"Model weights not found at '{self.settings.model_path}' "
                    f"(resolved: {model_path})."
                )
                logger.info("Model weights missing at %s — running in not_configured mode.", model_path)
                return self.get_status()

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
                self._class_names = parsed_names

                if not compatible:
                    self._status = "unsupported_classes"
                    sample_names = ", ".join(list(parsed_names.values())[:8]) or "none"
                    self._error_message = (
                        f"Checkpoint '{model_path.name}' exposes {len(parsed_names)} classes "
                        f"({sample_names}), none of which match supported road-damage classes "
                        f"({', '.join(EXPECTED_DAMAGE_CLASSES.keys())}). "
                        "Refusing to run fake road-damage inference with a non-road-damage model."
                    )
                    logger.warning("Rejected incompatible checkpoint %s: %s", model_path, self._error_message)
                    return self.get_status()

                self._model = model
                self._status = "loaded"
                logger.info(
                    "Loaded road-damage model %s on %s with matched classes: %s",
                    model_path.name,
                    self._device_label,
                    ", ".join(matched),
                )
            except Exception as exc:
                self._status = "error"
                self._error_message = f"Failed to load model weights '{model_path.name}': {exc}"
                logger.exception("Failed to load model weights from %s", model_path)

            return self.get_status()

    @property
    def is_ready(self) -> bool:
        return self._status == "loaded" and self._model is not None

    @property
    def checkpoint_filename(self) -> str:
        return self.settings.resolved_model_path.name

    def get_status(self) -> dict[str, Any]:
        """Return a serializable diagnostic snapshot of model readiness."""
        model_path: Path = self.settings.resolved_model_path
        supported_classes = {str(idx): name for idx, name in sorted(self._class_names.items())}
        display_names = {name: get_display_name(name) for name in self._class_names.values()}

        try:
            tracker_resolved = resolve_tracker_config(self.settings.tracker)
        except ValueError:
            tracker_resolved = self.settings.tracker

        return {
            "status": self._status,
            "configured_path": self.settings.model_path,
            "resolved_path": str(model_path),
            "checkpoint_filename": model_path.name,
            "exists": model_path.exists(),
            "loaded": self.is_ready,
            "device": self._device,
            "device_label": self._device_label,
            "cuda_available": self._cuda_available,
            "tracker": self.settings.tracker,
            "tracker_resolved": tracker_resolved,
            "confidence_threshold": self.settings.confidence_threshold,
            "inference_image_size": self.settings.inference_image_size,
            "frame_sample_fps": self.settings.frame_sample_fps,
            "supported_classes": supported_classes,
            "class_display_names": display_names,
            "expected_classes": dict(EXPECTED_DAMAGE_CLASSES),
            "error_message": self._error_message,
            "setup_instructions": SETUP_INSTRUCTIONS,
        }

    def ensure_ready(self) -> None:
        """Raise ModelNotReadyError if inference cannot run safely."""
        if self.is_ready:
            return
        code_map = {
            "not_configured": "MODEL_NOT_CONFIGURED",
            "unsupported_classes": "MODEL_UNSUPPORTED_CLASSES",
            "error": "MODEL_LOAD_ERROR",
        }
        code = code_map.get(self._status, "MODEL_NOT_CONFIGURED")
        message = self._error_message or "Road-damage model weights are not loaded."
        raise ModelNotReadyError(message, error_code=code)

    def reset_tracker(self) -> None:
        """Clear tracker state between inspections so IDs never bleed over."""
        with self._inference_lock:
            if self._model is not None:
                cleared = reset_ultralytics_tracker_state(self._model)
                self._active_tracker_resolved = None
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
        """Run YOLO detection + BoT-SORT/ByteTrack tracking on a single BGR frame.

        Returns (predictions, inference_duration_seconds).
        """
        self.ensure_ready()

        with self._inference_lock:
            model = self._model
            if model is None:
                raise ModelNotReadyError("Model is no longer loaded.")

            # Force a fresh tracker if tracker configuration changed mid-process.
            if self._active_tracker_resolved is not None and self._active_tracker_resolved != tracker_config:
                reset_ultralytics_tracker_state(model)

            start_t = time.perf_counter()
            results = model.track(
                source=frame,
                persist=True,
                tracker=tracker_config,
                conf=confidence_threshold,
                imgsz=image_size,
                device=self._device,
                verbose=False,
            )
            inference_elapsed = time.perf_counter() - start_t
            self._active_tracker_resolved = tracker_config

            if not results:
                return [], inference_elapsed

            result = results[0]
            boxes = getattr(result, "boxes", None)
            if boxes is None or len(boxes) == 0:
                return [], inference_elapsed

            xyxy_list = boxes.xyxy.cpu().numpy().tolist()
            conf_list = boxes.conf.cpu().numpy().tolist()
            cls_list = boxes.cls.int().cpu().numpy().tolist()

            if getattr(boxes, "id", None) is not None:
                id_list: list[int | None] = [int(v) for v in boxes.id.int().cpu().numpy().tolist()]
            else:
                id_list = [None] * len(xyxy_list)

            predictions: list[DetectionPrediction] = []
            for coords, conf, cls_id, track_id in zip(xyxy_list, conf_list, cls_list, id_list):
                class_name = self._class_names.get(int(cls_id), str(cls_id))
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
                        track_id=track_id,
                    )
                )

            return predictions, inference_elapsed
