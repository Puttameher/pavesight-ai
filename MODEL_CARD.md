# PaveSight AI — Model Card

## Overview
- **Intended role:** Inspection-assistance object detection for aerial (drone) and forward-facing road footage.
- **Not intended for:** Autonomous road-engineering decisions, safety certifications, or generic object detection.
- **Default checkpoint path:** `backend/models/best.pt` (configurable via `MODEL_PATH` in `backend/.env`).
- **Active local checkpoint(s) (installed & checksum-verified locally; gitignored):**
  - **Primary (multi-class road damage — custom fine-tuned on Colab T4 GPU):** `best_pavesight_unified.pt` (`YOLO11s`, 19.18 MB) → `backend/models/best.pt`
    - **SHA-256:** `f6be293f17dded7c4b969724f0691c4a34d722138c070739de88b164c0c19b74`
    - **Training data:** 5 open, non-gated Hugging Face datasets merged via `backend/scripts/prepare_multidataset.py` (`dronefreak/RDD2022` incl. all `China_Drone`, `sumadixSk/pothole-dataset` `MWPD.zip`, `rupesh002/pothole-detection-dataset`, `Hanno100/RoadDamageDetection-Egypt`, `Ryukijano/Pothole-detection-Yolov8`; MD5-deduplicated, 10% negative cap, unified 4-class schema `D00/D10/D20/D40`). Trained via `training/pavesight_multidataset_finetune.ipynb` (20 epochs, `imgsz=640`, `batch=32`, `flipud=0.5`, mosaic/mixup/HSV weather jitter).
    - **Verified improvements over prior `Solenvo/yolo11n-rdd2022`:** `0/0/0` false positives on rainy dashcam (`15814789`), **`3/5/1` (`9`) wet urban potholes** (`34218229`, vs. `2` before — including the large puddle pothole under the motorbike wheel), **3/3 unseen `China_Drone` cracks** (`D10 0.48`, `D10 0.47`, `D00 0.39 + D10 0.29`, 0 FPs on car roof), and **`5` real potholes on `19409613` tricky drone frames** (`0` on swamp frame `f288`, `0` before from `Solenvo`).
    - **Previous primary backup:** [`Solenvo/yolo11n-rdd2022`](https://huggingface.co/Solenvo/yolo11n-rdd2022) (`yolo11n-rdd2022.pt`, 5,517,241 bytes, `AGPL-3.0`, SHA-256 `d262ea5c4f834cc39e3fcaf6c63b5c00012aa69b48b1f2b5d4fcef561162a598`).
  - **Companion specialist (potholes):** [`Samdutse/pothole-yolov8`](https://huggingface.co/Samdutse/pothole-yolov8) (`best.pt`, `yolov8s`, 22,519,594 bytes, trained on Smartathon pothole dataset / Roboflow Universe, upstream model card lists no explicit SPDX license — verify before commercial redistribution) → `backend/models/pothole.pt`
    - **SHA-256:** `1067a09d37e4e9081164e6d6da337ad66d8ec7a884a6a194e58703beee804aa2`
    - **Why added:** Paved-asphalt RDD2022 multi-class models (`Solenvo/yolo11n-rdd2022`, `dronefreak/rdd2022-yolov8s`, `dronefreak/rdd2022-yolov8m`, `dronefreak/rdd2022-yolo26s`, `SawantTej/road-damage-yolo`, `rezzzq/yolo12s-road-damage-rdd2022`, `vinothvikas1987/pothole-detection-yolov8`) scored `0` potholes on top-down muddy dirt-track test footage (`19409613`). Across 4 diverse Pexels videos (`drone_mud`, `street_close`, `urban_wet`, `dashcam_rain`), `Samdutse/pothole-yolov8` at `POTHOLE_IMAGE_SIZE=960`, `POTHOLE_MIN_CONFIDENCE=0.32`, and `MAX_POTHOLE_AREA_RATIO=0.12` outperformed every alternative tested (`Logesshhh/potbot_yolov8m`, `Logesshhh/pothole_yolov8`, `Harisanth/Pothole-Finetuned-YOLOv8`, `SafeVixAI/pothole-detector-yolov8n`, `EngJamesO/pothole-detector`, `keremberke/yolov8m-pothole-segmentation`, `severo/yolov8m-pothole-segmentation`). Detections are merged with `D40` (`Pothole`) using class-aware IoU NMS (`0.45`).
  - **Note:** Weights are excluded from git (`backend/models/*.pt` in `.gitignore`). `backend/Dockerfile` downloads and SHA-256-verifies both when built with `--build-arg DOWNLOAD_PRETRAINED_WEIGHTS=true`.

## Architecture & Inference Stack
- **Model family:** Ultralytics YOLO11n (`ultralytics==8.4.265`, PyTorch `2.16.0+cpu` in this local environment).
- **Tracker:** BoT-SORT (`botsort.yaml` default, optional `backend/configs/botsort_drone.yaml` preset with `sparseOptFlow` Global Motion Compensation and `with_reid: False`, plus `bytetrack.yaml` for benchmarking).
- **Default inference parameters:** `INFERENCE_IMAGE_SIZE=640`, `CONFIDENCE_THRESHOLD=0.25`, `POTHOLE_IMAGE_SIZE=960`, `POTHOLE_MIN_CONFIDENCE=0.32`, `MAX_POTHOLE_AREA_RATIO=0.12`, `FRAME_SAMPLE_FPS=5`.

## Expected Classes (RDD2022 Taxonomy)
| Class ID | Code | Display Name |
|---|---|---|
| `0` | `D00` | Longitudinal crack |
| `1` | `D10` | Transverse crack |
| `2` | `D20` | Alligator crack |
| `3` | `D40` | Pothole |

*(Optional future class: `D50` Repair patch — recognized by `config.py` when a checkpoint trained with it is supplied.)*

`backend/app/services/detector.py` reads `model.names` directly from the loaded checkpoint and rejects generic COCO weights (e.g., `yolo11n.pt`) with status `unsupported_classes` instead of fabricating or remapping detections.

## Target Dataset
- **Primary dataset:** **RDD2022** (Road Damage Dataset 2022), `doi:10.6084/m9.figshare.21431547.v1`.
  - Upstream `Solenvo/yolo11n-rdd2022` was trained across multi-country RDD2022 splits (30,651 train / 3,899 val / 3,835 test, 24 epochs at 640×640, including Norwegian crops, negative frames, weighted sampling, and mosaic).
  - For drone-specific fine-tuning on the **China Drone** subset, raw annotations use Pascal VOC XML; convert using `backend/scripts/convert_voc_to_yolo.py`.
- **Dataset license:** **CC BY-SA 4.0** (verify terms before redistributing derived datasets or models; give appropriate attribution and respect ShareAlike requirements).

## Training Details
- **Pretrained checkpoint (`Solenvo/yolo11n-rdd2022`):** Trained upstream on an NVIDIA A100 (batch 64, 640×640, 24 epochs, seed 2707, EMA weights). Not re-trained locally.
- **Optional local fine-tuning script:** `backend/scripts/train_rdd2022.py` supports fine-tuning from a YOLO base checkpoint on a CUDA GPU or cloud notebook.

## Evaluation Metrics
- **Upstream published metrics (`Solenvo/yolo11n-rdd2022` model card, full-frame 640 px):**
  - Validation mAP@50: `53.31%` (vs. `51.11%` baseline control)
  - Test mAP@50 (study split): `55.72%` (vs. `52.96%` baseline control)
  - *(Note: these are upstream figures on Solenvo's RDD2022 split, **not** independently measured on drone imagery here.)*
- **Local smoke-test measurement (this Windows host, Intel Core i5-8350U CPU, `960×540` panning clip of real RDD2022 image `Norway_000891.jpg`, 15 sampled frames, `botsort_drone.yaml`, `conf=0.25`, `imgsz=640`):**
  - `inference_fps`: `5.68 FPS`
  - `processing_fps`: `2.94 FPS` (full pipeline including decode, tracking, annotation, `avc1` H.264 encode, JPEG preview, and SQLite write)
  - Detections: `15` frame detections consolidated into `1` unique tracked object (`D00`: Longitudinal crack), `0` untracked detections.

## Known Limitations
1. `Solenvo/yolo11n-rdd2022` was trained on multi-country RDD2022 drives (mostly vehicle-mounted / street-level perspectives, not exclusively aerial drone footage). Fine-tuning on RDD2022 `China_Drone` and your target drone's altitude/camera angle is recommended for real aerial inspection.
2. Tracking verification above used a panning clip synthesized from one real RDD2022 photograph — real moving drone footage accuracy and ID stability remain unverified.
3. Severe occlusion, fast camera rotation, or low sample rates can cause ID switches or untracked detections (`track_id = null`).
4. Hardware without CUDA runs on CPU only (~`2.9 FPS` full pipeline / `5.7 FPS` inference measured on i5-8350U at `640`).

## Licensing Notes
- **Ultralytics YOLO & `Solenvo/yolo11n-rdd2022` weights:** `AGPL-3.0` (review Ultralytics licensing before commercial redistribution).
- **RDD2022 dataset:** `CC BY-SA 4.0`.
