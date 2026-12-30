"""PostgreSQL persistence layer (compatible with Supabase Postgres and Railway Postgres).

Activated automatically when DATABASE_URL is configured (postgresql:// or postgres://).
When DATABASE_URL is unset, the backend uses SQLite (app/database.py).
"""

from __future__ import annotations

import queue
import threading
from collections import Counter, defaultdict
from collections.abc import Generator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import get_display_name

MIGRATION_SQL = (Path(__file__).resolve().parent.parent / "migrations" / "001_init_postgres.sql").read_text(
    encoding="utf-8"
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_dsn(database_url: str) -> str:
    url = database_url.strip()
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


def _iso_or_none(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return str(value)


class PostgresDatabase:
    """Thread-safe PostgreSQL repository matching Database's public interface."""

    backend_name = "postgres"

    def __init__(self, database_url: str) -> None:
        import psycopg
        from psycopg.rows import dict_row

        self._psycopg = psycopg
        self._dict_row = dict_row
        self.dsn = _normalize_dsn(database_url)
        self._write_lock = threading.Lock()
        self._pool: queue.LifoQueue[Any] = queue.LifoQueue(maxsize=4)
        self.init_db()

    def _new_connection(self) -> Any:
        # prepare_threshold=None ensures compatibility with Supabase PgBouncer transaction poolers.
        return self._psycopg.connect(
            self.dsn,
            row_factory=self._dict_row,
            prepare_threshold=None,
            connect_timeout=10,
        )

    @contextmanager
    def _connect(self) -> Generator[Any, None, None]:
        conn: Any = None
        try:
            while True:
                candidate = self._pool.get_nowait()
                if not getattr(candidate, "closed", True) and not getattr(candidate, "broken", False):
                    conn = candidate
                    break
                try:
                    candidate.close()
                except Exception:
                    pass
        except queue.Empty:
            pass

        if conn is None:
            conn = self._new_connection()

        healthy = True
        try:
            yield conn
        except Exception:
            healthy = False
            try:
                if not conn.closed:
                    conn.rollback()
            except Exception:
                pass
            raise
        finally:
            if healthy and not getattr(conn, "closed", True) and not getattr(conn, "broken", False):
                try:
                    # End any implicit read transaction so pooled connections never stay idle-in-transaction.
                    if getattr(conn.info, "transaction_status", 0) != 0:
                        conn.rollback()
                    self._pool.put_nowait(conn)
                except (queue.Full, Exception):
                    try:
                        conn.close()
                    except Exception:
                        pass
            else:
                try:
                    conn.close()
                except Exception:
                    pass

    def init_db(self) -> None:
        with self._write_lock:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(MIGRATION_SQL)
                conn.commit()

    def mark_stale_inspections_failed(self) -> int:
        now = _utc_now_iso()
        with self._write_lock:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE public.inspections
                        SET status = 'failed',
                            completed_at = COALESCE(completed_at, %s::timestamptz),
                            error_message = COALESCE(error_message, 'Inspection was interrupted during service maintenance. Please run it again.')
                        WHERE status IN ('queued', 'processing')
                        """,
                        (now,),
                    )
                    updated = cur.rowcount or 0
                conn.commit()
                return updated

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
        started_at = _utc_now_iso()
        with self._write_lock:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO public.inspections (
                            id, source_type, source_name, status, started_at,
                            confidence_threshold, frame_sample_fps, tracker, model_checkpoint
                        ) VALUES (%s, %s, %s, %s, %s::timestamptz, %s, %s, %s, %s)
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
            fields.append("status = %s")
            values.append(status)
        if total_frames is not None:
            fields.append("total_frames = %s")
            values.append(total_frames)
        if video_fps is not None:
            fields.append("video_fps = %s")
            values.append(video_fps)
        if video_width is not None:
            fields.append("video_width = %s")
            values.append(video_width)
        if video_height is not None:
            fields.append("video_height = %s")
            values.append(video_height)
        if output_codec is not None:
            fields.append("output_codec = %s")
            values.append(output_codec)
        if not fields:
            return
        values.append(inspection_id)
        with self._write_lock:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        f"UPDATE public.inspections SET {', '.join(fields)} WHERE id = %s",
                        values,
                    )
                conn.commit()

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
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE public.inspections
                        SET duration_seconds = %s,
                            frames_processed = %s,
                            processing_fps = %s,
                            inference_fps = %s,
                            total_frame_detections = %s,
                            unique_tracked_objects = %s,
                            untracked_frame_detections = %s
                        WHERE id = %s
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
        completed_at = _utc_now_iso()
        with self._write_lock:
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE public.inspections
                        SET status = %s,
                            completed_at = %s::timestamptz,
                            duration_seconds = %s,
                            frames_processed = %s,
                            processing_fps = %s,
                            inference_fps = %s,
                            total_frame_detections = %s,
                            unique_tracked_objects = %s,
                            untracked_frame_detections = %s,
                            annotated_video_path = %s,
                            output_codec = COALESCE(%s, output_codec),
                            error_message = %s
                        WHERE id = %s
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
            with self._connect() as conn:
                with conn.cursor() as cur:
                    cur.executemany(
                        """
                        INSERT INTO public.detections (
                            inspection_id, frame_number, timestamp_seconds, track_id,
                            class_name, confidence, x1, y1, x2, y2
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        rows,
                    )
                conn.commit()

    def compute_class_stats(self, inspection_id: str) -> dict[str, Any]:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT track_id, class_name, COUNT(*) AS cnt, AVG(confidence) AS avg_conf
                    FROM public.detections
                    WHERE inspection_id = %s
                    GROUP BY track_id, class_name
                    """,
                    (inspection_id,),
                )
                rows = cur.fetchall()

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
            candidates.sort(key=lambda item: (-item[0], -item[1], item[2]))
            unique_class_counts[candidates[0][2]] += 1

        return {
            "total_frame_detections": sum(frame_class_counts.values()),
            "unique_tracked_objects": len(track_candidates),
            "untracked_frame_detections": sum(untracked_class_counts.values()),
            "class_counts": dict(sorted(unique_class_counts.items())),
            "frame_class_counts": dict(sorted(frame_class_counts.items())),
            "untracked_class_counts": dict(sorted(untracked_class_counts.items())),
        }

    def _serialize_inspection(self, row: dict[str, Any]) -> dict[str, Any]:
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
            "started_at": _iso_or_none(row["started_at"]) or _utc_now_iso(),
            "completed_at": _iso_or_none(row["completed_at"]),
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
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.inspections WHERE id = %s", (inspection_id,))
                row = cur.fetchone()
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
            where_clauses.append("status = %s")
            params.append(status)
        if source_type:
            where_clauses.append("source_type = %s")
            params.append(source_type)

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(f"SELECT COUNT(*) AS total FROM public.inspections {where_sql}", params)
                total_row = cur.fetchone()
                cur.execute(
                    f"SELECT * FROM public.inspections {where_sql} ORDER BY started_at DESC LIMIT %s",
                    [*params, limit],
                )
                rows = cur.fetchall()

        items = [self._serialize_inspection(row) for row in rows]
        total = int(total_row["total"]) if total_row else len(items)
        return items, total

    def _serialize_detection(self, row: dict[str, Any]) -> dict[str, Any]:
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
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT * FROM public.detections
                    WHERE inspection_id = %s
                    ORDER BY frame_number DESC, id DESC
                    LIMIT %s
                    """,
                    (inspection_id, limit),
                )
                rows = cur.fetchall()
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
        clauses = ["inspection_id = %s"]
        params: list[Any] = [inspection_id]
        if class_name:
            clauses.append("class_name = %s")
            params.append(class_name)
        if tracked_only:
            clauses.append("track_id IS NOT NULL")
        where_sql = " AND ".join(clauses)

        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(f"SELECT COUNT(*) AS total FROM public.detections WHERE {where_sql}", params)
                total_row = cur.fetchone()
                cur.execute(
                    f"""
                    SELECT * FROM public.detections
                    WHERE {where_sql}
                    ORDER BY frame_number ASC, id ASC
                    LIMIT %s OFFSET %s
                    """,
                    [*params, limit, offset],
                )
                rows = cur.fetchall()
        return [self._serialize_detection(row) for row in rows], int(total_row["total"] if total_row else 0)

    def get_all_detections(self, inspection_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT * FROM public.detections
                    WHERE inspection_id = %s
                    ORDER BY frame_number ASC, id ASC
                    """,
                    (inspection_id,),
                )
                rows = cur.fetchall()
        return [self._serialize_detection(row) for row in rows]

    def get_detection_timeline(self, inspection_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT timestamp_seconds, track_id, class_name
                    FROM public.detections
                    WHERE inspection_id = %s
                    ORDER BY timestamp_seconds ASC, frame_number ASC
                    """,
                    (inspection_id,),
                )
                rows = cur.fetchall()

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

        return [
            {
                "time_second": buckets[sec]["time_second"],
                "frame_detections": buckets[sec]["frame_detections"],
                "unique_new_tracks": buckets[sec]["unique_new_tracks"],
                "by_class": dict(sorted(buckets[sec]["by_class"].items())),
            }
            for sec in sorted(buckets.keys())
        ]

    def get_dashboard_summary(self, active_processing_fps: float = 0.0) -> dict[str, Any]:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        COUNT(*) AS total_inspections,
                        COALESCE(SUM(total_frame_detections), 0) AS total_frame_detections,
                        COALESCE(SUM(unique_tracked_objects), 0) AS unique_tracked_objects
                    FROM public.inspections
                    """
                )
                row = cur.fetchone()
                cur.execute(
                    """
                    SELECT processing_fps
                    FROM public.inspections
                    WHERE frames_processed > 0
                    ORDER BY started_at DESC
                    LIMIT 1
                    """
                )
                latest_fps_row = cur.fetchone()

        fps = active_processing_fps
        if fps <= 0.0 and latest_fps_row is not None:
            fps = float(latest_fps_row["processing_fps"] or 0.0)

        return {
            "total_inspections": int(row["total_inspections"] if row else 0),
            "total_frame_detections": int(row["total_frame_detections"] if row else 0),
            "unique_tracked_objects": int(row["unique_tracked_objects"] if row else 0),
            "current_processing_fps": round(fps, 2),
        }
