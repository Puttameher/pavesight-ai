"""Single-active-inspection orchestrator managing background worker and live frames."""

from __future__ import annotations

import logging
import threading
import uuid
from collections import OrderedDict
from collections.abc import Generator
from pathlib import Path
from typing import Any

from app.config import Settings, mask_rtsp_url
from app.database import Database
from app.services.detector import RoadDamageDetector
from app.services.tracker import resolve_tracker_config
from app.services.video_processor import process_video_inspection

logger = logging.getLogger(__name__)


class InspectionBusyError(RuntimeError):
    """Raised when attempting to start a second concurrent inspection."""


class InspectionManager:
    """Coordinates one background inspection job at a time and serves live preview frames."""

    def __init__(self, settings: Settings, database: Database, detector: RoadDamageDetector) -> None:
        self.settings = settings
        self.database = database
        self.detector = detector

        self._lock = threading.Lock()
        self._frame_condition = threading.Condition()

        self._active_id: str | None = None
        self._active_thread: threading.Thread | None = None
        self._stop_event: threading.Event | None = None
        self._active_fps: float = 0.0

        self._latest_frames: OrderedDict[str, bytes] = OrderedDict()
        self._frame_versions: dict[str, int] = {}
        self._overlay_frames: OrderedDict[str, list[dict[str, Any]]] = OrderedDict()
        self._overlay_meta: dict[str, dict[str, Any]] = {}

    @property
    def active_inspection_id(self) -> str | None:
        with self._lock:
            return self._active_id

    @property
    def is_busy(self) -> bool:
        with self._lock:
            return self._active_id is not None

    @property
    def active_processing_fps(self) -> float:
        with self._lock:
            return self._active_fps if self._active_id is not None else 0.0

    def reload_model(self) -> dict[str, Any]:
        """Atomically reload model weights only when no inspection is running."""
        with self._lock:
            if self._active_id is not None:
                raise InspectionBusyError(
                    "The detection engine cannot be restarted while an inspection is in progress."
                )
            return self.detector.load()

    def _on_frame(self, inspection_id: str, jpeg_bytes: bytes, processing_fps: float) -> None:
        with self._lock:
            if self._active_id == inspection_id:
                self._active_fps = processing_fps
        with self._frame_condition:
            self._latest_frames[inspection_id] = jpeg_bytes
            self._latest_frames.move_to_end(inspection_id)
            self._frame_versions[inspection_id] = self._frame_versions.get(inspection_id, 0) + 1
            while len(self._latest_frames) > 5:
                oldest_key, _ = self._latest_frames.popitem(last=False)
                self._frame_versions.pop(oldest_key, None)
            self._frame_condition.notify_all()

    def _on_overlay_frame(
        self,
        inspection_id: str,
        *,
        frame_number: int,
        timestamp_seconds: float,
        video_width: int,
        video_height: int,
        frames_processed: int,
        total_frames: int | None,
        detections: list[dict[str, Any]],
    ) -> None:
        with self._frame_condition:
            bucket = self._overlay_frames.get(inspection_id)
            if bucket is None:
                bucket = []
                self._overlay_frames[inspection_id] = bucket
            else:
                self._overlay_frames.move_to_end(inspection_id)
            if len(bucket) < 1500:
                bucket.append(
                    {
                        "frame_number": int(frame_number),
                        "timestamp_seconds": float(timestamp_seconds),
                        "detections": detections,
                    }
                )
            self._overlay_meta[inspection_id] = {
                "video_width": int(video_width),
                "video_height": int(video_height),
                "frames_processed": int(frames_processed),
                "total_frames": int(total_frames) if total_frames is not None else None,
                "scanned_until_seconds": float(timestamp_seconds),
            }
            while len(self._overlay_frames) > 5:
                oldest_key, _ = self._overlay_frames.popitem(last=False)
                self._overlay_meta.pop(oldest_key, None)

    def get_overlay_since(self, inspection_id: str, since_frame: int = -1) -> dict[str, Any]:
        with self._frame_condition:
            meta = dict(self._overlay_meta.get(inspection_id) or {})
            bucket = self._overlay_frames.get(inspection_id)
            if bucket is None:
                new_frames: list[dict[str, Any]] = []
            else:
                new_frames = [f for f in bucket if f["frame_number"] > since_frame]
        return {
            "video_width": meta.get("video_width"),
            "video_height": meta.get("video_height"),
            "frames_processed": meta.get("frames_processed", 0),
            "total_frames": meta.get("total_frames"),
            "scanned_until_seconds": meta.get("scanned_until_seconds", 0.0),
            "frames": new_frames,
        }

    def _start_job(
        self,
        *,
        source: str,
        source_type: str,
        display_source_name: str,
        confidence_threshold: float | None,
        frame_sample_fps: float | None,
        tracker: str | None,
    ) -> dict[str, Any]:
        conf = confidence_threshold if confidence_threshold is not None else self.settings.confidence_threshold
        sample_fps = frame_sample_fps if frame_sample_fps is not None else self.settings.frame_sample_fps
        tracker_name = tracker if tracker else self.settings.tracker
        tracker_resolved = resolve_tracker_config(tracker_name)

        inspection_id = str(uuid.uuid4())
        stop_event = threading.Event()

        def worker() -> None:
            try:
                process_video_inspection(
                    inspection_id=inspection_id,
                    source=source,
                    source_type=source_type,
                    display_source_name=display_source_name,
                    detector=self.detector,
                    database=self.database,
                    settings=self.settings,
                    confidence_threshold=conf,
                    frame_sample_fps=sample_fps,
                    tracker_config=tracker_resolved,
                    stop_event=stop_event,
                    on_frame=lambda jpg, fps: self._on_frame(inspection_id, jpg, fps),
                    on_overlay_frame=lambda **payload: self._on_overlay_frame(inspection_id, **payload),
                )
            finally:
                with self._lock:
                    if self._active_id == inspection_id:
                        self._active_id = None
                        self._stop_event = None
                        self._active_thread = None
                        self._active_fps = 0.0
                with self._frame_condition:
                    self._frame_condition.notify_all()

        thread = threading.Thread(target=worker, name=f"inspection-{inspection_id[:8]}", daemon=True)

        with self._lock:
            self.detector.ensure_ready()
            if self._active_id is not None:
                raise InspectionBusyError(
                    "Another inspection is already in progress. Please wait for it to finish before starting a new one."
                )

            record = self.database.create_inspection(
                inspection_id=inspection_id,
                source_type=source_type,
                source_name=display_source_name,
                status="queued",
                confidence_threshold=conf,
                frame_sample_fps=sample_fps,
                tracker=tracker_name,
                model_checkpoint=self.detector.checkpoint_filename,
            )
            self._active_id = inspection_id
            self._stop_event = stop_event
            self._active_thread = thread
            self._active_fps = 0.0

            try:
                thread.start()
            except Exception:
                self._active_id = None
                self._stop_event = None
                self._active_thread = None
                self._active_fps = 0.0
                try:
                    self.database.finalize_inspection(
                        inspection_id,
                        status="failed",
                        duration_seconds=0.0,
                        frames_processed=0,
                        processing_fps=0.0,
                        inference_fps=0.0,
                        total_frame_detections=0,
                        unique_tracked_objects=0,
                        untracked_frame_detections=0,
                        error_message="Unable to start the inspection worker. Please try again.",
                    )
                except Exception:
                    logger.exception("Failed to mark inspection %s failed after start error.", inspection_id)
                raise

        return record

    def start_upload_inspection(
        self,
        *,
        video_path: Path,
        original_filename: str,
        confidence_threshold: float | None = None,
        frame_sample_fps: float | None = None,
        tracker: str | None = None,
    ) -> dict[str, Any]:
        return self._start_job(
            source=str(video_path),
            source_type="upload",
            display_source_name=original_filename,
            confidence_threshold=confidence_threshold,
            frame_sample_fps=frame_sample_fps,
            tracker=tracker,
        )

    def start_rtsp_inspection(
        self,
        *,
        stream_url: str,
        confidence_threshold: float | None = None,
        frame_sample_fps: float | None = None,
        tracker: str | None = None,
    ) -> dict[str, Any]:
        masked = mask_rtsp_url(stream_url)
        return self._start_job(
            source=stream_url,
            source_type="rtsp",
            display_source_name=masked,
            confidence_threshold=confidence_threshold,
            frame_sample_fps=frame_sample_fps,
            tracker=tracker,
        )

    def stop_inspection(self, inspection_id: str) -> tuple[bool, bool]:
        """Request graceful stop. Returns (was_active, stop_signaled)."""
        with self._lock:
            if self._active_id != inspection_id or self._stop_event is None:
                return False, False
            self._stop_event.set()
            return True, True

    def shutdown(self) -> None:
        """Signal any active worker to stop during server shutdown."""
        thread: threading.Thread | None = None
        with self._lock:
            if self._stop_event is not None:
                self._stop_event.set()
            thread = self._active_thread
        if thread is not None and thread.is_alive():
            thread.join(timeout=8.0)
        with self._frame_condition:
            self._frame_condition.notify_all()

    def get_latest_frame(self, inspection_id: str) -> bytes | None:
        with self._frame_condition:
            frame = self._latest_frames.get(inspection_id)
            if frame is not None:
                self._latest_frames.move_to_end(inspection_id)
            return frame

    def mjpeg_stream(self, inspection_id: str) -> Generator[bytes, None, None]:
        """Yield multipart MJPEG chunks as frames arrive until the inspection finishes."""
        last_version = -1
        while True:
            active_matches = self.active_inspection_id == inspection_id
            with self._frame_condition:
                current_version = self._frame_versions.get(inspection_id, 0)
                if current_version == last_version and active_matches:
                    self._frame_condition.wait(timeout=1.0)
                    current_version = self._frame_versions.get(inspection_id, 0)
                frame = self._latest_frames.get(inspection_id)

            active_matches = self.active_inspection_id == inspection_id

            if frame is not None and current_version != last_version:
                last_version = current_version
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n"
                    + f"Content-Length: {len(frame)}\r\n\r\n".encode("ascii")
                    + frame
                    + b"\r\n"
                )

            if not active_matches:
                break
