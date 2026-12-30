"""OpenCV video ingestion, frame sampling, bounding-box annotation, and MP4 encoding."""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from app.config import Settings, mask_rtsp_url, redact_secrets_in_text
from app.database import Database
from app.services.detector import DetectionPrediction, RoadDamageDetector

logger = logging.getLogger(__name__)

# Colorblind-considerate BGR colors matching frontend UI palette.
CLASS_COLORS_BGR: dict[str, tuple[int, int, int]] = {
    "D00": (195, 181, 76),   # #4CB5C3 muted cyan — Longitudinal crack
    "D10": (75, 184, 229),   # #E5B84B survey amber — Transverse crack
    "D20": (77, 131, 230),   # #E6834D warning ochre — Alligator crack
    "D40": (82, 82, 224),    # #E05252 hazard red — Pothole
    "D50": (53, 241, 198),   # #C6F135 electric lime — Repair patch
}
DEFAULT_BOX_COLOR_BGR = (53, 241, 198)  # electric lime


def _color_for_class(class_name: str) -> tuple[int, int, int]:
    if class_name in CLASS_COLORS_BGR:
        return CLASS_COLORS_BGR[class_name]
    upper = class_name.strip().upper()
    if upper in CLASS_COLORS_BGR:
        return CLASS_COLORS_BGR[upper]
    lower = class_name.strip().lower()
    if "pothole" in lower:
        return CLASS_COLORS_BGR["D40"]
    if "alligator" in lower:
        return CLASS_COLORS_BGR["D20"]
    if "transverse" in lower:
        return CLASS_COLORS_BGR["D10"]
    if "longitudinal" in lower:
        return CLASS_COLORS_BGR["D00"]
    return DEFAULT_BOX_COLOR_BGR


def annotate_frame(
    frame: np.ndarray,
    predictions: list[DetectionPrediction],
    *,
    frame_number: int,
    timestamp_seconds: float,
    processing_fps: float,
) -> np.ndarray:
    """Draw legible bounding boxes, class labels, confidence, track ID, and HUD strip."""
    annotated = frame.copy()
    height, width = annotated.shape[:2]
    scale_base = max(0.45, min(0.85, min(width, height) / 1100.0))
    thickness = max(2, int(round(min(width, height) / 360.0)))

    for pred in predictions:
        color = _color_for_class(pred.class_name)
        x1 = max(0, min(width - 1, int(round(pred.x1))))
        y1 = max(0, min(height - 1, int(round(pred.y1))))
        x2 = max(0, min(width - 1, int(round(pred.x2))))
        y2 = max(0, min(height - 1, int(round(pred.y2))))

        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)

        track_part = f" #{pred.track_id}" if pred.track_id is not None else ""
        friendly = (pred.display_name or pred.class_name).strip()
        label = f"{friendly}{track_part}  {pred.confidence * 100:.0f}%"

        font = cv2.FONT_HERSHEY_SIMPLEX
        text_size, baseline = cv2.getTextSize(label, font, scale_base, max(1, thickness - 1))
        text_w, text_h = text_size
        pad_x = 6
        pad_y = 4

        label_top = y1 - text_h - baseline - pad_y * 2
        if label_top < 0:
            label_top = y1
        label_bottom = min(height - 1, label_top + text_h + baseline + pad_y * 2)
        label_right = min(width - 1, x1 + text_w + pad_x * 2)

        cv2.rectangle(annotated, (x1, label_top), (label_right, label_bottom), color, cv2.FILLED)
        cv2.putText(
            annotated,
            label,
            (x1 + pad_x, label_bottom - baseline - pad_y),
            font,
            scale_base,
            (14, 17, 20),  # dark charcoal text for high contrast against bright labels
            max(1, thickness - 1),
            cv2.LINE_AA,
        )

    # Compact plain-English overlay strip in top-left corner.
    mins = int(max(0.0, timestamp_seconds) // 60)
    secs = max(0.0, timestamp_seconds) % 60
    issue_word = "issue" if len(predictions) == 1 else "issues"
    hud_text = f"PaveSight AI  |  {mins:02d}:{secs:04.1f}  |  {len(predictions)} {issue_word}"
    font = cv2.FONT_HERSHEY_SIMPLEX
    hud_scale = max(0.42, min(0.62, width / 1800.0))
    (tw, th), tb = cv2.getTextSize(hud_text, font, hud_scale, 1)
    overlay = annotated.copy()
    cv2.rectangle(overlay, (10, 10), (10 + tw + 16, 10 + th + tb + 12), (14, 17, 20), cv2.FILLED)
    cv2.addWeighted(overlay, 0.72, annotated, 0.28, 0, annotated)
    cv2.putText(
        annotated,
        hud_text,
        (18, 10 + th + 6),
        font,
        hud_scale,
        (232, 237, 242),
        1,
        cv2.LINE_AA,
    )
    return annotated


def encode_jpeg(frame: np.ndarray, quality: int = 80) -> bytes | None:
    """Encode a BGR frame to JPEG bytes for MJPEG streaming."""
    ok, buffer = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), int(quality)])
    if not ok:
        return None
    return buffer.tobytes()


