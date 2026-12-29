"""Single-active-inspection orchestrator managing background worker and MJPEG frames."""

from __future__ import annotations

import logging
import threading
import uuid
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

        self._latest_frames: dict[str, bytes] = {}
        self._frame_versions: dict[str, int] = {}

    @property
    def active_inspection_id(self) -> str | None:
        with self._lock:
            return self._active_id

    @property
    def active_processing_fps(self) -> float:
        with self._lock:
            return self._active_fps if self._active_id is not None else 0.0

    def _on_frame(self, inspection_id: str, jpeg_bytes: bytes, processing_fps: float) -> None:
        with self._lock:
            if self._active_id == inspection_id:
                self._active_fps = processing_fps
        with self._frame_condition:
            self._latest_frames[inspection_id] = jpeg_bytes
            self._frame_versions[inspection_id] = self._frame_versions.get(inspection_id, 0) + 1
            # Keep only the most recent 5 preview frames in memory to bound RAM.
            if len(self._latest_frames) > 5:
                oldest_key = next(iter(self._latest_frames))
                if oldest_key != inspection_id:
                    self._latest_frames.pop(oldest_key, None)
                    self._frame_versions.pop(oldest_key, None)
            self._frame_condition.notify_all()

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
        self.detector.ensure_ready()

        conf = confidence_threshold if confidence_threshold is not None else self.settings.confidence_threshold
        sample_fps = frame_sample_fps if frame_sample_fps is not None else self.settings.frame_sample_fps
        tracker_name = tracker if tracker else self.settings.tracker
        tracker_resolved = resolve_tracker_config(tracker_name)

        inspection_id = str(uuid.uuid4())
        stop_event = threading.Event()

        with self._lock:
            if self._active_id is not None:
                raise InspectionBusyError(
                    f"Another inspection ({self._active_id}) is already running. "
                    "Stop the active inspection before starting a new one."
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
            self._active_fps = 0.0

        def worker() -> None:
            try:
                process_video_inspection(
                    inspection_id=inspection_id,
                    source=source,
                    source_type=source_type,
                    detector=self.detector,
                    database=self.database,
                    settings=self.settings,
                    confidence_threshold=conf,
                    frame_sample_fps=sample_fps,
                    tracker_config=tracker_resolved,
                    stop_event=stop_event,
                    on_frame=lambda jpg, fps: self._on_frame(inspection_id, jpg, fps),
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
            self._active_thread = thread
        thread.start()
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
            thread.join(timeout=5.0)

    def get_latest_frame(self, inspection_id: str) -> bytes | None:
        with self._frame_condition:
            return self._latest_frames.get(inspection_id)

    def mjpeg_stream(self, inspection_id: str) -> Generator[bytes, None, None]:
        """Yield multipart MJPEG chunks as frames arrive until the inspection finishes."""
        last_version = -1
        while True:
            with self._frame_condition:
                current_version = self._frame_versions.get(inspection_id, 0)
                active_matches = self.active_inspection_id == inspection_id

                if current_version == last_version and active_matches:
                    self._frame_condition.wait(timeout=1.0)
                    current_version = self._frame_versions.get(inspection_id, 0)
                    active_matches = self.active_inspection_id == inspection_id

                frame = self._latest_frames.get(inspection_id)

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
                # Emit one final frame if available and exit stream cleanly.
                if frame is not None and last_version == -1:
                    yield (
                        b"--frame\r\n"
                        b"Content-Type: image/jpeg\r\n"
                        + f"Content-Length: {len(frame)}\r\n\r\n".encode("ascii")
                        + frame
                        + b"\r\n"
                    )
                break
