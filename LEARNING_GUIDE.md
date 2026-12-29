# PaveSight AI — Learning Guide

This guide explains every concept behind PaveSight AI in plain language, tied directly to the actual files in this repository.

## 1. What is a video frame?
A video is a rapid sequence of still images stacked in time. At 30 FPS (frames per second), a 10-second drone clip contains 300 individual images. Each image is stored in memory as a 3D NumPy array with shape `(height, width, 3)` holding Blue, Green, and Red pixel intensities from `0` to `255` (OpenCV uses **BGR** order instead of RGB).

## 2. What does OpenCV do?
OpenCV (`cv2`) handles all video I/O and drawing in `backend/app/services/video_processor.py`:
- `cv2.VideoCapture` opens uploaded `.mp4`/`.mov`/`.avi` files or live `rtsp://` camera streams.
- `cap.grab()` advances past skipped frames quickly without full decoding on CPU; `cap.retrieve()` decodes only the frames we sample (default target: ~5 FPS).
- `cv2.rectangle()` and `cv2.putText()` draw bounding boxes, labels, confidence, track IDs, and the top-left HUD bar onto each frame.
- `cv2.VideoWriter` encodes annotated frames back into an `.mp4` file.
- `cv2.imencode(".jpg", ...)` compresses each annotated frame into JPEG bytes for the live browser preview.

## 3. What is a CNN?
A **Convolutional Neural Network (CNN)** learns visual patterns directly from pixels. Small sliding filters (kernels) scan the image to detect simple edges in early layers, textures and crack lines in middle layers, and complete shapes (like a pothole rim or alligator-crack mesh) in deeper layers.

## 4. What is YOLO?
**YOLO ("You Only Look Once")** is a family of real-time object-detection neural networks (loaded via Ultralytics in `backend/app/services/detector.py`). Unlike older two-stage detectors that propose candidate regions and then classify each one separately, YOLO predicts all bounding boxes and class probabilities across the entire image in a single forward pass.

## 5. What is object detection?
Image classification answers *"Is there damage somewhere in this picture?"* Object detection goes further: it finds **where** every damaged area is and **what kind** it is (`D00`, `D10`, `D20`, `D40`), even when multiple defects appear in the same frame.

## 6. What are bounding boxes?
A bounding box is the tight rectangle around a detected object, stored as four pixel coordinates:
- `(x1, y1)`: top-left corner
- `(x2, y2)`: bottom-right corner

Ultralytics internally resizes (letterboxes) each frame to `INFERENCE_IMAGE_SIZE=640`, runs the neural network, and maps `(x1, y1, x2, y2)` back to the **original** frame pixel dimensions so annotations line up cleanly.

## 7. What is confidence?
Confidence is a score from `0.0` to `1.0` (displayed as `0%`–`100%`) expressing how strongly the model believes a box contains a real instance of that class. Filtering with `CONFIDENCE_THRESHOLD=0.35` drops low-certainty boxes to reduce false alarms, though raising it too high can miss faint hairline cracks.

## 8. What is object tracking?
Object detection runs independently on each frame — it has no memory. If a drone hovers over a pothole for 2 seconds at 5 FPS, the detector reports 10 separate pothole boxes. **Object tracking** links detections across consecutive frames and assigns a persistent integer `track_id` (e.g., `#4`) so we know those 10 boxes represent **one** physical road defect.

## 9. What does BoT-SORT do?
**BoT-SORT** (default in `backend/configs/botsort_drone.yaml` and `botsort.yaml`) improves on simpler trackers for moving drone footage:
1. **Kalman Filter** predicts where each tracked box should move in the next frame.
2. **Global Motion Compensation (`gmc_method: sparseOptFlow`)** tracks background keypoints to estimate how much the **drone camera itself** moved or tilted, preventing stationary road cracks from drifting out of sync with their predicted boxes.
3. **Two-stage association** matches high-confidence detections first, then rescues lower-confidence boxes (`track_low_thresh: 0.10`) so brief motion blur doesn't break a track ID.

You can switch to `bytetrack.yaml` in the UI controls to compare motion-only tracking against BoT-SORT.

## 10. How does FastAPI communicate with React?
FastAPI serves JSON REST endpoints under `/api` (defined in `backend/app/routes/inspections.py`):
- React calls `POST /api/inspections/upload` (multipart form upload) or `POST /api/inspections/rtsp` (JSON).
- FastAPI returns `202 Accepted` immediately with a UUID inspection ID while processing runs on a background thread.
- React polls `GET /api/health` and `GET /api/inspections/{id}` every 1.5 seconds during active runs to update counters, progress bars, and recent detection events.

## 11. How does MJPEG streaming work?
**MJPEG (Motion JPEG)** sends a continuous stream of JPEG images over a single HTTP response with header `Content-Type: multipart/x-mixed-replace; boundary=frame`. Each time `video_processor.py` annotates a frame, `InspectionManager` notifies waiting stream generators via `threading.Condition`. The browser displays live video natively with a plain `<img src="/api/inspections/{id}/stream" />` tag — no WebSockets or HLS server needed.

## 12. How does SQLite store the results?
`backend/app/database.py` uses two tables:
- `inspections`: one row per upload or RTSP run (timestamps, source name, duration, frames processed, measured FPS, status, output codec, error message).
- `detections`: one row per detected bounding box in a sampled frame (`frame_number`, `timestamp_seconds`, nullable `track_id`, `class_name`, `confidence`, `x1`, `y1`, `x2`, `y2`).

To count unique defects accurately, `compute_class_stats()` groups by `track_id`, ignores `NULL` (counting untracked detections separately), and picks each track's majority class.

## 13. What happens inside the model?
1. The raw BGR frame is normalized (`0–1` float tensor) and letterboxed to `640×640`.
2. The **backbone** extracts multi-scale visual features via convolutions.
3. The **neck** fuses coarse semantic features (large potholes) with fine spatial features (thin cracks).
4. The **head** outputs candidate boxes and class logits across grid scales.
5. **Non-Maximum Suppression (NMS)** removes heavily overlapping duplicate boxes for the same defect.

## 14. Full End-to-End Pipeline
1. Operator uploads an MP4/MOV/AVI or connects an RTSP URL.
2. FastAPI validates input format/size (or URL scheme), masks any RTSP password, and checks that a compatible road-damage model is loaded.
3. `InspectionManager` creates a SQLite record and spawns one background worker thread.
4. `detector.reset_tracker()` clears prior tracker memory.
5. OpenCV grabs frames and samples at ~`FRAME_SAMPLE_FPS`.
6. YOLO predicts bounding boxes, classes, and confidences.
7. BoT-SORT assigns persistent track IDs using optical-flow GMC.
8. Frames are annotated with boxes, labels, track IDs, and HUD telemetry.
9. Annotated frames are pushed to the MJPEG buffer and written to `backend/storage/processed/<id>.mp4`.
10. Detections are batched into SQLite; progress and measured FPS update every ~0.5s.
11. When finished or stopped, the record is finalized and downloadable as CSV, JSON, and annotated MP4.
