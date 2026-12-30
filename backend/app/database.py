"""SQLite persistence layer for inspections and detections.

Uses Python's built-in sqlite3 module so the MVP stays easy to read and has
zero ORM overhead.
"""

from __future__ import annotations

import sqlite3
import threading
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import get_display_name

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS inspections (
    id TEXT PRIMARY KEY,
    source_type TEXT NOT NULL,
    source_name TEXT NOT NULL,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    duration_seconds REAL NOT NULL DEFAULT 0.0,
    frames_processed INTEGER NOT NULL DEFAULT 0,
    total_frames INTEGER,
    video_fps REAL,
    video_width INTEGER,
    video_height INTEGER,
    processing_fps REAL NOT NULL DEFAULT 0.0,
    inference_fps REAL NOT NULL DEFAULT 0.0,
    total_frame_detections INTEGER NOT NULL DEFAULT 0,
    unique_tracked_objects INTEGER NOT NULL DEFAULT 0,
    untracked_frame_detections INTEGER NOT NULL DEFAULT 0,
    confidence_threshold REAL NOT NULL DEFAULT 0.25,
    frame_sample_fps REAL NOT NULL DEFAULT 5.0,
    tracker TEXT NOT NULL DEFAULT 'botsort.yaml',
    model_checkpoint TEXT,
    output_codec TEXT,
    annotated_video_path TEXT,
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS detections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inspection_id TEXT NOT NULL,
    frame_number INTEGER NOT NULL,
    timestamp_seconds REAL NOT NULL,
    track_id INTEGER,
    class_name TEXT NOT NULL,
    confidence REAL NOT NULL,
    x1 REAL NOT NULL,
    y1 REAL NOT NULL,
    x2 REAL NOT NULL,
    y2 REAL NOT NULL,
    FOREIGN KEY (inspection_id) REFERENCES inspections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_detections_inspection_frame
    ON detections(inspection_id, frame_number);

CREATE INDEX IF NOT EXISTS idx_detections_inspection_track
    ON detections(inspection_id, track_id);

CREATE INDEX IF NOT EXISTS idx_inspections_started_at
    ON inspections(started_at DESC);
"""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    """Thread-safe SQLite repository for PaveSight AI."""

    backend_name = "sqlite"

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._write_lock = threading.Lock()
        self.init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def init_db(self) -> None:
        with self._write_lock:
            conn = self._connect()
            try:
                conn.execute("PRAGMA journal_mode = WAL;")
                conn.executescript(SCHEMA_SQL)
                conn.commit()
            finally:
                conn.close()

    def mark_stale_inspections_failed(self) -> int:
        """Mark leftover active jobs from an unclean shutdown as failed."""
        now = utc_now_iso()
        with self._write_lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    """
                    UPDATE inspections
                    SET status = 'failed',
                        completed_at = COALESCE(completed_at, ?),
                        error_message = COALESCE(error_message, 'Inspection was interrupted during service maintenance. Please run it again.')
                    WHERE status IN ('queued', 'processing')
                    """,
                    (now,),
                )
                conn.commit()
                return cur.rowcount
            finally:
                conn.close()

    def create_inspection(
        self,
        *,
        inspection_id: str,
        source_type: str,
        source_name: str,
        status: str,
        confidence_threshold: float,
        frame_sample_fps: float,
        tracker: str,
        model_checkpoint: str | None,
    ) -> dict[str, Any]:
        started_at = utc_now_iso()
        with self._write_lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO inspections (
                        id, source_type, source_name, status, started_at,
                        confidence_threshold, frame_sample_fps, tracker, model_checkpoint
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        inspection_id,
                        source_type,
                        source_name,
                        status,
                        started_at,
                        confidence_threshold,
                        frame_sample_fps,
                        tracker,
                        model_checkpoint,
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        record = self.get_inspection(inspection_id)
        assert record is not None
        return record

    def update_inspection_metadata(
        self,
        inspection_id: str,
        *,
        status: str | None = None,
        total_frames: int | None = None,
        video_fps: float | None = None,
        video_width: int | None = None,
        video_height: int | None = None,
        output_codec: str | None = None,
    ) -> None:
        fields: list[str] = []
        values: list[Any] = []
        if status is not None:
            fields.append("status = ?")
            values.append(status)
        if total_frames is not None:
            fields.append("total_frames = ?")
            values.append(total_frames)
        if video_fps is not None:
            fields.append("video_fps = ?")
            values.append(video_fps)
        if video_width is not None:
            fields.append("video_width = ?")
            values.append(video_width)
        if video_height is not None:
            fields.append("video_height = ?")
            values.append(video_height)
        if output_codec is not None:
            fields.append("output_codec = ?")
            values.append(output_codec)
        if not fields:
            return
        values.append(inspection_id)
        with self._write_lock:
            conn = self._connect()
            try:
                conn.execute(f"UPDATE inspections SET {', '.join(fields)} WHERE id = ?", values)
                conn.commit()
            finally:
                conn.close()

    def update_inspection_progress(
        self,
        inspection_id: str,
        *,
        duration_seconds: float,
        frames_processed: int,
        processing_fps: float,
        inference_fps: float,
        total_frame_detections: int,
        unique_tracked_objects: int,
        untracked_frame_detections: int,
    ) -> None:
        with self._write_lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    UPDATE inspections
                    SET duration_seconds = ?,
                        frames_processed = ?,
                        processing_fps = ?,
                        inference_fps = ?,
                        total_frame_detections = ?,
                        unique_tracked_objects = ?,
                        untracked_frame_detections = ?
                    WHERE id = ?
                    """,
                    (
                        duration_seconds,
                        frames_processed,
                        processing_fps,
                        inference_fps,
                        total_frame_detections,
                        unique_tracked_objects,
                        untracked_frame_detections,
                        inspection_id,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

    def finalize_inspection(
        self,
        inspection_id: str,
        *,
        status: str,
        duration_seconds: float,
        frames_processed: int,
        processing_fps: float,
        inference_fps: float,
        total_frame_detections: int,
        unique_tracked_objects: int,
        untracked_frame_detections: int,
        annotated_video_path: str | None = None,
        output_codec: str | None = None,
        error_message: str | None = None,
    ) -> None:
        completed_at = utc_now_iso()
        with self._write_lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    UPDATE inspections
                    SET status = ?,
                        completed_at = ?,
                        duration_seconds = ?,
                        frames_processed = ?,
                        processing_fps = ?,
                        inference_fps = ?,
                        total_frame_detections = ?,
                        unique_tracked_objects = ?,
                        untracked_frame_detections = ?,
                        annotated_video_path = ?,
                        output_codec = COALESCE(?, output_codec),
                        error_message = ?
                    WHERE id = ?
                    """,
                    (
                        status,
                        completed_at,
                        duration_seconds,
                        frames_processed,
                        processing_fps,
                        inference_fps,
                        total_frame_detections,
                        unique_tracked_objects,
                        untracked_frame_detections,
                        annotated_video_path,
                        output_codec,
                        error_message,
                        inspection_id,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

    def insert_detections_batch(self, inspection_id: str, detections: list[dict[str, Any]]) -> None:
        if not detections:
            return
        rows = [
            (
                inspection_id,
                int(det["frame_number"]),
                float(det["timestamp_seconds"]),
                int(det["track_id"]) if det.get("track_id") is not None else None,
                str(det["class_name"]),
                float(det["confidence"]),
                float(det["x1"]),
                float(det["y1"]),
                float(det["x2"]),
                float(det["y2"]),
            )
            for det in detections
        ]
        with self._write_lock:
            conn = self._connect()
            try:
                conn.executemany(
                    """
                    INSERT INTO detections (
                        inspection_id, frame_number, timestamp_seconds, track_id,
                        class_name, confidence, x1, y1, x2, y2
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    rows,
                )
                conn.commit()
            finally:
                conn.close()

    def compute_class_stats(self, inspection_id: str) -> dict[str, Any]:
        """Aggregate unique tracked objects, frame detections, and untracked detections.

        Each distinct non-null track_id is counted once under its majority-voted class
        (tie-broken by highest mean confidence, then class name), ensuring unique class
        counts always sum to unique_tracked_objects.
        """
        conn = self._connect()
        try:
            rows = conn.execute(
                """
                SELECT track_id, class_name, COUNT(*) AS cnt, AVG(confidence) AS avg_conf
                FROM detections
                WHERE inspection_id = ?
                GROUP BY track_id, class_name
                """,
                (inspection_id,),
            ).fetchall()
        finally:
            conn.close()

        frame_class_counts: Counter[str] = Counter()
        untracked_class_counts: Counter[str] = Counter()
        track_candidates: dict[int, list[tuple[int, float, str]]] = defaultdict(list)

        for row in rows:
            cls = str(row["class_name"])
            cnt = int(row["cnt"])
            avg_conf = float(row["avg_conf"] or 0.0)
            frame_class_counts[cls] += cnt
            track_id = row["track_id"]
            if track_id is None:
                untracked_class_counts[cls] += cnt
            else:
                track_candidates[int(track_id)].append((cnt, avg_conf, cls))

        unique_class_counts: Counter[str] = Counter()
        for candidates in track_candidates.values():
            # Highest observation count, then highest mean confidence, then deterministic name.
            candidates.sort(key=lambda item: (-item[0], -item[1], item[2]))
            unique_class_counts[candidates[0][2]] += 1

        total_frame = sum(frame_class_counts.values())
        untracked_total = sum(untracked_class_counts.values())
        unique_total = len(track_candidates)

        return {
            "total_frame_detections": total_frame,
            "unique_tracked_objects": unique_total,
            "untracked_frame_detections": untracked_total,
            "class_counts": dict(sorted(unique_class_counts.items())),
            "frame_class_counts": dict(sorted(frame_class_counts.items())),
            "untracked_class_counts": dict(sorted(untracked_class_counts.items())),
        }

    def _serialize_inspection(self, row: sqlite3.Row) -> dict[str, Any]:
        inspection_id = str(row["id"])
        stats = self.compute_class_stats(inspection_id)
        total_frames = row["total_frames"]
        frames_processed = int(row["frames_processed"] or 0)
        status = str(row["status"])

        progress_percent: float | None = None
        if total_frames and total_frames > 0:
            if status == "completed":
                progress_percent = 100.0
            else:
                video_fps_val = float(row["video_fps"] or 25.0)
                sample_fps_val = float(row["frame_sample_fps"] or 5.0)
                frame_step = max(1, int(round(video_fps_val / max(0.5, sample_fps_val))))
                expected_sampled = max(1, (int(total_frames) + frame_step - 1) // frame_step)
                progress_percent = round(min(99.0, (frames_processed / expected_sampled) * 100.0), 1)

        video_path = row["annotated_video_path"]
        video_available = bool(video_path and Path(str(video_path)).exists())

        return {
            "id": inspection_id,
            "source_type": str(row["source_type"]),
            "source_name": str(row["source_name"]),
            "status": status,
            "started_at": str(row["started_at"]),
            "completed_at": str(row["completed_at"]) if row["completed_at"] else None,
            "duration_seconds": round(float(row["duration_seconds"] or 0.0), 2),
            "frames_processed": frames_processed,
            "total_frames": int(total_frames) if total_frames is not None else None,
            "progress_percent": progress_percent,
            "video_fps": round(float(row["video_fps"]), 2) if row["video_fps"] is not None else None,
            "video_width": int(row["video_width"]) if row["video_width"] is not None else None,
            "video_height": int(row["video_height"]) if row["video_height"] is not None else None,
            "processing_fps": round(float(row["processing_fps"] or 0.0), 2),
            "inference_fps": round(float(row["inference_fps"] or 0.0), 2),
            "total_frame_detections": stats["total_frame_detections"],
            "unique_tracked_objects": stats["unique_tracked_objects"],
            "untracked_frame_detections": stats["untracked_frame_detections"],
            "class_counts": stats["class_counts"],
            "frame_class_counts": stats["frame_class_counts"],
            "untracked_class_counts": stats["untracked_class_counts"],
            "confidence_threshold": round(float(row["confidence_threshold"] or 0.35), 2),
            "frame_sample_fps": round(float(row["frame_sample_fps"] or 5.0), 2),
            "tracker": str(row["tracker"] or "botsort.yaml"),
            "model_checkpoint": str(row["model_checkpoint"]) if row["model_checkpoint"] else None,
            "output_codec": str(row["output_codec"]) if row["output_codec"] else None,
            "annotated_video_available": video_available,
            "annotated_video_path": str(video_path) if video_path else None,
            "error_message": str(row["error_message"]) if row["error_message"] else None,
        }

    def get_inspection(self, inspection_id: str) -> dict[str, Any] | None:
        conn = self._connect()
        try:
            row = conn.execute("SELECT * FROM inspections WHERE id = ?", (inspection_id,)).fetchone()
        finally:
            conn.close()
        if row is None:
            return None
        return self._serialize_inspection(row)

    def list_inspections(
        self,
        *,
        status: str | None = None,
        source_type: str | None = None,
        limit: int = 100,
    ) -> tuple[list[dict[str, Any]], int]:
        where_clauses: list[str] = []
        params: list[Any] = []
        if status:
            where_clauses.append("status = ?")
            params.append(status)
        if source_type:
            where_clauses.append("source_type = ?")
            params.append(source_type)

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        conn = self._connect()
        try:
            total_row = conn.execute(
                f"SELECT COUNT(*) AS total FROM inspections {where_sql}",
                params,
            ).fetchone()
            rows = conn.execute(
                f"SELECT * FROM inspections {where_sql} ORDER BY started_at DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        finally:
            conn.close()

        items = [self._serialize_inspection(row) for row in rows]
        total = int(total_row["total"]) if total_row else len(items)
        return items, total

    def _serialize_detection(self, row: sqlite3.Row) -> dict[str, Any]:
        cls_name = str(row["class_name"])
        return {
            "id": int(row["id"]),
            "inspection_id": str(row["inspection_id"]),
            "frame_number": int(row["frame_number"]),
            "timestamp_seconds": round(float(row["timestamp_seconds"]), 3),
            "track_id": int(row["track_id"]) if row["track_id"] is not None else None,
            "class_name": cls_name,
            "display_name": get_display_name(cls_name),
            "confidence": round(float(row["confidence"]), 4),
            "x1": round(float(row["x1"]), 1),
            "y1": round(float(row["y1"]), 1),
            "x2": round(float(row["x2"]), 1),
            "y2": round(float(row["y2"]), 1),
        }

    def get_recent_detections(self, inspection_id: str, limit: int = 100) -> list[dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                """
                SELECT * FROM detections
                WHERE inspection_id = ?
                ORDER BY frame_number DESC, id DESC
                LIMIT ?
                """,
                (inspection_id, limit),
            ).fetchall()
        finally:
            conn.close()
        return [self._serialize_detection(row) for row in rows]

    def get_detections_paginated(
        self,
        inspection_id: str,
        *,
        limit: int = 100,
        offset: int = 0,
        class_name: str | None = None,
        tracked_only: bool = False,
    ) -> tuple[list[dict[str, Any]], int]:
        clauses = ["inspection_id = ?"]
        params: list[Any] = [inspection_id]
        if class_name:
            clauses.append("class_name = ?")
            params.append(class_name)
        if tracked_only:
            clauses.append("track_id IS NOT NULL")
        where_sql = " AND ".join(clauses)

        conn = self._connect()
        try:
            total_row = conn.execute(
                f"SELECT COUNT(*) AS total FROM detections WHERE {where_sql}",
                params,
            ).fetchone()
            rows = conn.execute(
                f"""
                SELECT * FROM detections
                WHERE {where_sql}
                ORDER BY frame_number ASC, id ASC
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()
        finally:
            conn.close()
        return [self._serialize_detection(row) for row in rows], int(total_row["total"] if total_row else 0)

    def get_all_detections(self, inspection_id: str) -> list[dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                """
                SELECT * FROM detections
                WHERE inspection_id = ?
                ORDER BY frame_number ASC, id ASC
                """,
                (inspection_id,),
            ).fetchall()
        finally:
            conn.close()
        return [self._serialize_detection(row) for row in rows]

    def get_detection_timeline(self, inspection_id: str) -> list[dict[str, Any]]:
        """Bucket detections by elapsed integer second for the detection-over-time chart."""
        conn = self._connect()
        try:
            rows = conn.execute(
                """
                SELECT timestamp_seconds, track_id, class_name
                FROM detections
                WHERE inspection_id = ?
                ORDER BY timestamp_seconds ASC, frame_number ASC
                """,
                (inspection_id,),
            ).fetchall()
        finally:
            conn.close()

        buckets: dict[int, dict[str, Any]] = {}
        seen_tracks: set[int] = set()

        for row in rows:
            sec = int(float(row["timestamp_seconds"] or 0.0))
            if sec not in buckets:
                buckets[sec] = {
                    "time_second": sec,
                    "frame_detections": 0,
                    "unique_new_tracks": 0,
                    "by_class": Counter(),
                }
            bucket = buckets[sec]
            bucket["frame_detections"] += 1
            bucket["by_class"][str(row["class_name"])] += 1
            track_id = row["track_id"]
            if track_id is not None and int(track_id) not in seen_tracks:
                seen_tracks.add(int(track_id))
                bucket["unique_new_tracks"] += 1

        timeline: list[dict[str, Any]] = []
        for sec in sorted(buckets.keys()):
            entry = buckets[sec]
            timeline.append(
                {
                    "time_second": entry["time_second"],
                    "frame_detections": entry["frame_detections"],
                    "unique_new_tracks": entry["unique_new_tracks"],
                    "by_class": dict(sorted(entry["by_class"].items())),
                }
            )
        return timeline

    def get_dashboard_summary(self, active_processing_fps: float = 0.0) -> dict[str, Any]:
        conn = self._connect()
        try:
            row = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_inspections,
                    COALESCE(SUM(total_frame_detections), 0) AS total_frame_detections,
                    COALESCE(SUM(unique_tracked_objects), 0) AS unique_tracked_objects
                FROM inspections
                """
            ).fetchone()
            latest_fps_row = conn.execute(
                """
                SELECT processing_fps
                FROM inspections
                WHERE frames_processed > 0
                ORDER BY started_at DESC
                LIMIT 1
                """
            ).fetchone()
        finally:
            conn.close()

        fps = active_processing_fps
        if fps <= 0.0 and latest_fps_row is not None:
            fps = float(latest_fps_row["processing_fps"] or 0.0)

        return {
            "total_inspections": int(row["total_inspections"] if row else 0),
            "total_frame_detections": int(row["total_frame_detections"] if row else 0),
            "unique_tracked_objects": int(row["unique_tracked_objects"] if row else 0),
            "current_processing_fps": round(fps, 2),
        }


def create_database(settings: Any) -> Any:
    """Select Postgres when DATABASE_URL is set, otherwise fall back to local SQLite."""
    db_url = (getattr(settings, "database_url", None) or "").strip()
    if db_url.lower().startswith(("postgresql://", "postgres://", "postgresql+psycopg://")):
        from app.postgres_database import PostgresDatabase

        return PostgresDatabase(db_url)
    return Database(settings.resolved_database_path)
