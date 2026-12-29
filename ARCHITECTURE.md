# PaveSight AI — System Architecture

PaveSight AI is a modular monolith built for local, single-operator aerial road damage inspection. It pairs a Python FastAPI computer-vision backend with a React + TypeScript monitoring dashboard.

## Component Overview

```mermaid
flowchart TD
    A["Drone Video Upload (.mp4/.mov/.avi) or RTSP Stream"] --> B["FastAPI Routes (backend/app/routes/inspections.py)"]
    B --> C["InspectionManager (Single Active Job Orchestrator)"]
    C --> D["Background Worker Thread (video_processor.py)"]
    D --> E["OpenCV VideoCapture (Frame Grab & Decode)"]
    E --> F["RoadDamageDetector (detector.py — Ultralytics YOLO)"]
    F --> G["BoT-SORT / ByteTrack (tracker.py — GMC + Track IDs)"]
    G --> H["Frame Annotator (Boxes, Labels, Track IDs, HUD)"]
    H --> I["OpenCV VideoWriter (Annotated MP4)"]
    H --> J["JPEG Frame Buffer (MJPEG / preview.jpg)"]
    G --> K["SQLite Database (database.py — inspections & detections)"]
    I --> L["Download Endpoint (/annotated.mp4)"]
    J --> M["Live Preview Endpoint (/stream)"]
    K --> N["REST Status & Report Exports (.csv / .json)"]
    L --> O["React + TypeScript Dashboard (frontend/)"]
    M --> O
    N --> O
```

## Design Choices

### 1. Modular Monolith (No Extra Infrastructure)
For a single-user local MVP, running a background daemon thread inside FastAPI avoids Kafka, Redis, Celery, Docker orchestration, or microservices while keeping video processing completely non-blocking for the API event loop.

### 2. Single Active Inspection & Shared Model Instance
`InspectionManager` enforces a strict single-active-job lock using `threading.Lock`. `RoadDamageDetector` loads the YOLO weights once at startup (or on explicit `POST /api/model/reload`) and reuses them across every frame and inspection. Between inspections, `reset_ultralytics_tracker_state()` clears tracker instances and Kalman filter state so track IDs never leak between separate videos.

### 3. Honest Model Compatibility Guard
Generic COCO-pretrained weights (such as `yolo11n.pt`) cannot detect potholes or asphalt cracks. `is_road_damage_class_set()` inspects `model.names` from the loaded checkpoint:
- If the file is missing, the backend enters `not_configured`.
- If the file contains unrelated COCO classes, the backend enters `unsupported_classes` and refuses to run inference or invent mappings.
- If the file contains recognized road-damage classes (`D00`, `D10`, `D20`, `D40`, `D50`, or readable crack/pothole names), the model enters `loaded`.

### 4. Unique Tracked Objects vs. Frame Detections
A single pothole visible across 20 sampled frames generates 20 rows in `detections`, all sharing the same `track_id` (when tracking succeeds). In `database.py`, `compute_class_stats()`:
- `total_frame_detections` counts every detection row.
- `unique_tracked_objects` counts distinct non-null `track_id` values.
- `untracked_frame_detections` counts rows where `track_id IS NULL`.
- Class-wise unique counts use majority voting per `track_id` (tie-broken by highest mean confidence) so the sum of `class_counts` always equals `unique_tracked_objects`.

### 5. MJPEG Preview + REST Polling
Live processed frames travel over standard HTTP `multipart/x-mixed-replace; boundary=frame` (`/api/inspections/{id}/stream`), rendered directly by an HTML `<img>` element. Metadata, statistics, and detection events are polled over REST (`/api/health`, `/api/inspections`, `/api/inspections/{id}`). A `threading.Condition` wakes MJPEG consumers only when a new frame arrives, avoiding CPU spin.

### 6. RTSP Credential Redaction
`validate_rtsp_url()` restricts streams to `rtsp://` and `rtsps://` with a valid host. `mask_rtsp_url()` and `redact_secrets_in_text()` strip usernames and passwords before logging, database storage, API responses, or error messages.

## Storage Layout

- `backend/storage/pavesight.db`: SQLite database using WAL mode with `inspections` and `detections` tables.
- `backend/storage/uploads/`: Uploaded video files saved under UUID-prefixed sanitized filenames.
- `backend/storage/processed/`: Annotated MP4 outputs (probing `avc1` -> `H264` -> `mp4v`).

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | System, model, storage, and summary telemetry |
| `POST` | `/api/model/reload` | Re-read model weights from `MODEL_PATH` when idle |
| `GET` | `/api/inspections` | List inspections (filterable by `status`, `source_type`) |
| `POST` | `/api/inspections/upload` | Validate upload and launch background video inspection |
| `POST` | `/api/inspections/rtsp` | Validate RTSP URL and launch live stream inspection |
| `POST` | `/api/inspections/{id}/stop` | Signal graceful stop for the active inspection |
| `GET` | `/api/inspections/{id}` | Inspection metadata, class stats, timeline, recent detections |
| `GET` | `/api/inspections/{id}/detections` | Paginated detection records |
| `GET` | `/api/inspections/{id}/stream` | Live MJPEG stream of annotated frames |
| `GET` | `/api/inspections/{id}/preview.jpg` | Latest or representative annotated JPEG frame |
| `GET` | `/api/inspections/{id}/report.csv` | Flat CSV report download |
| `GET` | `/api/inspections/{id}/report.json` | Structured JSON report download |
| `GET` | `/api/inspections/{id}/annotated.mp4` | Annotated MP4 video download / Range playback |
