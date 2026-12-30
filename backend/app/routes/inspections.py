"""REST and live-stream API routes for PaveSight AI."""

from __future__ import annotations

import logging
import uuid
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse

from app.config import get_display_name, safe_filename, validate_rtsp_url
from app.models import (
    DashboardSummaryResponse,
    HealthResponse,
    InspectionDetail,
    InspectionListResponse,
    InspectionSummary,
    LiveOverlayResponse,
    ModelStatusResponse,
    PaginatedDetectionsResponse,
    RtspInspectionRequest,
    StorageInfoResponse,
)
from app.services.detector import ModelNotReadyError
from app.services.inspection_manager import InspectionBusyError
from app.services.reporting import build_csv_report, build_json_report

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["PaveSight AI"])


def _strip_internal_fields(record: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(record)
    cleaned.pop("annotated_video_path", None)
    return cleaned


def _resolve_safe_processed_path(video_path_str: str | None, processed_dir: Path) -> Path | None:
    if not video_path_str:
        return None
    try:
        candidate = Path(video_path_str).resolve()
        if candidate.is_relative_to(processed_dir.resolve()) and candidate.exists():
            return candidate
    except OSError:
        return None
    return None


@router.get("/health", response_model=HealthResponse)
def get_health(request: Request) -> HealthResponse:
    settings = request.app.state.settings
    db = request.app.state.db
    detector = request.app.state.detector
    manager = request.app.state.manager

    summary = db.get_dashboard_summary(active_processing_fps=manager.active_processing_fps)
    active_id = manager.active_inspection_id
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        model=ModelStatusResponse(**detector.get_status()),
        busy=active_id is not None,
        active_inspection_id=active_id,
        storage=StorageInfoResponse(
            max_upload_mb=settings.max_upload_mb,
            allowed_extensions=settings.allowed_extensions_list,
        ),
        summary=DashboardSummaryResponse(**summary),
    )


@router.post("/model/reload", response_model=ModelStatusResponse)
def reload_model(request: Request) -> ModelStatusResponse:
    manager = request.app.state.manager
    try:
        return ModelStatusResponse(**manager.reload_model())
    except InspectionBusyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.get("/inspections", response_model=InspectionListResponse)
def list_inspections(
    request: Request,
    inspection_status: Literal["queued", "processing", "completed", "stopped", "failed"] | None = Query(
        default=None, alias="status"
    ),
    source_type: Literal["upload", "rtsp"] | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> InspectionListResponse:
    db = request.app.state.db
    items, total = db.list_inspections(status=inspection_status, source_type=source_type, limit=limit)
    return InspectionListResponse(
        items=[InspectionSummary(**_strip_internal_fields(item)) for item in items],
        total=total,
    )


@router.post("/inspections/upload", response_model=InspectionSummary, status_code=status.HTTP_202_ACCEPTED)
async def upload_inspection(
    request: Request,
    file: UploadFile = File(...),
    confidence_threshold: float | None = Form(default=None),
    frame_sample_fps: float | None = Form(default=None),
    tracker: str | None = Form(default=None),
) -> InspectionSummary:
    settings = request.app.state.settings
    manager = request.app.state.manager
    detector = request.app.state.detector

    if confidence_threshold is not None and not (0.05 <= confidence_threshold <= 0.95):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Confidence threshold must be between 0.05 and 0.95.",
        )
    if frame_sample_fps is not None and not (0.5 <= frame_sample_fps <= 30.0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Sample rate must be between 0.5 and 30.0 FPS.",
        )

    sanitized_name = safe_filename(file.filename or "")
    ext = Path(sanitized_name).suffix.lower()
    allowed_exts = settings.allowed_extensions_list
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported video format '{ext or 'unknown'}'. Allowed formats: {', '.join(allowed_exts)}.",
        )

    content_length = request.headers.get("content-length")
    max_bytes = settings.max_upload_bytes
    if content_length:
        try:
            # Allow a small margin for multipart framing overhead.
            if int(content_length) > max_bytes + 1024 * 1024:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f"Uploaded file exceeds the {settings.max_upload_mb} MB limit.",
                )
        except ValueError:
            pass

    if manager.is_busy:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another inspection is already in progress. Please wait for it to finish before uploading another video.",
        )

    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    saved_path = settings.uploads_dir / f"{uuid.uuid4().hex}_{sanitized_name}"
    total_bytes = 0
    handed_off = False

    try:
        with saved_path.open("wb") as out_file:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=f"Uploaded file exceeds the {settings.max_upload_mb} MB limit.",
                    )
                out_file.write(chunk)

        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )

        # Verify engine readiness before starting a background job.
        try:
            detector.ensure_ready()
            record = manager.start_upload_inspection(
                video_path=saved_path,
                original_filename=sanitized_name,
                confidence_threshold=confidence_threshold,
                frame_sample_fps=frame_sample_fps,
                tracker=tracker,
            )
            handed_off = True
        except ModelNotReadyError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
                headers={"X-Error-Code": exc.error_code},
            ) from exc
        except InspectionBusyError as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        return InspectionSummary(**_strip_internal_fields(record))
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to save uploaded video.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save the uploaded video right now. Please try again.",
        )
    finally:
        await file.close()
        if not handed_off and saved_path.exists():
            try:
                saved_path.unlink()
            except OSError:
                pass


