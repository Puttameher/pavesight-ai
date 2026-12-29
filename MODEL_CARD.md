# PaveSight AI — Model Card

## Overview
- **Intended role:** Inspection-assistance object detection for aerial (drone) road footage.
- **Not intended for:** Autonomous road-engineering decisions, safety certifications, or generic object detection.
- **Default checkpoint path:** `backend/models/best.pt` (configurable via `MODEL_PATH` in `backend/.env`).
- **Current repository state:** **No trained road-damage checkpoint is bundled in this repository.** The application starts honestly in `not_configured` mode until you supply compatible weights.

## Architecture & Inference Stack
- **Model family:** Ultralytics YOLO (`ultralytics==8.4.265`, PyTorch `2.16.0+cpu` in this local environment).
- **Tracker:** BoT-SORT (`botsort.yaml` default, optional `backend/configs/botsort_drone.yaml` preset with `sparseOptFlow` Global Motion Compensation and `with_reid: False`, plus `bytetrack.yaml` for benchmarking).
- **Default inference parameters:** `INFERENCE_IMAGE_SIZE=640`, `CONFIDENCE_THRESHOLD=0.35`, `FRAME_SAMPLE_FPS=5`.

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
- **Primary dataset to investigate:** **RDD2022** (Road Damage Dataset 2022), specifically the **China Drone** subset captured from aerial viewpoints.
- **Source:** Figshare DOI `10.6084/m9.figshare.21431547` / `sekilab/RoadDamageDetector`.
- **Format:** Raw annotations use Pascal VOC XML; convert using `backend/scripts/convert_voc_to_yolo.py`.
- **License:** **CC BY-SA 4.0** (verify terms before redistributing derived datasets or models; give appropriate attribution and respect ShareAlike requirements).

## Training Details
- **Status:** **Not trained during MVP build.** No dataset or GPU was present on the local development machine (Intel Core i5-8350U, Intel UHD Graphics 620, no CUDA).
- **Optional script:** `backend/scripts/train_rdd2022.py` supports fine-tuning from a YOLO base checkpoint on a CUDA GPU or cloud notebook.

## Evaluation Metrics
- **Precision / Recall / mAP@50 / mAP@50-95:** **Unmeasured.** Do not cite benchmark figures until a checkpoint is evaluated on a held-out validation split.
- **Inference FPS:** **Unmeasured on real road-damage weights.** Measured per inspection at runtime and stored in SQLite (`processing_fps` and `inference_fps`).

## Known Limitations
1. No road-damage weights included — real road damage detection cannot be verified until a trained checkpoint is supplied.
2. Aerial imagery differs sharply by altitude, sun angle, shadow, motion blur, and asphalt color; models trained on China Drone footage may generalize poorly to other regions or flight altitudes without fine-tuning.
3. Tracking IDs reduce repeated counting across consecutive frames, but severe occlusion, fast camera rotation, or low sample rates can cause ID switches or untracked detections (`track_id = null`).
4. Hardware without CUDA runs on CPU only, which limits achievable FPS at `640` input resolution.

## Licensing Notes
- **Ultralytics YOLO:** Check Ultralytics licensing (AGPL-3.0 / Enterprise) before commercial redistribution.
- **RDD2022 dataset:** CC BY-SA 4.0.
