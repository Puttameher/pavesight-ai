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
    "transverse crack",
    "alligator crack",
    "pothole",
    "potholes",
    "repair",
    "repair patch",
    "road crack",
    "crack",
}

COMMON_COCO_LABELS: set[str] = {
    "person",
    "bicycle",
    "car",
    "motorcycle",
    "airplane",
    "bus",
    "train",
    "truck",
    "boat",
    "traffic light",
    "fire hydrant",
    "stop sign",
    "bench",
    "bird",
    "cat",
    "dog",
    "horse",
    "chair",
    "couch",
    "bottle",
    "cup",
    "laptop",
    "cell phone",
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
    pothole_model_path: str = Field(default="backend/models/pothole.pt", alias="POTHOLE_MODEL_PATH")
    pothole_image_size: int = Field(default=960, ge=320, le=1920, alias="POTHOLE_IMAGE_SIZE")
    pothole_min_confidence: float = Field(default=0.40, ge=0.05, le=0.95, alias="POTHOLE_MIN_CONFIDENCE")
    max_pothole_area_ratio: float = Field(default=0.10, ge=0.02, le=1.0, alias="MAX_POTHOLE_AREA_RATIO")
    confidence_threshold: float = Field(default=0.20, ge=0.05, le=0.95, alias="CONFIDENCE_THRESHOLD")
    inference_image_size: int = Field(default=960, ge=160, le=1920, alias="INFERENCE_IMAGE_SIZE")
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
    block_private_rtsp_ips: bool = Field(default=False, alias="BLOCK_PRIVATE_RTSP_IPS")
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
    def resolved_pothole_model_path(self) -> Path:
        return self.resolve_path(self.pothole_model_path)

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
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip() and origin.strip() != "*"
        ]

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

    normalized_names = [
        re.sub(r"[-_]+", " ", str(name).strip().lower()).strip()
        for name in class_names.values()
    ]
    coco_hits = sum(1 for name in normalized_names if name in COMMON_COCO_LABELS)
    if coco_hits >= 3:
        return False, []

    if allow_custom:
        return True, list(class_names.values())

    matched: list[str] = []
    for raw_name, normalized in zip(class_names.values(), normalized_names):
        if normalized in RECOGNIZED_DAMAGE_TOKENS:
            matched.append(str(raw_name))
    return len(matched) > 0, matched


def safe_filename(original_name: str) -> str:
    """Sanitize an uploaded filename to strip paths and unsafe characters."""
    base = Path(original_name or "upload.mp4").name
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(base).stem).strip("._-") or "video"
    ext = Path(base).suffix.lower()
    ext = re.sub(r"[^a-z0-9.]", "", ext)
    return f"{stem[:80]}{ext}"


def _is_blocked_ip(raw_host: str, *, block_private: bool) -> bool:
    import ipaddress
    import socket

    candidate_ips: list[ipaddress.IPv4Address | ipaddress.IPv6Address] = []
    try:
        candidate_ips.append(ipaddress.ip_address(raw_host))
    except ValueError:
        try:
            infos = socket.getaddrinfo(raw_host, None, type=socket.SOCK_STREAM)
            for info in infos:
                addr = info[4][0]
                try:
                    candidate_ips.append(ipaddress.ip_address(addr))
                except ValueError:
                    pass
        except OSError:
            # Unresolvable hostnames will fail cleanly during RTSP connection.
            return False

    for ip in candidate_ips:
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            return True
        if block_private and (ip.is_private or ip.is_loopback or ip.is_reserved):
            return True
    return False


def validate_rtsp_url(raw_url: str, *, block_private_ips: bool = False) -> str:
    """Validate an RTSP/RTSPS stream URL without echoing credentials in errors."""
    cleaned = (raw_url or "").strip()
    if not cleaned:
        raise ValueError("RTSP stream URL is required.")
    if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError("RTSP stream URL must not contain whitespace or control characters.")
    try:
        parsed = urlsplit(cleaned)
    except ValueError as exc:
        raise ValueError("RTSP stream URL is malformed.") from exc
    if parsed.scheme.lower() not in {"rtsp", "rtsps"}:
        raise ValueError("Stream URL must start with rtsp:// or rtsps://.")
    if not parsed.hostname:
        raise ValueError("RTSP stream URL must include a valid hostname or IP address.")
    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("RTSP stream port must be a valid number between 1 and 65535.") from exc
    if port is not None and not (1 <= port <= 65535):
        raise ValueError("RTSP stream port must be between 1 and 65535.")
    if _is_blocked_ip(parsed.hostname, block_private=block_private_ips):
        raise ValueError("This RTSP stream address is not permitted.")
    return cleaned


def mask_rtsp_url(raw_url: str) -> str:
    """Strip credentials, query tokens, and fragments from an RTSP URL for logs, DB, and UI."""
    try:
        parsed = urlsplit(raw_url.strip())
    except ValueError:
        return "rtsp://[invalid-url]"

    if not parsed.scheme or not parsed.netloc:
        return "rtsp://[masked]"

    host = parsed.hostname or ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    try:
        port_part = f":{parsed.port}" if parsed.port is not None else ""
    except ValueError:
        port_part = ""
    auth_part = "***@" if parsed.username is not None or parsed.password is not None else ""
    safe_netloc = f"{auth_part}{host}{port_part}"
    return urlunsplit((parsed.scheme.lower(), safe_netloc, parsed.path, "", ""))


def redact_secrets_in_text(text: str, raw_url: str | None = None) -> str:
    """Remove raw RTSP URLs, inline credentials, and query strings from error strings."""
    from urllib.parse import unquote

    sanitized = text
    if raw_url:
        masked = mask_rtsp_url(raw_url)
        sanitized = sanitized.replace(raw_url, masked)
        try:
            parsed = urlsplit(raw_url)
            if parsed.password:
                sanitized = sanitized.replace(parsed.password, "***")
                decoded_pw = unquote(parsed.password)
                if decoded_pw and decoded_pw != parsed.password:
                    sanitized = sanitized.replace(decoded_pw, "***")
            if parsed.username and len(parsed.username) >= 3:
                sanitized = sanitized.replace(parsed.username, "***")
            if parsed.query:
                sanitized = sanitized.replace(f"?{parsed.query}", "")
        except ValueError:
            pass
    # Redact any rtsp://user:pass@host (including passwords containing '@') and query tokens.
    sanitized = re.sub(r"(rtsps?://)[^/\s]+@", r"\1***@", sanitized, flags=re.IGNORECASE)
    sanitized = re.sub(r"(rtsps?://[^\s?#]+)\?[^\s#]+", r"\1", sanitized, flags=re.IGNORECASE)
    return sanitized


@lru_cache
def get_settings() -> Settings:
    return Settings()
