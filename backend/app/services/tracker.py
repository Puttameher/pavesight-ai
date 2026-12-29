"""Tracker configuration helpers and Ultralytics tracker-state reset utilities."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.config import BACKEND_DIR, PROJECT_ROOT

BUILTIN_TRACKERS = {"botsort.yaml", "bytetrack.yaml"}
CUSTOM_CONFIG_DIR = BACKEND_DIR / "configs"


def get_available_trackers() -> list[dict[str, str]]:
    """Return built-in and repo-bundled tracker presets."""
    presets = [
        {
            "id": "botsort.yaml",
            "label": "BoT-SORT (Ultralytics default)",
            "description": "Default tracker with camera motion compensation.",
        },
        {
            "id": "bytetrack.yaml",
            "label": "ByteTrack",
            "description": "Fast motion-only baseline tracker for benchmarking.",
        },
    ]
    custom_drone = CUSTOM_CONFIG_DIR / "botsort_drone.yaml"
    if custom_drone.exists():
        presets.insert(
            1,
            {
                "id": "botsort_drone.yaml",
                "label": "BoT-SORT (Drone preset)",
                "description": "Local config using sparseOptFlow GMC with ReID disabled for CPU efficiency.",
            },
        )
    return presets


def resolve_tracker_config(tracker_name: str) -> str:
    """Resolve a tracker name or YAML path into a valid Ultralytics tracker argument.

    Raises ValueError if the value is invalid or points outside an allowed YAML file.
    """
    cleaned = (tracker_name or "botsort.yaml").strip()
    if not cleaned:
        return "botsort.yaml"

    if cleaned in BUILTIN_TRACKERS:
        return cleaned

    bundled_candidate = (CUSTOM_CONFIG_DIR / cleaned).resolve()
    if bundled_candidate.suffix.lower() in {".yaml", ".yml"} and bundled_candidate.exists():
        if bundled_candidate.parent == CUSTOM_CONFIG_DIR.resolve():
            return str(bundled_candidate)

    path_candidate = Path(cleaned)
    if not path_candidate.is_absolute():
        path_candidate = (PROJECT_ROOT / path_candidate).resolve()
    else:
        path_candidate = path_candidate.resolve()

    if path_candidate.suffix.lower() in {".yaml", ".yml"} and path_candidate.exists():
        return str(path_candidate)

    raise ValueError(
        f"Unsupported tracker configuration '{cleaned}'. "
        "Use 'botsort.yaml', 'botsort_drone.yaml', 'bytetrack.yaml', or a valid YAML path."
    )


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
    trackers = getattr(predictor, "trackers", None)
    if isinstance(trackers, list) and trackers:
        for tracker in trackers:
            reset_fn = getattr(tracker, "reset", None)
            if callable(reset_fn):
                try:
                    reset_fn()
                except Exception:
                    pass
            cleared += 1
        predictor.trackers = []

    # Clear cached stream source metadata if present.
    if hasattr(predictor, "vid_path"):
        predictor.vid_path = [None]
    if hasattr(predictor, "_hook") and getattr(predictor, "_hook", None) is not None:
        try:
            predictor._hook.remove()
        except Exception:
            pass
        predictor._hook = None

    # Remove track callbacks (wrapped in functools.partial by register_tracker)
    # so switching tracker YAML takes effect cleanly without stale state.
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

    return cleared