@router.post("/inspections/rtsp", response_model=InspectionSummary, status_code=status.HTTP_202_ACCEPTED)
def start_rtsp_inspection(request: Request, payload: RtspInspectionRequest) -> InspectionSummary:
    settings = request.app.state.settings
    manager = request.app.state.manager

    try:
        validated_url = validate_rtsp_url(
            payload.stream_url,
            block_private_ips=settings.block_private_rtsp_ips,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    try:
        record = manager.start_rtsp_inspection(
            stream_url=validated_url,
            confidence_threshold=payload.confidence_threshold,
            frame_sample_fps=payload.frame_sample_fps,
            tracker=payload.tracker,
        )
    except ModelNotReadyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers={"X-Error-Code": exc.error_code},
        ) from exc
    except InspectionBusyError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return InspectionSummary(**_strip_internal_fields(record))


@router.post("/inspections/{inspection_id}/stop", response_model=InspectionSummary)
def stop_inspection(request: Request, inspection_id: str) -> InspectionSummary:
    db = request.app.state.db
    manager = request.app.state.manager

    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    was_active, _ = manager.stop_inspection(inspection_id)
    if not was_active:
        fresh = db.get_inspection(inspection_id) or record
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Inspection is not active (current status: {fresh['status']}).",
        )

    updated = db.get_inspection(inspection_id) or record
    return InspectionSummary(**_strip_internal_fields(updated))


@router.get("/inspections/{inspection_id}", response_model=InspectionDetail)
def get_inspection_detail(request: Request, inspection_id: str) -> InspectionDetail:
    db = request.app.state.db
    settings = request.app.state.settings

    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    recent = db.get_recent_detections(inspection_id, limit=settings.max_recent_detections)
    timeline = db.get_detection_timeline(inspection_id)
    class_keys = set(record["class_counts"].keys()) | set(record["frame_class_counts"].keys())
    display_names = {cls: get_display_name(cls) for cls in sorted(class_keys)}

    return InspectionDetail(
        **_strip_internal_fields(record),
        recent_detections=recent,
        timeline=timeline,
        display_names=display_names,
        total_detections_stored=record["total_frame_detections"],
    )


