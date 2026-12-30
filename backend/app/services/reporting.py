"""CSV and JSON inspection report builders with formula-injection protection."""

from __future__ import annotations

import csv
import io
import json
from typing import Any

from app.config import get_display_name
from app.services.tracker import get_public_tracker_label

CSV_COLUMNS = [
    "inspection_id",
    "source_type",
    "source_name",
    "status",
    "started_at",
    "completed_at",
    "duration_seconds",
    "frames_processed",
    "processing_fps",
    "inference_fps",
    "confidence_threshold",
    "frame_sample_fps",
    "tracker",
    "model_checkpoint",
    "total_frame_detections",
    "unique_tracked_objects",
    "untracked_frame_detections",
    "detection_id",
    "frame_number",
    "timestamp_seconds",
    "track_id",
    "is_tracked",
    "class_name",
    "display_name",
    "confidence",
    "x1",
    "y1",
    "x2",
    "y2",
]

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _csv_cell(value: Any) -> Any:
    """Neutralize potential CSV formula-injection payloads in text columns."""
    if not isinstance(value, str):
        return value
    stripped = value.lstrip()
    if stripped and stripped[0] in _FORMULA_PREFIXES:
        return f"'{value}"
    return value


def _public_model_label(checkpoint: str | None) -> str:
    if not checkpoint:
        return ""
    if checkpoint.lower().endswith(".pt"):
        return "YOLO11n · RDD2022"
    return checkpoint


def build_csv_report(inspection: dict[str, Any], detections: list[dict[str, Any]]) -> str:
    """Render a flat RFC-4180 CSV report containing inspection metadata and detections."""
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_COLUMNS)
    writer.writeheader()

    base_row = {
        "inspection_id": _csv_cell(inspection["id"]),
        "source_type": _csv_cell(inspection["source_type"]),
        "source_name": _csv_cell(inspection["source_name"]),
        "status": _csv_cell(inspection["status"]),
        "started_at": _csv_cell(inspection["started_at"]),
        "completed_at": _csv_cell(inspection["completed_at"] or ""),
        "duration_seconds": inspection["duration_seconds"],
        "frames_processed": inspection["frames_processed"],
        "processing_fps": inspection["processing_fps"],
        "inference_fps": inspection["inference_fps"],
        "confidence_threshold": inspection["confidence_threshold"],
        "frame_sample_fps": inspection["frame_sample_fps"],
        "tracker": _csv_cell(get_public_tracker_label(inspection["tracker"])),
        "model_checkpoint": _csv_cell(_public_model_label(inspection["model_checkpoint"])),
        "total_frame_detections": inspection["total_frame_detections"],
        "unique_tracked_objects": inspection["unique_tracked_objects"],
        "untracked_frame_detections": inspection["untracked_frame_detections"],
    }

    if not detections:
        writer.writerow(base_row)
    else:
        for det in detections:
            writer.writerow(
                {
                    **base_row,
                    "detection_id": det["id"],
                    "frame_number": det["frame_number"],
                    "timestamp_seconds": det["timestamp_seconds"],
                    "track_id": det["track_id"] if det["track_id"] is not None else "",
                    "is_tracked": "true" if det["track_id"] is not None else "false",
                    "class_name": _csv_cell(det["class_name"]),
                    "display_name": _csv_cell(det["display_name"]),
                    "confidence": det["confidence"],
                    "x1": det["x1"],
                    "y1": det["y1"],
                    "x2": det["x2"],
                    "y2": det["y2"],
                }
            )

    return buffer.getvalue()


def build_json_report(inspection: dict[str, Any], detections: list[dict[str, Any]]) -> str:
    """Render a structured JSON inspection report."""
    class_keys = set(inspection["class_counts"].keys()) | set(inspection["frame_class_counts"].keys())
    display_names = {cls: get_display_name(cls) for cls in sorted(class_keys)}

    payload = {
        "schema_version": "1.0",
        "application": "PaveSight AI",
        "inspection": {
            "id": inspection["id"],
            "source_type": inspection["source_type"],
            "source_name": inspection["source_name"],
            "status": inspection["status"],
            "started_at": inspection["started_at"],
            "completed_at": inspection["completed_at"],
            "duration_seconds": inspection["duration_seconds"],
            "frames_processed": inspection["frames_processed"],
            "total_frames": inspection["total_frames"],
            "video_fps": inspection["video_fps"],
            "video_width": inspection["video_width"],
            "video_height": inspection["video_height"],
            "processing_fps": inspection["processing_fps"],
            "inference_fps": inspection["inference_fps"],
            "confidence_threshold": inspection["confidence_threshold"],
            "frame_sample_fps": inspection["frame_sample_fps"],
            "tracker": get_public_tracker_label(inspection["tracker"]),
            "model_checkpoint": _public_model_label(inspection["model_checkpoint"]),
            "output_codec": inspection["output_codec"],
            "annotated_video_available": inspection["annotated_video_available"],
            "error_message": inspection["error_message"],
        },
        "summary": {
            "total_frame_detections": inspection["total_frame_detections"],
            "unique_tracked_objects": inspection["unique_tracked_objects"],
            "untracked_frame_detections": inspection["untracked_frame_detections"],
            "unique_class_counts": inspection["class_counts"],
            "frame_class_counts": inspection["frame_class_counts"],
            "untracked_class_counts": inspection["untracked_class_counts"],
            "class_display_names": display_names,
        },
        "detections": detections,
    }
    return json.dumps(payload, indent=2)
