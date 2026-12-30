"""Pydantic schemas for API requests and responses."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ModelHealthState = Literal["not_configured", "loaded", "error", "unsupported_classes"]
InspectionStatus = Literal["queued", "processing", "completed", "stopped", "failed"]
SourceType = Literal["upload", "rtsp"]


class ModelStatusResponse(BaseModel):
    status: ModelHealthState
    loaded: bool
    device: str
    device_label: str
    cuda_available: bool
    tracker: str
    confidence_threshold: float
    inference_image_size: int
    frame_sample_fps: float
    supported_classes: dict[str, str]
    class_display_names: dict[str, str]
    expected_classes: dict[str, str]
    error_message: str | None = None


class StorageInfoResponse(BaseModel):
    max_upload_mb: int
    allowed_extensions: list[str]


class DashboardSummaryResponse(BaseModel):
    total_inspections: int
    total_frame_detections: int
    unique_tracked_objects: int
    current_processing_fps: float


class HealthResponse(BaseModel):
    status: Literal["ok"]
    app_name: str
    version: str
    model: ModelStatusResponse
    busy: bool = False
    active_inspection_id: str | None = None
    storage: StorageInfoResponse
    summary: DashboardSummaryResponse


class DetectionRecord(BaseModel):
    id: int
    inspection_id: str
    frame_number: int
    timestamp_seconds: float
    track_id: int | None = None
    class_name: str
    display_name: str
    confidence: float
    x1: float
    y1: float
    x2: float
    y2: float


class TimelinePoint(BaseModel):
    time_second: int
    frame_detections: int
    unique_new_tracks: int
    by_class: dict[str, int]


class InspectionSummary(BaseModel):
    id: str
    source_type: SourceType
    source_name: str
    status: InspectionStatus
    started_at: str
    completed_at: str | None = None
    duration_seconds: float
    frames_processed: int
    total_frames: int | None = None
    progress_percent: float | None = None
    video_fps: float | None = None
    video_width: int | None = None
    video_height: int | None = None
    processing_fps: float
    inference_fps: float
    total_frame_detections: int
    unique_tracked_objects: int
    untracked_frame_detections: int
    class_counts: dict[str, int]
    frame_class_counts: dict[str, int]
    untracked_class_counts: dict[str, int]
    confidence_threshold: float
    frame_sample_fps: float
    tracker: str
    model_checkpoint: str | None = None
    output_codec: str | None = None
    annotated_video_available: bool
    error_message: str | None = None


class InspectionDetail(InspectionSummary):
    recent_detections: list[DetectionRecord]
    timeline: list[TimelinePoint]
    display_names: dict[str, str]
    total_detections_stored: int


class InspectionListResponse(BaseModel):
    items: list[InspectionSummary]
    total: int


class PaginatedDetectionsResponse(BaseModel):
    items: list[DetectionRecord]
    total: int
    limit: int
    offset: int


class LiveOverlayDetection(BaseModel):
    class_name: str
    display_name: str
    track_id: int | None = None
    confidence: float
    x1: float
    y1: float
    x2: float
    y2: float


class LiveOverlayFrame(BaseModel):
    frame_number: int
    timestamp_seconds: float
    detections: list[LiveOverlayDetection]


class LiveOverlayResponse(BaseModel):
    inspection_id: str
    status: str
    video_width: int | None = None
    video_height: int | None = None
    frames_processed: int = 0
    total_frames: int | None = None
    scanned_until_seconds: float = 0.0
    frames: list[LiveOverlayFrame]


class RtspInspectionRequest(BaseModel):
    stream_url: str = Field(..., min_length=7, max_length=2048)
    confidence_threshold: float | None = Field(default=None, ge=0.05, le=0.95)
    frame_sample_fps: float | None = Field(default=None, ge=0.5, le=30.0)
    tracker: str | None = Field(default=None, max_length=200)


class ErrorResponse(BaseModel):
    detail: str
    error_code: str | None = None
