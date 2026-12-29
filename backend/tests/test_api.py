"""Focused API tests covering health, validation, model-not-configured, RTSP masking, and exports."""

from __future__ import annotations

import csv
import io
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings, mask_rtsp_url, redact_secrets_in_text, safe_filename
from app.database import Database
from app.main import create_app
from app.services.detector import RoadDamageDetector


def _make_client(tmp_path: Path) -> tuple[TestClient, Database]:
    db = Database(tmp_path / "api_test.db")
    settings = Settings(
        MODEL_PATH=str(tmp_path / "missing_best.pt"),
        STORAGE_DIR=str(tmp_path / "storage"),
        DATABASE_PATH=str(tmp_path / "api_test.db"),
        MAX_UPLOAD_MB=1,
    )
    detector = RoadDamageDetector(settings)
    app = create_app(db_override=db, detector_override=detector)
    app.state.settings = settings
    app.state.manager.settings = settings
    return TestClient(app), db


def test_health_reports_model_not_configured(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["model"]["status"] == "not_configured"
    assert body["model"]["loaded"] is False
    assert "D00" in body["model"]["expected_classes"]
    assert body["summary"]["total_inspections"] == 0


def test_upload_validation_and_missing_model_response(tmp_path: Path) -> None:
    client, _ = _make_client(tmp_path)

    # Unsupported extension
    bad_ext = client.post(
        "/api/inspections/upload",
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert bad_ext.status_code == 415

    # Empty MP4
    empty = client.post(
        "/api/inspections/upload",
        files={"file": ("empty.mp4", b"", "video/mp4")},
    )
    assert empty.status_code == 400

    # Valid-looking upload hits honest MODEL_NOT_CONFIGURED (503) instead of faking detections.
    missing_model = client.post(
        "/api/inspections/upload",
        files={"file": ("sample.mp4", b"0000ftypmp42", "video/mp4")},
    )
    assert missing_model.status_code == 503
    assert missing_model.json()["error_code"] == "MODEL_NOT_CONFIGURED"

    # Oversized upload rejected before buffering completes.
    too_big = b"x" * (1024 * 1024 + 128)
    oversized = client.post(
        "/api/inspections/upload",
        files={"file": ("huge.mp4", too_big, "video/mp4")},
    )
    assert oversized.status_code == 413


def test_rtsp_validation_and_credential_masking(tmp_path: Path) -> None:
    raw = "rtsp://operator:SuperSecret99@192.168.1.40:554/live/ch0"
    masked = mask_rtsp_url(raw)
    assert "SuperSecret99" not in masked
    assert "operator" not in masked
    assert masked == "rtsp://***@192.168.1.40:554/live/ch0"

    cleaned_err = redact_secrets_in_text(f"OpenCV failed on {raw} password=SuperSecret99", raw)
    assert "SuperSecret99" not in cleaned_err
    assert "***" in cleaned_err

    client, _ = _make_client(tmp_path)
    bad_scheme = client.post("/api/inspections/rtsp", json={"stream_url": "http://example.com/video.mp4"})
    assert bad_scheme.status_code == 400

    # Valid RTSP hits 503 when model missing, never echoing credentials.
    valid = client.post("/api/inspections/rtsp", json={"stream_url": raw})
    assert valid.status_code == 503
    assert "SuperSecret99" not in valid.text


def test_csv_and_json_report_exports(tmp_path: Path) -> None:
    client, db = _make_client(tmp_path)
    db.create_inspection(
        inspection_id="export-1234-5678",
        source_type="upload",
        source_name="flight_a.mp4",
        status="completed",
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker="botsort.yaml",
        model_checkpoint="best.pt",
    )
    db.insert_detections_batch(
        "export-1234-5678",
        [
            {"frame_number": 0, "timestamp_seconds": 0.0, "track_id": 7, "class_name": "D40", "confidence": 0.91, "x1": 10.5, "y1": 20.0, "x2": 60.5, "y2": 80.0},
            {"frame_number": 5, "timestamp_seconds": 0.2, "track_id": None, "class_name": "D00", "confidence": 0.42, "x1": 100.0, "y1": 15.0, "x2": 120.0, "y2": 140.0},
        ],
    )
    db.finalize_inspection(
        "export-1234-5678",
        status="completed",
        duration_seconds=1.2,
        frames_processed=6,
        processing_fps=4.5,
        inference_fps=5.2,
        total_frame_detections=2,
        unique_tracked_objects=1,
        untracked_frame_detections=1,
    )

    csv_resp = client.get("/api/inspections/export-1234-5678/report.csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    rows = list(csv.DictReader(io.StringIO(csv_resp.text)))
    assert len(rows) == 2
    assert rows[0]["class_name"] == "D40"
    assert rows[0]["is_tracked"] == "true"
    assert rows[0]["track_id"] == "7"
    assert rows[1]["is_tracked"] == "false"

    json_resp = client.get("/api/inspections/export-1234-5678/report.json")
    assert json_resp.status_code == 200
    payload = json.loads(json_resp.text)
    assert payload["summary"]["unique_tracked_objects"] == 1
    assert payload["summary"]["untracked_frame_detections"] == 1
    assert len(payload["detections"]) == 2

    missing = client.get("/api/inspections/does-not-exist")
    assert missing.status_code == 404


def test_safe_filename_strips_traversal() -> None:
    assert safe_filename("../../evil/path/my drone clip!.MP4") == "my_drone_clip.mp4"