def open_video_writer(
    output_path: Path,
    fps: float,
    width: int,
    height: int,
) -> tuple[cv2.VideoWriter, str]:
    """Open an MP4 VideoWriter probing browser-friendly H.264 before falling back to mp4v."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    safe_fps = float(fps) if 1.0 <= fps <= 60.0 else 5.0
    test_frame = np.zeros((height, width, 3), dtype=np.uint8)

    candidate_codecs = ("avc1", "H264", "mp4v")
    for codec in candidate_codecs:
        probe_path = output_path.with_name(f".probe_{codec}_{output_path.name}")
        try:
            fourcc = cv2.VideoWriter_fourcc(*codec)
            probe_writer = cv2.VideoWriter(str(probe_path), fourcc, safe_fps, (width, height))
            if not probe_writer.isOpened():
                probe_writer.release()
                continue
            probe_writer.write(test_frame)
            probe_writer.release()
            if probe_path.exists() and probe_path.stat().st_size > 100:
                writer = cv2.VideoWriter(str(output_path), fourcc, safe_fps, (width, height))
                if writer.isOpened():
                    return writer, codec
                writer.release()
        except Exception as exc:
            logger.debug("Codec probe '%s' failed: %s", codec, exc)
        finally:
            if probe_path.exists():
                try:
                    probe_path.unlink()
                except OSError:
                    pass

    raise RuntimeError(
        "Unable to initialize video encoding for this inspection. Please try again later."
    )


def _transcode_h264_faststart(output_path: Path, current_codec: str | None) -> tuple[str | None, bool]:
    """Transcode MPEG-4 output to H.264 (+faststart) when ffmpeg is available for inline browser playback."""
    import shutil
    import subprocess

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg or not output_path.exists():
        return current_codec, False

    tmp_path = output_path.with_suffix(".h264.mp4")
    try:
        if current_codec in {"avc1", "H264"}:
            cmd = [ffmpeg, "-y", "-i", str(output_path), "-c", "copy", "-movflags", "+faststart", str(tmp_path)]
        else:
            cmd = [
                ffmpeg,
                "-y",
                "-i",
                str(output_path),
                "-vf",
                "scale=trunc(iw/2)*2:trunc(ih/2)*2",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "23",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(tmp_path),
            ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=300, check=False)
        if res.returncode == 0 and tmp_path.exists() and tmp_path.stat().st_size > 0:
            tmp_path.replace(output_path)
            return "avc1", True
        err_tail = (res.stderr or b"").decode("utf-8", errors="ignore")[-300:]
        logger.warning("ffmpeg transcode exited with %s: %s", res.returncode, err_tail)
    except Exception as exc:
        logger.warning("ffmpeg faststart transcode skipped: %s", exc)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
    return current_codec, False


def _open_capture(source: str, source_type: str, settings: Settings) -> cv2.VideoCapture:
    """Open an uploaded video file or RTSP stream with safe timeout parameters."""
    if source_type == "rtsp":
        params: list[int] = []
        if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
            params.extend([cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, int(settings.rtsp_open_timeout_ms)])
        if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
            params.extend([cv2.CAP_PROP_READ_TIMEOUT_MSEC, int(settings.rtsp_read_timeout_ms)])
        # Never fall back to untimed cv2.VideoCapture(source) for RTSP.
        if params:
            return cv2.VideoCapture(source, cv2.CAP_FFMPEG, params)
        return cv2.VideoCapture(source, cv2.CAP_FFMPEG)
    return cv2.VideoCapture(source)


def _open_ffmpeg_frame_pipe(
    source: str,
    *,
    sample_fps: float,
    out_w: int,
    out_h: int,
) -> Any | None:
    """Spawn ffmpeg to decode, sample, and downscale an uploaded video in fast C/SIMD code."""
    import shutil
    import subprocess

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    cmd = [
        ffmpeg,
        "-loglevel",
        "error",
        "-i",
        source,
        "-vf",
        f"fps={sample_fps:.4f},scale={out_w}:{out_h}:flags=fast_bilinear",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "pipe:1",
    ]
    try:
        return subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=out_w * out_h * 3 * 2)
    except Exception as exc:
        logger.debug("ffmpeg pipe unavailable, falling back to OpenCV capture: %s", exc)
        return None


def _read_exact(stream: Any, size: int) -> bytes:
    chunks: list[bytes] = []
    remaining = size
    while remaining > 0:
        chunk = stream.read(remaining)
        if not chunk:
            break
        chunks.append(chunk)
        remaining -= len(chunk)
    return b"".join(chunks)


def process_video_inspection(
    *,
    inspection_id: str,
    source: str,
    source_type: str,
    display_source_name: str | None = None,
    detector: RoadDamageDetector,
    database: Database,
    settings: Settings,
    confidence_threshold: float,
    frame_sample_fps: float,
    tracker_config: str,
    stop_event: threading.Event,
    on_frame: Callable[[bytes, float], None],
    on_overlay_frame: Callable[..., None] | None = None,
) -> None:
    """Execute the end-to-end OpenCV -> YOLO -> BoT-SORT -> Annotation -> DB pipeline."""
    safe_source = (
        mask_rtsp_url(display_source_name or source)
        if source_type == "rtsp"
        else (display_source_name or Path(source).name)
    )
    output_path = settings.processed_dir / f"{inspection_id}.mp4"
    cap: cv2.VideoCapture | None = None
    writer: cv2.VideoWriter | None = None
    output_codec: str | None = None

    start_wall = time.perf_counter()
    total_inference_time = 0.0
    frames_processed = 0
    total_frame_detections = 0
    untracked_frame_detections = 0
    seen_track_ids: set[int] = set()
    pending_detections: list[dict[str, Any]] = []
    flush_failed = False

    processing_fps = 0.0
    inference_fps = 0.0
    last_db_progress_update = 0.0
    duration_seconds = 0.0
    final_status = "completed"
    error_message: str | None = None
    saved_video_path: str | None = None

    class PublicPipelineError(RuntimeError):
        pass

    try:
        detector.ensure_ready()
        detector.reset_tracker()
        database.update_inspection_metadata(inspection_id, status="processing")

        cap = _open_capture(source, source_type, settings)
        if not cap.isOpened():
            if source_type == "rtsp":
                raise PublicPipelineError(
                    f"Unable to connect to stream '{safe_source}'. Verify the URL and stream availability."
                )
            raise PublicPipelineError(
                f"Unable to open video '{safe_source}'. The file may be corrupt or unsupported."
            )

        raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        video_fps = raw_fps if 0.5 <= raw_fps <= 120.0 else 25.0
        video_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        video_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        raw_total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        total_frames = raw_total_frames if (source_type == "upload" and raw_total_frames > 0) else None

        database.update_inspection_metadata(
            inspection_id,
            total_frames=total_frames,
            video_fps=video_fps,
            video_width=video_width or None,
            video_height=video_height or None,
        )

        frame_step = max(1, int(round(video_fps / max(0.5, frame_sample_fps))))
        output_fps = max(1.0, min(30.0, video_fps / frame_step if source_type == "upload" else frame_sample_fps))
        min_rtsp_interval = 1.0 / max(0.5, frame_sample_fps)

        # Compute target even-dimensioned frame size (capped at 1280px) up front so
        # ffmpeg can decode, sample, and downscale 4K uploads far faster than OpenCV grab().
        target_w, target_h = video_width, video_height
        ffmpeg_proc: Any | None = None
        if source_type == "upload" and video_width > 0 and video_height > 0:
            max_dim = max(video_width, video_height)
            scale = min(1.0, 1280.0 / float(max_dim))
            target_w = max(2, int(round(video_width * scale)) // 2 * 2)
            target_h = max(2, int(round(video_height * scale)) // 2 * 2)
            ffmpeg_proc = _open_ffmpeg_frame_pipe(
                source,
                sample_fps=output_fps,
                out_w=target_w,
                out_h=target_h,
            )
            if ffmpeg_proc is not None:
                logger.info(
                    "Using fast ffmpeg pipe for %s (%dx%d -> %dx%d @ %.2f fps)",
                    safe_source,
                    video_width,
                    video_height,
                    target_w,
                    target_h,
                    output_fps,
                )
                cap.release()
                cap = None

        frame_index = -1
        last_rtsp_sample_time = 0.0
        consecutive_failures = 0
        expected_bytes = target_w * target_h * 3

        try:
            while not stop_event.is_set():
                if ffmpeg_proc is not None and ffmpeg_proc.stdout is not None:
                    raw_buf = _read_exact(ffmpeg_proc.stdout, expected_bytes)
                    if len(raw_buf) < expected_bytes:
                        break
                    frame = np.frombuffer(raw_buf, dtype=np.uint8).reshape((target_h, target_w, 3)).copy()
                    ok = True
                    frame_index = int(round((frames_processed / output_fps) * video_fps))
                elif source_type == "upload":
                    assert cap is not None
                    grabbed = cap.grab()
                    if not grabbed:
                        break
                    frame_index += 1
                    if frame_index % frame_step != 0:
                        continue
                    ok, frame = cap.retrieve()
                else:
                    assert cap is not None
                    ok, frame = cap.read()
                    frame_index += 1

                if not ok or frame is None or frame.size == 0:
                    consecutive_failures += 1
                    if source_type == "upload":
                        if frames_processed == 0 and consecutive_failures >= 5:
                            raise PublicPipelineError(f"Could not decode any valid frames from '{safe_source}'.")
                        if consecutive_failures >= 20:
                            logger.warning("Stopping upload inspection %s after 20 corrupt frames.", inspection_id)
                            break
                        continue
                    if consecutive_failures >= settings.rtsp_max_consecutive_failures:
                        if frames_processed == 0:
                            raise PublicPipelineError(
                                f"Stream '{safe_source}' opened but delivered no readable frames."
                            )
                        raise PublicPipelineError(
                            f"Lost connection to stream '{safe_source}' after repeated read failures."
                        )
                    time.sleep(0.05)
                    continue

                consecutive_failures = 0

                if source_type == "rtsp":
                    now_mono = time.perf_counter()
                    if last_rtsp_sample_time > 0.0 and (now_mono - last_rtsp_sample_time) < min_rtsp_interval:
                        continue
                    last_rtsp_sample_time = now_mono

                h, w = frame.shape[:2]
                max_dim = max(w, h)
                if max_dim > 1280 or (w % 2 != 0) or (h % 2 != 0):
                    scale = min(1.0, 1280.0 / float(max_dim))
                    new_w = max(2, int(round(w * scale)) // 2 * 2)
                    new_h = max(2, int(round(h * scale)) // 2 * 2)
                    if new_w != w or new_h != h:
                        frame = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_AREA)
                        h, w = new_h, new_w

                if writer is None:
                    video_width, video_height = w, h
                    writer, output_codec = open_video_writer(output_path, output_fps, w, h)
                    database.update_inspection_metadata(
                        inspection_id,
                        video_width=w,
                        video_height=h,
                        output_codec=output_codec,
                    )

                if ffmpeg_proc is not None:
                    timestamp_seconds = frames_processed / output_fps
                elif source_type == "upload" and cap is not None:
                    pos_msec = float(cap.get(cv2.CAP_PROP_POS_MSEC) or 0.0)
                    timestamp_seconds = (pos_msec / 1000.0) if pos_msec > 0 else (frame_index / video_fps)
                else:
                    timestamp_seconds = max(0.0, time.perf_counter() - start_wall)
                duration_seconds = max(duration_seconds, timestamp_seconds)

                predictions, infer_elapsed = detector.detect_and_track(
                    frame,
                    confidence_threshold=confidence_threshold,
                    image_size=settings.inference_image_size,
                    tracker_config=tracker_config,
                )

                frames_processed += 1
                total_inference_time += infer_elapsed
                elapsed_wall = max(1e-6, time.perf_counter() - start_wall)
                processing_fps = frames_processed / elapsed_wall
                inference_fps = frames_processed / max(1e-6, total_inference_time)

                for pred in predictions:
                    total_frame_detections += 1
                    if pred.track_id is None:
                        untracked_frame_detections += 1
                    else:
                        seen_track_ids.add(pred.track_id)
                    pending_detections.append(
                        {
                            "frame_number": frame_index,
                            "timestamp_seconds": timestamp_seconds,
                            "track_id": pred.track_id,
                            "class_name": pred.class_name,
                            "confidence": pred.confidence,
                            "x1": pred.x1,
                            "y1": pred.y1,
                            "x2": pred.x2,
                            "y2": pred.y2,
                        }
                    )

                annotated = annotate_frame(
                    frame,
                    predictions,
                    frame_number=frame_index,
                    timestamp_seconds=timestamp_seconds,
                    processing_fps=processing_fps,
                )

                if annotated.shape[1] != video_width or annotated.shape[0] != video_height:
                    annotated = cv2.resize(annotated, (video_width, video_height), interpolation=cv2.INTER_AREA)

                writer.write(annotated)
                preview_frame = annotated
                if annotated.shape[1] > 960:
                    preview_h = max(2, int(round(annotated.shape[0] * (960.0 / float(annotated.shape[1])))))
                    preview_frame = cv2.resize(annotated, (960, preview_h), interpolation=cv2.INTER_AREA)
                jpeg_bytes = encode_jpeg(preview_frame, quality=min(settings.jpeg_preview_quality, 72))
                if jpeg_bytes is not None:
                    on_frame(jpeg_bytes, processing_fps)

                if on_overlay_frame is not None:
                    on_overlay_frame(
                        frame_number=frame_index,
                        timestamp_seconds=timestamp_seconds,
                        video_width=video_width,
                        video_height=video_height,
                        frames_processed=frames_processed,
                        total_frames=total_frames,
                        detections=[
                            {
                                "class_name": pred.class_name,
                                "display_name": pred.display_name,
                                "track_id": pred.track_id,
                                "confidence": round(pred.confidence, 4),
                                "x1": round(pred.x1, 1),
                                "y1": round(pred.y1, 1),
                                "x2": round(pred.x2, 1),
                                "y2": round(pred.y2, 1),
                            }
                            for pred in predictions
                        ],
                    )

                if len(pending_detections) >= 25 or (time.perf_counter() - last_db_progress_update) >= 1.0:
                    if pending_detections:
                        database.insert_detections_batch(inspection_id, pending_detections)
                        pending_detections.clear()
                    database.update_inspection_progress(
                        inspection_id,
                        duration_seconds=duration_seconds if source_type == "upload" else elapsed_wall,
                        frames_processed=frames_processed,
                        processing_fps=processing_fps,
                        inference_fps=inference_fps,
                        total_frame_detections=total_frame_detections,
                        unique_tracked_objects=len(seen_track_ids),
                        untracked_frame_detections=untracked_frame_detections,
                    )
                    last_db_progress_update = time.perf_counter()
        finally:
            if ffmpeg_proc is not None:
                try:
                    if ffmpeg_proc.stdout is not None:
                        ffmpeg_proc.stdout.close()
                    if ffmpeg_proc.poll() is None:
                        ffmpeg_proc.terminate()
                        ffmpeg_proc.wait(timeout=3.0)
                except Exception:
                    try:
                        ffmpeg_proc.kill()
                    except Exception:
                        pass

        if stop_event.is_set():
            final_status = "stopped"
        elif frames_processed == 0:
            raise PublicPipelineError(f"No readable frames were found in '{safe_source}'.")
        else:
            final_status = "completed"

    except PublicPipelineError as exc:
        final_status = "failed"
        error_message = redact_secrets_in_text(str(exc), source if source_type == "rtsp" else None)
        logger.error("Inspection %s failed (%s): %s", inspection_id, safe_source, error_message)
    except Exception as exc:
        final_status = "failed"
        safe_detail = redact_secrets_in_text(str(exc), source if source_type == "rtsp" else None)
        logger.error("Inspection %s crashed (%s): %s", inspection_id, safe_source, safe_detail)
        error_message = "An unexpected error occurred while analyzing this footage. Please try again."
    finally:
        if cap is not None:
            try:
                cap.release()
            except Exception:
                logger.exception("Failed to release capture for %s", inspection_id)
        if writer is not None:
            try:
                writer.release()
            except Exception:
                logger.exception("Failed to release video writer for %s", inspection_id)

        if pending_detections:
            try:
                database.insert_detections_batch(inspection_id, pending_detections)
            except Exception:
                flush_failed = True
                logger.exception("Failed to flush remaining detections for %s", inspection_id)
            pending_detections.clear()

        if frames_processed > 0 and output_path.exists() and output_path.stat().st_size > 0:
            output_codec, _ = _transcode_h264_faststart(output_path, output_codec)
            saved_video_path = str(output_path)
        elif output_path.exists() and frames_processed == 0:
            try:
                output_path.unlink()
            except OSError:
                pass

        # Clean up raw uploaded source file once processing completes to bound storage use.
        if source_type == "upload":
            try:
                src_path = Path(source).resolve()
                if src_path.is_relative_to(settings.uploads_dir.resolve()) and src_path.exists():
                    src_path.unlink()
            except OSError:
                logger.debug("Could not remove processed upload file %s", source)

        elapsed_total = max(1e-6, time.perf_counter() - start_wall)
        if frames_processed > 0:
            processing_fps = frames_processed / elapsed_total
            inference_fps = frames_processed / max(1e-6, total_inference_time)

        final_duration = duration_seconds if (source_type == "upload" and duration_seconds > 0) else elapsed_total
        if final_status == "failed" and frames_processed == 0:
            final_duration = 0.0

        # Reconcile totals against DB if the final batch flush failed.
        if flush_failed:
            try:
                reconciled = database.get_inspection(inspection_id)
                if reconciled is not None:
                    total_frame_detections = reconciled["total_frame_detections"]
                    seen_count = reconciled["unique_tracked_objects"]
                    untracked_frame_detections = reconciled["untracked_frame_detections"]
                else:
                    seen_count = len(seen_track_ids)
            except Exception:
                seen_count = len(seen_track_ids)
        else:
            seen_count = len(seen_track_ids)

        try:
            database.finalize_inspection(
                inspection_id,
                status=final_status,
                duration_seconds=final_duration,
                frames_processed=frames_processed,
                processing_fps=processing_fps,
                inference_fps=inference_fps,
                total_frame_detections=total_frame_detections,
                unique_tracked_objects=seen_count,
                untracked_frame_detections=untracked_frame_detections,
                annotated_video_path=saved_video_path,
                output_codec=output_codec,
                error_message=error_message,
            )
        except Exception:
            logger.exception("Failed to finalize inspection %s", inspection_id)
