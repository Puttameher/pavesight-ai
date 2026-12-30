"""Tests for SQLite persistence, unique-track aggregation, and crash recovery."""

from __future__ import annotations

from pathlib import Path

from app.database import Database


def test_unique_tracks_majority_vote_and_untracked_distinction(tmp_path: Path) -> None:
    db = Database(tmp_path / "test.db")
    db.create_inspection(
        inspection_id="insp-1",
        source_type="upload",
        source_name="drone_pass_01.mp4",
        status="processing",
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker="botsort.yaml",
        model_checkpoint="best.pt",
    )

    # Track 1 appears 3 times: twice D40 (Pothole), once D20 -> majority class is D40.
    # Track 2 appears twice as D00.
    # One detection has track_id=None (untracked).
    db.insert_detections_batch(
        "insp-1",
        [
            {"frame_number": 0, "timestamp_seconds": 0.0, "track_id": 1, "class_name": "D40", "confidence": 0.80, "x1": 10, "y1": 20, "x2": 50, "y2": 60},
            {"frame_number": 5, "timestamp_seconds": 0.2, "track_id": 1, "class_name": "D40", "confidence": 0.82, "x1": 12, "y1": 22, "x2": 52, "y2": 62},
            {"frame_number": 10, "timestamp_seconds": 0.4, "track_id": 1, "class_name": "D20", "confidence": 0.40, "x1": 14, "y1": 24, "x2": 54, "y2": 64},
            {"frame_number": 5, "timestamp_seconds": 0.2, "track_id": 2, "class_name": "D00", "confidence": 0.65, "x1": 100, "y1": 40, "x2": 140, "y2": 180},
            {"frame_number": 10, "timestamp_seconds": 0.4, "track_id": 2, "class_name": "D00", "confidence": 0.70, "x1": 102, "y1": 42, "x2": 142, "y2": 182},
            {"frame_number": 30, "timestamp_seconds": 1.2, "track_id": None, "class_name": "D10", "confidence": 0.45, "x1": 200, "y1": 90, "x2": 290, "y2": 110},
        ],
    )

    stats = db.compute_class_stats("insp-1")
    assert stats["total_frame_detections"] == 6
    assert stats["unique_tracked_objects"] == 2
    assert stats["untracked_frame_detections"] == 1
    assert stats["class_counts"] == {"D00": 1, "D40": 1}
    assert sum(stats["class_counts"].values()) == stats["unique_tracked_objects"]
    assert stats["frame_class_counts"] == {"D00": 2, "D10": 1, "D20": 1, "D40": 2}
    assert stats["untracked_class_counts"] == {"D10": 1}

    timeline = db.get_detection_timeline("insp-1")
    assert len(timeline) == 2
    assert timeline[0]["time_second"] == 0
    assert timeline[0]["frame_detections"] == 5
    assert timeline[0]["unique_new_tracks"] == 2
    assert timeline[1]["time_second"] == 1
    assert timeline[1]["frame_detections"] == 1
    assert timeline[1]["unique_new_tracks"] == 0


def test_stale_inspections_marked_failed_on_recovery(tmp_path: Path) -> None:
    db = Database(tmp_path / "recovery.db")
    db.create_inspection(
        inspection_id="stale-1",
        source_type="rtsp",
        source_name="rtsp://***@camera.local/stream",
        status="processing",
        confidence_threshold=0.35,
        frame_sample_fps=5.0,
        tracker="botsort.yaml",
        model_checkpoint="best.pt",
    )
    recovered = db.mark_stale_inspections_failed()
    assert recovered == 1

    rec = db.get_inspection("stale-1")
    assert rec is not None
    assert rec["status"] == "failed"
    assert rec["completed_at"] is not None
    msg = (rec["error_message"] or "").lower()
    assert "interrupted" in msg or "restart" in msg or "stopped" in msg


def test_postgres_dsn_normalization_and_sqlite_fallback(tmp_path: Path) -> None:
    from app.config import Settings
    from app.database import create_database
    from app.postgres_database import _normalize_dsn

    assert _normalize_dsn("postgres://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"
    assert _normalize_dsn("postgresql://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"

    settings = Settings(DATABASE_PATH=str(tmp_path / "fallback.db"), DATABASE_URL=None)
    db = create_database(settings)
    assert db.backend_name == "sqlite"
