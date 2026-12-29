"""End-to-end video pipeline tests using a synthetic MP4 and deterministic test double.

NOTE: The stub detector used below exists ONLY inside pytest to exercise frame
extraction, sampling, annotation, MP4 encoding, SQLite persistence, stop handling,
and RTSP error masking without fabricating detections in the production app.
"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from app.config import Settings
from app.database import Database
from app.services.detector import DetectionPrediction
from app.services.video_processor import annotate_frame, encode_jpeg, process_video_inspection


class _UnitTestDetector:
    """Deterministic test double verifying pipeline mechanics (never shipped in app code)."""

    def __init__(self) -> None:
        self.reset_calls = 0
        self.calls = 0

    def ensure_ready(self) -> None:
        return None

    def reset_tracker(self) -> None:
        self.reset_calls += 1

    def detect_and_track(
        self,
        frame: np.ndarray,
        *,
        confidence_threshold: float,
        image_size: int,
        tracker_config: str,
    ) -> tuple[list[DetectionPrediction], float]:
        self.calls += 1
        h, w = frame.shape[:2]
        # Emit one tracked pothole across frames + one untracked crack on call 1.
        preds = [
            DetectionPrediction(
                class_id=3,
                class_name="D40",
                display_name="Pothole",
                confidence=0.88,
                x1=w * 0.2,
                y1=h * 0.3,
                x2=w * 0.45,
                y2=h * 0.65,
                track_id=1,
            )
        ]
        if self.calls == 1:
            preds.append(
                DetectionPrediction(
                    class_id=0,
                    class_name="D00",
                    display_name="Longitudinal crack",
                    confidence=0.51,
                    x1=w * 0.6,
                    y1=h * 0.2,
                    x2=w * 0.72,
                    y2=h * 0.8,
                    track_id=None,
                )
            )
        return preds, 0.01


def _write_synthetic_video(path: Path, frames: int = 20, fps: float = 10.0) -> None:
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(path), fourcc, fps, (320, 240))
    assert writer.isOpened()
    for idx in range(frames):
        img = np.full((240, 320, 3), 50, dtype=np.uint8)
        cv2.rectangle(img, (20 + idx * 4, 80), (90 + idx * 4, 150), (140, 140, 140), -1)
        writer.write(img)
    writer.release()


def test_annotate_and_encode_jpeg() -> None:
    frame = np.zeros((240, 320, 3), dtype=np.uint8)
    preds = [
        DetectionPrediction(3, "D40", "Pothole", 0.9, 40, 50, 120, 130, track_id=4),
    ]
    out = annotate_frame(frame, preds, frame_number=12, timestamp_seconds=1.2, processing_fps=6.4)
    assert out.shape == frame.shape
    jpg = encode_jpeg(out, quality=80)
    assert jpg is not None and jpg[:2] == b"\xff\xd8"


def test_full_upload_pipeline_with_synthetic_video(tmp_path: Path) -> None:
    video_path = tmp_path / "synthetic.mp4"
    _write_synthetic_video(video_path, frames=20, fps=10.0)

    settings = Settings(
        STORAGE_DIR=str(tmp_path / "storage"),
        DATABASE_PATH=str(tmp_path / "pipeline.db"),
    )
    db = Database(settings.resolved_database_path)
    detector: Any = _UnitTestDetector()
    db.create_inspection(
        inspection_id="pipe-1",
        source_type="upload",
        source_name="synthetic.mp4",
        status="queued",
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker="botsort.yaml",
        model_checkpoint="test_double",
    )

    emitted_frames: list[bytes] = []
    process_video_inspection(
        inspection_id="pipe-1",
        source=str(video_path),
        source_type="upload",
        detector=detector,
        database=db,
        settings=settings,
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker_config="botsort.yaml",
        stop_event=threading.Event(),
        on_frame=lambda jpg, _fps: emitted_frames.append(jpg),
    )

    assert detector.reset_calls == 1
    assert len(emitted_frames) == 10  # 20 frames @ 10fps sampled at 5fps -> 10 sampled frames

    record = db.get_inspection("pipe-1")
    assert record is not None
    assert record["status"] == "completed"
    assert record["frames_processed"] == 10
    assert record["total_frame_detections"] == 11  # 10 tracked + 1 untracked
    assert record["unique_tracked_objects"] == 1
    assert record["untracked_frame_detections"] == 1
    assert record["annotated_video_available"] is True
    assert record["output_codec"] in {"avc1", "H264", "mp4v"}


def test_rtsp_failure_masks_credentials(tmp_path: Path) -> None:
    settings = Settings(
        STORAGE_DIR=str(tmp_path / "storage"),
        DATABASE_PATH=str(tmp_path / "rtsp.db"),
        RTSP_OPEN_TIMEOUT_MS=1000,
        RTSP_READ_TIMEOUT_MS=1000,
    )
    db = Database(settings.resolved_database_path)
    detector: Any = _UnitTestDetector()
    secret_url = "rtsp://admin:TopSecretPW@127.0.0.1:1/unreachable"
    db.create_inspection(
        inspection_id="rtsp-fail-1",
        source_type="rtsp",
        source_name="rtsp://***@127.0.0.1:1/unreachable",
        status="queued",
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker="botsort.yaml",
        model_checkpoint="test_double",
    )

    process_video_inspection(
        inspection_id="rtsp-fail-1",
        source=secret_url,
        source_type="rtsp",
        detector=detector,
        database=db,
        settings=settings,
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker_config="botsort.yaml",
        stop_event=threading.Event(),
        on_frame=lambda _jpg, _fps: None,
    )

    record = db.get_inspection("rtsp-fail-1")
    assert record is not None
    assert record["status"] == "failed"
    assert record["error_message"] is not None
    assert "TopSecretPW" not in record["error_message"]
