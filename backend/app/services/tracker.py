"""Tracker configuration helpers and Ultralytics tracker-state reset utilities."""

from __future__ import annotations

import logging
from typing import Any

from app.config import BACKEND_DIR

logger = logging.getLogger(__name__)

BUILTIN_TRACKERS = {"botsort.yaml", "bytetrack.yaml"}
CUSTOM_CONFIG_DIR = BACKEND_DIR / "configs"


def get_available_trackers() -> list[dict[str, str]]:
    """Return built-in and bundled tracker presets."""
    presets = [
        {
            "id": "botsort.yaml",
            "label": "BoT-SORT (default)",
            "description": "Default tracker with camera motion compensation.",
        },
        {
            "id": "bytetrack.yaml",
            "label": "ByteTrack",
            "description": "Fast motion-only baseline tracker for steady camera feeds.",
        },
    ]
    custom_drone = CUSTOM_CONFIG_DIR / "botsort_drone.yaml"
    if custom_drone.exists():
        presets.insert(
            1,
            {
                "id": "botsort_drone.yaml",
                "label": "BoT-SORT Drone",
                "description": "Aerial tracking profile using optical-flow motion compensation.",
            },
        )
    return presets


def get_public_tracker_label(tracker_name: str | None) -> str:
    """Return a user-friendly public label for a tracker preset ID."""
    cleaned = (tracker_name or "botsort.yaml").strip().lower()
    mapping = {
        "botsort.yaml": "BoT-SORT",
        "botsort_drone.yaml": "BoT-SORT Drone",
        "bytetrack.yaml": "ByteTrack",
    }
    return mapping.get(cleaned, "Custom Tracker")


def resolve_tracker_config(tracker_name: str) -> str:
    """Resolve an allowlisted tracker preset ID into a valid Ultralytics tracker argument.

    Arbitrary filesystem YAML paths are rejected to prevent path traversal and probing.
    """
    cleaned = (tracker_name or "botsort.yaml").strip()
    if not cleaned:
        return "botsort.yaml"

    if cleaned in BUILTIN_TRACKERS:
        return cleaned

    # Only allow exact filenames contained directly inside backend/configs/.
    if "/" not in cleaned and "\\" not in cleaned and ".." not in cleaned:
        custom_dir = CUSTOM_CONFIG_DIR.resolve()
        bundled_candidate = (custom_dir / cleaned).resolve()
        if (
            bundled_candidate.suffix.lower() in {".yaml", ".yml"}
            and bundled_candidate.exists()
            and bundled_candidate.is_relative_to(custom_dir)
        ):
            return str(bundled_candidate)

    raise ValueError("Unsupported tracking preset selected.")


def reset_ultralytics_tracker_state(model: Any) -> int:
    """Reset cached tracker instances inside an Ultralytics YOLO model.

    Calling model.track(..., persist=True) attaches a predictor with stateful
    tracker objects. Resetting those objects before each new inspection ensures
    track IDs and Kalman filter states never leak across separate videos, while
    keeping model weights loaded in memory.

    Returns the number of tracker instances reset/cleared.
    """
    predictor = getattr(model, "predictor", None)
    if predictor is None:
        return 0

    cleared = 0
    reset_failed = False
    trackers = getattr(predictor, "trackers", None)
    if isinstance(trackers, list) and trackers:
        for tracker in trackers:
            reset_fn = getattr(tracker, "reset", None)
            if callable(reset_fn):
                try:
                    reset_fn()
                except Exception as exc:
                    reset_failed = True
                    logger.warning("Failed to reset tracker instance: %s", exc)
            cleared += 1
        predictor.trackers = []

    if hasattr(predictor, "vid_path"):
        predictor.vid_path = [None]
    if hasattr(predictor, "_hook") and getattr(predictor, "_hook", None) is not None:
        try:
            predictor._hook.remove()
        except Exception as exc:
            logger.debug("Ignoring predictor hook removal failure: %s", exc)
        predictor._hook = None

    for target in (predictor, model):
        callbacks = getattr(target, "callbacks", None)
        if isinstance(callbacks, dict):
            for event_name in ("on_predict_start", "on_predict_batch_start", "on_predict_postprocess_end"):
                event_list = callbacks.get(event_name)
                if isinstance(event_list, list):
                    callbacks[event_name] = [
                        cb
                        for cb in event_list
                        if getattr(getattr(cb, "func", cb), "__module__", "") != "ultralytics.trackers.track"
                    ]

    if reset_failed:
        try:
            model.predictor = None
        except Exception:
            pass

    return cleared
