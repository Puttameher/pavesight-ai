# PaveSight AI

Local MVP for AI-powered aerial road damage inspection using **OpenCV**, **Ultralytics YOLO**, **BoT-SORT**, **FastAPI**, **SQLite**, and **React + TypeScript + Tailwind CSS**.

```text
Drone / Camera (MP4, MOV, AVI or RTSP)
  -> OpenCV Frame Extraction & Sampling
  -> YOLO Object Detection (custom road-damage weights)
  -> BoT-SORT Object Tracking (Global Motion Compensation)
  -> Bounding-Box Annotation (MJPEG live stream + MP4 export)
  -> SQLite Persistence (Inspections & Detections)
  -> React Monitoring Dashboard + CSV / JSON / MP4 Reports
```

> **Model note:** Generic COCO checkpoints (`yolo11n.pt`, etc.) are **not** road-damage detectors. PaveSight AI ships without trained weights and honestly reports `not_configured` until you place a compatible checkpoint at `backend/models/best.pt`.

---

## Key Features

- **Video input:** Upload `.mp4`, `.mov`, or `.avi` files (with extension, empty-file, and size validation), or connect an `rtsp://` / `rtsps://` live camera stream with credential masking.
- **Detection & tracking:** Reads class names directly from the loaded YOLO checkpoint (expected RDD2022 codes: `D00` Longitudinal crack, `D10` Transverse crack, `D20` Alligator crack, `D40` Pothole), rejects generic COCO models, runs BoT-SORT by default (configurable to `botsort_drone.yaml` or `bytetrack.yaml`), and resets tracker state before every inspection.
- **Single-active-job pipeline:** Runs video processing in a background thread so the API and UI stay responsive. Tracks both measured `processing_fps` and `inference_fps`.
- **SQLite persistence:** Stores `inspections` and `detections`, distinguishes untracked detections (`track_id = null`) from unique tracked objects, and uses majority voting per track ID for class-wise unique counts.
- **Live dashboard & exports:** Dark aerospace/CV monitoring UI with `Overview`, `Inspections`, and `Model Status` screens, live MJPEG preview, detection-over-time SVG chart, and downloadable CSV, JSON, and annotated MP4 reports.
- **Dataset preparation & training scripts:** Optional Pascal VOC XML to YOLO converter (`backend/scripts/convert_voc_to_yolo.py`) and optional fine-tuning script (`backend/scripts/train_rdd2022.py`) for RDD2022 China Drone.

---

## Prerequisites (Windows)

- **Python 3.12** (verified with `3.12.10`)
- **Node.js 20+ and npm** (verified with `v22.15.0` / `10.9.2`)
- Optional: NVIDIA CUDA GPU (runs cleanly on CPU when CUDA is unavailable)

---

## Windows Setup Instructions (PowerShell)

### 1. Backend setup

```powershell
cd d:\youtube\pavesight.ai\backend
python -m venv .venv

# CPU-only PyTorch (skip or replace with CUDA wheel if you have an NVIDIA GPU)
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\pip.exe install torch==2.16.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu

# Install pinned backend dependencies
.\.venv\Scripts\pip.exe install -r requirements.txt

# Optional: copy environment configuration template
Copy-Item .env.example .env
```

### 2. Frontend setup

```powershell
cd d:\youtube\pavesight.ai\frontend
npm install
```

### 3. Start both servers (two PowerShell terminals)

**Terminal 1 — FastAPI backend (`http://127.0.0.1:8000`):**

```powershell
cd d:\youtube\pavesight.ai\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — React dashboard (`http://127.0.0.1:5173`):**

```powershell
cd d:\youtube\pavesight.ai\frontend
npm run dev
```

Open `http://127.0.0.1:5173` in your browser. Interactive API docs are available at `http://127.0.0.1:8000/docs`.

---

## Configuring Road-Damage Model Weights

### Option A — Quick Start with Pretrained RDD2022 YOLO11n Weights

Download the checksum-verified [`Solenvo/yolo11n-rdd2022`](https://huggingface.co/Solenvo/yolo11n-rdd2022) checkpoint (`AGPL-3.0`, classes `D00`, `D10`, `D20`, `D40`) into `backend\models\best.pt`:

```powershell
curl.exe -fL "https://huggingface.co/Solenvo/yolo11n-rdd2022/resolve/main/yolo11n-rdd2022.pt" -o "d:\youtube\pavesight.ai\backend\models\best.pt"
Get-FileHash "d:\youtube\pavesight.ai\backend\models\best.pt" -Algorithm SHA256
# Expected: D262EA5C4F834CC39E3FCAF6C63B5C00012AA69B48B1F2B5D4FCEF561162A598
```

Then open **Model Status** in the dashboard and click **Reload model**. (Weights are gitignored by default.)

### Option B — Train on RDD2022 China Drone

1. Download the **RDD2022** dataset (CC BY-SA 4.0) from Figshare (`10.6084/m9.figshare.21431547`) and extract the **China Drone** subset.
2. Convert Pascal VOC XML annotations to YOLO format:
   ```powershell
   cd d:\youtube\pavesight.ai
   backend\.venv\Scripts\python.exe backend\scripts\convert_voc_to_yolo.py `
     --source-dir datasets\RDD2022\China_Drone\train `
     --output-dir datasets\rdd2022_china_drone_yolo `
     --val-ratio 0.2 --seed 42
   ```
3. Train on a CUDA GPU (or cloud notebook such as Colab/Kaggle):
   ```powershell
   backend\.venv\Scripts\python.exe backend\scripts\train_rdd2022.py `
     --data datasets\rdd2022_china_drone_yolo\data.yaml `
     --base-model yolo11n.pt --epochs 50 --imgsz 640 --batch 16 `
     --install-best-to backend\models\best.pt
   ```
4. Place the trained checkpoint at `backend/models/best.pt` (or update `MODEL_PATH` in `backend/.env`), then open **Model Status** in the dashboard and click **Reload model**.

---

## Optional PostgreSQL (Supabase / Railway) & Backend Container

Local runs default to SQLite (`backend/storage/pavesight.db`). To use PostgreSQL instead (Supabase Postgres or Railway Postgres), set `DATABASE_URL` in `backend/.env` or your container host:

```env
DATABASE_URL=postgresql://user:password@host:5432/postgres
CORS_ORIGINS=https://pavesight-ai.vercel.app,http://127.0.0.1:5173
```

The schema migration (`backend/migrations/001_init_postgres.sql`) runs automatically on startup and enables Row Level Security (RLS) by default. To containerize the backend for Railway/Render/Fly.io:

```powershell
docker build --build-arg DOWNLOAD_PRETRAINED_WEIGHTS=true -t pavesight-backend .\backend
```

---

## Running Tests & Production Build

```powershell
# Backend unit & pipeline tests
cd d:\youtube\pavesight.ai\backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript check & production build
cd d:\youtube\pavesight.ai\frontend
npm run build
```

---

## Additional Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — system architecture, Mermaid diagram, storage, and API reference
- [LEARNING_GUIDE.md](LEARNING_GUIDE.md) — beginner-friendly explanation of frames, OpenCV, CNNs, YOLO, BoT-SORT, MJPEG, FastAPI, and SQLite
- [MODEL_CARD.md](MODEL_CARD.md) — expected classes, dataset notes, limitations, and licensing