@router.get("/inspections/{inspection_id}/detections", response_model=PaginatedDetectionsResponse)
def get_inspection_detections(
    request: Request,
    inspection_id: str,
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0, le=100000),
    class_name: str | None = Query(default=None),
    tracked_only: bool = Query(default=False),
) -> PaginatedDetectionsResponse:
    db = request.app.state.db
    if db.get_inspection(inspection_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    items, total = db.get_detections_paginated(
        inspection_id,
        limit=limit,
        offset=offset,
        class_name=class_name,
        tracked_only=tracked_only,
    )
    return PaginatedDetectionsResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/inspections/{inspection_id}/overlay", response_model=LiveOverlayResponse)
def get_inspection_overlay(
    request: Request,
    inspection_id: str,
    since_frame: int = Query(default=-1, ge=-1),
) -> LiveOverlayResponse:
    db = request.app.state.db
    manager = request.app.state.manager
    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    overlay = manager.get_overlay_since(inspection_id, since_frame=since_frame)
    return LiveOverlayResponse(
        inspection_id=inspection_id,
        status=record["status"],
        video_width=overlay["video_width"] or record.get("video_width"),
        video_height=overlay["video_height"] or record.get("video_height"),
        frames_processed=max(overlay["frames_processed"], record.get("frames_processed", 0)),
        total_frames=overlay["total_frames"] or record.get("total_frames"),
        scanned_until_seconds=overlay["scanned_until_seconds"],
        frames=overlay["frames"],
    )


@router.get("/inspections/{inspection_id}/stream")
def stream_inspection(request: Request, inspection_id: str) -> StreamingResponse:
    db = request.app.state.db
    manager = request.app.state.manager

    if db.get_inspection(inspection_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    return StreamingResponse(
        manager.mjpeg_stream(inspection_id),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/inspections/{inspection_id}/preview.jpg")
def get_preview_frame(request: Request, inspection_id: str) -> Response:
    db = request.app.state.db
    manager = request.app.state.manager
    settings = request.app.state.settings

    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    frame = manager.get_latest_frame(inspection_id)
    if frame is not None:
        is_terminal = record.get("status") in ("completed", "failed", "stopped")
        cache_control = "public, max-age=3600" if is_terminal else "no-store"
        return Response(content=frame, media_type="image/jpeg", headers={"Cache-Control": cache_control})

    safe_video = _resolve_safe_processed_path(record.get("annotated_video_path"), settings.processed_dir)
    if safe_video is not None:
        import cv2

        cap = cv2.VideoCapture(str(safe_video))
        try:
            ok, img = cap.read()
        finally:
            cap.release()
        if ok and img is not None:
            ok_enc, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
            if ok_enc:
                return Response(
                    content=buf.tobytes(),
                    media_type="image/jpeg",
                    headers={"Cache-Control": "public, max-age=3600"},
                )

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No preview frame available for this inspection.")


@router.get("/inspections/{inspection_id}/report.csv")
def download_csv_report(request: Request, inspection_id: str) -> Response:
    db = request.app.state.db
    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    detections = db.get_all_detections(inspection_id)
    csv_body = build_csv_report(record, detections)
    safe_id = safe_filename(inspection_id)[:12] or "report"
    filename = f"pavesight_{safe_id}_report.csv"
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/inspections/{inspection_id}/report.json")
def download_json_report(request: Request, inspection_id: str) -> Response:
    db = request.app.state.db
    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    detections = db.get_all_detections(inspection_id)
    json_body = build_json_report(record, detections)
    safe_id = safe_filename(inspection_id)[:12] or "report"
    filename = f"pavesight_{safe_id}_report.json"
    return Response(
        content=json_body,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/inspections/{inspection_id}/annotated.mp4")
def download_annotated_video(
    request: Request,
    inspection_id: str,
    download: bool = Query(default=False),
) -> FileResponse:
    db = request.app.state.db
    settings = request.app.state.settings
    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    safe_video = _resolve_safe_processed_path(record.get("annotated_video_path"), settings.processed_dir)
    if safe_video is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Annotated video is not available for this inspection.",
        )

    safe_id = safe_filename(inspection_id)[:12] or "video"
    filename = f"pavesight_{safe_id}_annotated.mp4"
    return FileResponse(
        path=str(safe_video),
        media_type="video/mp4",
        filename=filename if download else None,
        content_disposition_type="attachment" if download else "inline",
    )
