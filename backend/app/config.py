"""Application configuration loaded from environment variables and backend/.env."""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

EXPECTED_DAMAGE_CLASSES: dict[str, str] = {
    "D00": "Longitudinal crack",
    "D10": "Transverse crack",
    "D20": "Alligator crack",
    "D40": "Pothole",
}

KNOWN_CLASS_DISPLAY_NAMES: dict[str, str] = {
    **EXPECTED_DAMAGE_CLASSES,
    "D50": "Repair patch",
    "longitudinal crack": "Longitudinal crack",
    "longitudinal_crack": "Longitudinal crack",
    "transverse crack": "Transverse crack",
    "transverse_crack": "Transverse crack",
    "alligator crack": "Alligator crack",
    "alligator_crack": "Alligator crack",
    "pothole": "Pothole",
    "repair": "Repair patch",
    "repair patch": "Repair patch",
    "repair_patch": "Repair patch",
}

RECOGNIZED_DAMAGE_TOKENS: set[str] = {
    "d00",
    "d10",
    "d20",
    "d40",
    "d50",
    "longitudinal crack",
    "longitudinal_crack",
    "transverse crack",
    "transverse_crack",
    "alligator crack",
    "alligator_crack",
    "pothole",
    "repair patch",
    "repair_patch",
    "road crack",
    "crack",
}


