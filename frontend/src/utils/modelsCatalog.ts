export interface EmergingModelSpec {
  id: 'yolo11n-rdd2022' | 'botsort-drone' | 'bytetrack' | 'china-drone-ft'
  indexLabel: string
  category: 'DETECTOR' | 'TRACKER' | 'FINE-TUNE'
  title: string
  shortTag: string
  summary: string
  artwork: string
  artworkAlt: string
  visualMotif: 'planes' | 'flow' | 'trajectory' | 'scancone'
  trackerValue?: string
  specs: Array<{ label: string; value: string }>
  highlights: string[]
  commandLabel: string
  command: string
  commandNote: string
}

/**
 * Grounded directly in MODEL_CARD.md, backend/configs/, and backend/scripts/.
 * Zero fabricated live telemetry — metrics reflect upstream published figures
 * or measured local repo specs.
 */
export const EMERGING_MODELS: EmergingModelSpec[] = [
  {
    id: 'yolo11n-rdd2022',
    indexLabel: '#1',
    category: 'DETECTOR',
    title: 'YOLO11n · RDD2022',
    shortTag: 'Solenvo / 5.5 MB',
    summary:
      'Single-stage road-damage backbone trained on 30,651 multi-country RDD2022 frames to isolate D00, D10, D20, and D40 surface defects at 640×640.',
    artwork: '/assets/model-yolo-engrave.jpg',
    artworkAlt: 'Cobalt engraving of perspective asphalt road decomposed into detection planes',
    visualMotif: 'planes',
    specs: [
      { label: 'Input size', value: '640×640 px' },
      { label: 'Val / Test mAP@50', value: '53.3% / 55.7%' },
      { label: 'Taxonomy', value: 'D00 D10 D20 D40' },
      { label: 'License', value: 'AGPL-3.0' },
    ],
    highlights: [
      'Inspects checkpoint class names on load and rejects generic COCO weights automatically.',
      'Upstream Solenvo weights use EMA scheduling across 24 epochs on an NVIDIA A100.',
      'Compatible with optional D50 Repair patch class when supplied by custom weights.',
    ],
    commandLabel: 'Fetch verified checkpoint (PowerShell)',
    command:
      'curl.exe -fL "https://huggingface.co/Solenvo/yolo11n-rdd2022/resolve/main/yolo11n-rdd2022.pt" -o "backend/models/best.pt"',
    commandNote: 'SHA-256: D262EA5C4F834CC39E3FCAF6C63B5C00012AA69B48B1F2B5D4FCEF561162A598',
  },
  {
    id: 'botsort-drone',
    indexLabel: '#2',
    category: 'TRACKER',
    title: 'BoT-SORT Drone',
    shortTag: 'sparseOptFlow GMC',
    summary:
      'Aerial-tuned tracker configuration combining Kalman state prediction with sparse optical-flow Global Motion Compensation to hold track IDs through UAV pans.',
    artwork: '/assets/model-botsort-engrave.jpg',
    artworkAlt: 'Cobalt engraving of optical-flow motion vector arrows across curved aerial highway',
    visualMotif: 'flow',
    trackerValue: 'botsort_drone.yaml',
    specs: [
      { label: 'Config preset', value: 'botsort_drone.yaml' },
      { label: 'Motion comp.', value: 'sparseOptFlow' },
      { label: 'Re-ID head', value: 'Disabled (fast)' },
      { label: 'Smoke test', value: '15 hits → 1 ID' },
    ],
    highlights: [
      'Compensates for camera translation and yaw so cracks are not double-counted across frames.',
      'Local smoke test on Norway_000891 pan consolidated 15 frame detections into 1 unique object.',
      'Resets Kalman and tracker memory cleanly between every inspection run.',
    ],
    commandLabel: 'Config path',
    command: 'backend/configs/botsort_drone.yaml',
    commandNote: 'Activate directly inside the Overview capture parameters dock.',
  },
  {
    id: 'bytetrack',
    indexLabel: '#3',
    category: 'TRACKER',
    title: 'ByteTrack',
    shortTag: 'High-speed assoc.',
    summary:
      'Pure-motion two-stage box association pairing high- and low-confidence detections for maximum CPU throughput on steady or nadir-locked survey corridors.',
    artwork: '/assets/model-bytetrack-engrave.jpg',
    artworkAlt: 'Cobalt engraving of sequential frame windows connected by association diagonals',
    visualMotif: 'trajectory',
    trackerValue: 'bytetrack.yaml',
    specs: [
      { label: 'Config preset', value: 'bytetrack.yaml' },
      { label: 'Association', value: 'Two-stage IoU' },
      { label: 'Compute cost', value: 'Lowest latency' },
      { label: 'Best for', value: 'Stable camera feeds' },
    ],
    highlights: [
      'Skips optical-flow warping overhead for faster CPU-only frame throughput benchmarking.',
      'Retains low-score occluded cracks across brief shadow transitions before dropping tracks.',
      'Majority-votes class labels per track ID when aggregating inspection summaries.',
    ],
    commandLabel: 'Config path',
    command: 'bytetrack.yaml',
    commandNote: 'Built-in Ultralytics preset selectable for comparative inspection runs.',
  },
  {
    id: 'china-drone-ft',
    indexLabel: '#4',
    category: 'FINE-TUNE',
    title: 'China Drone FT',
    shortTag: 'VOC → YOLO aerial',
    summary:
      'Reproducible fine-tuning workflow converting RDD2022 China Drone Pascal VOC XML annotations into YOLO format tailored for true overhead drone altitude.',
    artwork: '/assets/model-drone-engrave.jpg',
    artworkAlt: 'Cobalt technical engraving of a survey quadcopter scanning an aerial interchange',
    visualMotif: 'scancone',
    specs: [
      { label: 'Dataset subset', value: 'RDD2022 China Drone' },
      { label: 'Source format', value: 'Pascal VOC XML' },
      { label: 'License', value: 'CC BY-SA 4.0' },
      { label: 'Target install', value: 'backend/models/best.pt' },
    ],
    highlights: [
      'Closes the domain gap between street-level RDD2022 views and nadir/oblique UAV imagery.',
      'Deterministic 80/20 train/validation split using seed 42 for repeatable benchmarks.',
      'Automatically installs the resulting best.pt checkpoint straight into the backend slot.',
    ],
    commandLabel: 'Convert XML labels & train',
    command:
      'python backend/scripts/convert_voc_to_yolo.py --source-dir datasets/RDD2022/China_Drone/train --output-dir datasets/rdd2022_china_drone_yolo --val-ratio 0.2 --seed 42',
    commandNote: 'Follow with backend/scripts/train_rdd2022.py on CUDA GPU or cloud notebook.',
  },
]
