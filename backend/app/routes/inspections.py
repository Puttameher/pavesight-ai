"""REST and MJPEG API routes for PaveSight AI."""

from __future__ import annotations

import logging
import platform
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse

from app.config import get_display_name, safe_filename, validate_rtsp_url
from app.models import (
    DashboardSummaryResponse,
    HealthResponse,
    InspectionDetail,
    InspectionListResponse,
    InspectionSummary,
    ModelStatusResponse,
    PaginatedDetectionsResponse,
    RtspInspectionRequest,
    StorageInfoResponse,
    SystemInfoResponse,
)
from app.services.detector import ModelNotReadyError
from app.services.inspection_manager import InspectionBusyError
from app.services.reporting import build_csv_report, build_json_report

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["PaveSight AI"])


def _get_version(module_name: str) -> str | None:
    try:
        mod = __import__(module_name)
        return str(getattr(mod, "__version__", "unknown"))
    except Exception:
        return None


def _strip_internal_fields(record: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(record)
    cleaned.pop("annotated_video_path", None)
    return cleaned


@router.get("/health", response_model=HealthResponse)
def get_health(request: Request) -> HealthResponse:
    settings = request.app.state.settings
    db = request.app.state.db
    detector = request.app.state.detector
    manager = request.app.state.manager

    summary = db.get_dashboard_summary(active_processing_fps=manager.active_processing_fps)
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        model=ModelStatusResponse(**detector.get_status()),
        active_inspection_id=manager.active_inspection_id,
        storage=StorageInfoResponse(
            max_upload_mb=settings.max_upload_mb,
            allowed_extensions=settings.allowed_extensions_list,
        ),
        system=SystemInfoResponse(
            python_version=platform.python_version(),
            torch_version=_get_version("torch"),
            ultralytics_version=_get_version("ultralytics"),
            opencv_version=_get_version("cv2"),
            database_backend=getattr(db, "backend_name", "sqlite"),
        ),
        summary=DashboardSummaryResponse(**summary),
    )


@router.post("/model/reload", response_model=ModelStatusResponse)
def reload_model(request: Request) -> ModelStatusResponse:
    manager = request.app.state.manager
    detector = request.app.state.detector
    if manager.active_inspection_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot reload model weights while an inspection is active.",
        )
    return ModelStatusResponse(**detector.load())


@router.get("/inspections", response_model=InspectionListResponse)
def list_inspections(
    request: Request,
    inspection_status: str | None = Query(default=None, alias="status"),
    source_type: str | None = Query(default=None),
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

    # Validate optional tuning parameters.
    if confidence_threshold is not None and not (0.05 <= confidence_threshold <= 0.95):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="confidence_threshold must be between 0.05 and 0.95.",
        )
    if frame_sample_fps is not None and not (0.5 <= frame_sample_fps <= 30.0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="frame_sample_fps must be between 0.5 and 30.0.",
        )

    # Validate filename and extension before saving or checking model status.
    sanitized_name = safe_filename(file.filename or "")
    ext = Path(sanitized_name).suffix.lower()
    allowed_exts = settings.allowed_extensions_list
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported video format '{ext or 'unknown'}'. Allowed formats: {', '.join(allowed_exts)}.",
        )

    # Validate active job slot early before buffering a large upload.
    if manager.active_inspection_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Inspection '{manager.active_inspection_id}' is already running. Stop it before uploading another video.",
        )

    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    saved_path = settings.uploads_dir / f"{uuid.uuid4().hex}_{sanitized_name}"
    total_bytes = 0
    max_bytes = settings.max_upload_bytes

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
    except HTTPException:
        saved_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to store uploaded video: {exc}",
        ) from exc
    finally:
        await file.close()

    if total_bytes == 0:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    try:
        record = manager.start_upload_inspection(
            video_path=saved_path,
            original_filename=sanitized_name,
            confidence_threshold=confidence_threshold,
            frame_sample_fps=frame_sample_fps,
            tracker=tracker,
        )
    except ModelNotReadyError as exc:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
            headers={"X-Error-Code": exc.error_code},
        ) from exc
    except InspectionBusyError as exc:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return InspectionSummary(**_strip_internal_fields(record))


@router.post("/inspections/rtsp", response_model=InspectionSummary, status_code=status.HTTP_202_ACCEPTED)
def start_rtsp_inspection(request: Request, payload: RtspInspectionRequest) -> InspectionSummary:
    manager = request.app.state.manager

    try:
        validated_url = validate_rtsp_url(payload.stream_url)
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
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Inspection is not active (current status: {record['status']}).",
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
    offset: int = Query(default=0, ge=0),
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


@router.get("/inspections/{inspection_id}/stream")
def stream_inspection(request: Request, inspection_id: str) -> StreamingResponse:
    db = request.app.state.db
    manager = request.app.state.manager

    if db.get_inspection(inspection_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    return StreamingResponse(
        manager.mjpeg_stream(inspection_id),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@router.get("/inspections/{inspection_id}/preview.jpg")
def get_preview_frame(request: Request, inspection_id: str) -> Response:
    db = request.app.state.db
    manager = request.app.state.manager

    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    frame = manager.get_latest_frame(inspection_id)
    if frame is not None:
        return Response(content=frame, media_type="image/jpeg", headers={"Cache-Control": "no-store"})

    video_path_str = record.get("annotated_video_path")
    if video_path_str and Path(video_path_str).exists():
        import cv2

        cap = cv2.VideoCapture(video_path_str)
        try:
            ok, img = cap.read()
        finally:
            cap.release()
        if ok and img is not None:
            ok_enc, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
            if ok_enc:
                return Response(content=buf.tobytes(), media_type="image/jpeg")

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No preview frame available for this inspection.")


@router.get("/inspections/{inspection_id}/report.csv")
def download_csv_report(request: Request, inspection_id: str) -> Response:
    db = request.app.state.db
    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    detections = db.get_all_detections(inspection_id)
    csv_body = build_csv_report(record, detections)
    filename = f"pavesight_{inspection_id[:8]}_report.csv"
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
    filename = f"pavesight_{inspection_id[:8]}_report.json"
    return Response(
        content=json_body,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/inspections/{inspection_id}/annotated.mp4")
def download_annotated_video(request: Request, inspection_id: str) -> FileResponse:
    db = request.app.state.db
    record = db.get_inspection(inspection_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inspection not found.")

    video_path_str = record.get("annotated_video_path")
    if not video_path_str or not Path(video_path_str).exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Annotated video is not available for this inspection.",
        )

    filename = f"pavesight_{inspection_id[:8]}_annotated.mp4"
    return FileResponse(
        path=video_path_str,
        media_type="video/mp4",
        filename=filename,
    )