class Settings(BaseSettings):
    """Typed settings for PaveSight AI backend."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "PaveSight AI"
    app_version: str = "1.0.0"

    # Model & computer-vision defaults (PRD Section 10)
    model_path: str = Field(default="backend/models/best.pt", alias="MODEL_PATH")
    confidence_threshold: float = Field(default=0.35, ge=0.05, le=0.95, alias="CONFIDENCE_THRESHOLD")
    inference_image_size: int = Field(default=640, ge=160, le=1920, alias="INFERENCE_IMAGE_SIZE")
    frame_sample_fps: float = Field(default=5.0, ge=0.5, le=30.0, alias="FRAME_SAMPLE_FPS")
    tracker: str = Field(default="botsort.yaml", alias="TRACKER")
    allow_custom_class_names: bool = Field(default=False, alias="ALLOW_CUSTOM_CLASS_NAMES")

    # Storage & validation
    storage_dir: str = Field(default="backend/storage", alias="STORAGE_DIR")
    database_path: str = Field(default="backend/storage/pavesight.db", alias="DATABASE_PATH")
    database_url: str | None = Field(default=None, alias="DATABASE_URL")
    max_upload_mb: int = Field(default=500, ge=1, le=5000, alias="MAX_UPLOAD_MB")
    allowed_extensions: str = Field(default=".mp4,.mov,.avi", alias="ALLOWED_VIDEO_EXTENSIONS")

    # Streaming & RTSP safety
    rtsp_open_timeout_ms: int = Field(default=5000, ge=1000, le=30000, alias="RTSP_OPEN_TIMEOUT_MS")
    rtsp_read_timeout_ms: int = Field(default=5000, ge=1000, le=30000, alias="RTSP_READ_TIMEOUT_MS")
    rtsp_max_consecutive_failures: int = Field(default=15, ge=3, le=100, alias="RTSP_MAX_CONSECUTIVE_FAILURES")
    jpeg_preview_quality: int = Field(default=80, ge=40, le=95, alias="JPEG_PREVIEW_QUALITY")
    max_recent_detections: int = Field(default=100, ge=10, le=500, alias="MAX_RECENT_DETECTIONS")

    # CORS
    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        alias="CORS_ORIGINS",
    )

    def resolve_path(self, raw_path: str) -> Path:
        """Resolve a configured path relative to project root when relative."""
        path = Path(raw_path)
        if path.is_absolute():
            return path
        return (PROJECT_ROOT / path).resolve()

    @property
    def resolved_model_path(self) -> Path:
        return self.resolve_path(self.model_path)

    @property
    def resolved_storage_dir(self) -> Path:
        return self.resolve_path(self.storage_dir)

    @property
    def uploads_dir(self) -> Path:
        return self.resolved_storage_dir / "uploads"

    @property
    def processed_dir(self) -> Path:
        return self.resolved_storage_dir / "processed"

    @property
    def resolved_database_path(self) -> Path:
        return self.resolve_path(self.database_path)

    @property
    def allowed_extensions_list(self) -> list[str]:
        items: list[str] = []
        for raw in self.allowed_extensions.split(","):
            ext = raw.strip().lower()
            if not ext:
                continue
            if not ext.startswith("."):
                ext = f".{ext}"
            items.append(ext)
        return items

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


def get_display_name(class_name: str) -> str:
    """Return a friendly display label for a model class code."""
    if class_name in KNOWN_CLASS_DISPLAY_NAMES:
        return KNOWN_CLASS_DISPLAY_NAMES[class_name]
    lowered = class_name.strip().lower()
    if lowered in KNOWN_CLASS_DISPLAY_NAMES:
        return KNOWN_CLASS_DISPLAY_NAMES[lowered]
    uppered = class_name.strip().upper()
    if uppered in KNOWN_CLASS_DISPLAY_NAMES:
        return KNOWN_CLASS_DISPLAY_NAMES[uppered]
    return class_name.replace("_", " ").strip() or "Unknown"


def is_road_damage_class_set(class_names: dict[int, str], allow_custom: bool = False) -> tuple[bool, list[str]]:
    """Verify loaded model classes belong to road damage rather than generic COCO.

    Returns (is_compatible, matched_class_labels).
    """
    if not class_names:
        return False, []
    if allow_custom:
        return True, list(class_names.values())

    matched: list[str] = []
    for name in class_names.values():
        normalized = str(name).strip().lower()
        if normalized in RECOGNIZED_DAMAGE_TOKENS:
            matched.append(str(name))
    return len(matched) > 0, matched


def safe_filename(original_name: str) -> str:
    """Sanitize an uploaded filename to strip paths and unsafe characters."""
    base = Path(original_name or "upload.mp4").name
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(base).stem).strip("._") or "video"
    ext = Path(base).suffix.lower()
    ext = re.sub(r"[^a-z0-9.]", "", ext)
    return f"{stem[:80]}{ext}"


def validate_rtsp_url(raw_url: str) -> str:
    """Validate an RTSP/RTSPS stream URL without echoing credentials in errors."""
    cleaned = (raw_url or "").strip()
    if not cleaned:
        raise ValueError("RTSP stream URL is required.")
    if any(ch.isspace() for ch in cleaned):
        raise ValueError("RTSP stream URL must not contain whitespace.")
    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() not in {"rtsp", "rtsps"}:
        raise ValueError("Stream URL must start with rtsp:// or rtsps://.")
    if not parsed.hostname:
        raise ValueError("RTSP stream URL must include a valid hostname or IP address.")
    if parsed.port is not None and not (1 <= parsed.port <= 65535):
        raise ValueError("RTSP stream port must be between 1 and 65535.")
    return cleaned


def mask_rtsp_url(raw_url: str) -> str:
    """Strip any username and password from an RTSP URL for logs, DB, and UI."""
    try:
        parsed = urlsplit(raw_url.strip())
    except ValueError:
        return "rtsp://[invalid-url]"

    if not parsed.scheme or not parsed.netloc:
        return "rtsp://[masked]"

    host = parsed.hostname or ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    port_part = f":{parsed.port}" if parsed.port is not None else ""
    auth_part = "***@" if parsed.username is not None or parsed.password is not None else ""
    safe_netloc = f"{auth_part}{host}{port_part}"
    return urlunsplit((parsed.scheme.lower(), safe_netloc, parsed.path, parsed.query, ""))


def redact_secrets_in_text(text: str, raw_url: str | None = None) -> str:
    """Remove raw RTSP URLs or inline credentials from arbitrary error strings."""
    sanitized = text
    if raw_url:
        masked = mask_rtsp_url(raw_url)
        sanitized = sanitized.replace(raw_url, masked)
        try:
            parsed = urlsplit(raw_url)
            if parsed.password:
                sanitized = sanitized.replace(parsed.password, "***")
        except ValueError:
            pass
    # Also redact any rtsp://user:pass@host pattern that OpenCV/FFmpeg may print.
    sanitized = re.sub(r"(rtsps?://)[^/@\s]+@", r"\1***@", sanitized, flags=re.IGNORECASE)
    return sanitized


@lru_cache
def get_settings() -> Settings:
    return Settings()
