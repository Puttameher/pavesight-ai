export interface EmergingModelSpec {
  id: 'yolo11n-rdd2022' | 'botsort-drone' | 'bytetrack' | 'china-drone-ft'
  indexLabel: string
  category: 'DETECTOR' | 'TRACKER' | 'AERIAL'
  title: string
  shortTag: string
  summary: string
  artwork: string
  artworkAlt: string
  visualMotif: 'planes' | 'flow' | 'trajectory' | 'scancone'
  trackerValue?: string
  specs: Array<{ label: string; value: string }>
  highlights: string[]
  bestFor: string
}

/**
 * User-facing overview of PaveSight AI's detection models, tracking modes,
 * and aerial optimization capabilities. Zero internal paths or dev jargon.
 */
export const EMERGING_MODELS: EmergingModelSpec[] = [
  {
    id: 'yolo11n-rdd2022',
    indexLabel: '#1',
    category: 'DETECTOR',
    title: 'YOLO11n · RDD2022',
    shortTag: '4-Class Road Damage',
    summary:
      'High-efficiency vision detector trained across 30,651 road survey images to locate longitudinal cracks, transverse cracks, alligator cracking, and potholes in a single pass.',
    artwork: '/assets/model-yolo-engrave.jpg',
    artworkAlt: 'Cobalt engraving of perspective asphalt road decomposed into detection planes',
    visualMotif: 'planes',
    specs: [
      { label: 'Resolution', value: '640×640 px' },
      { label: 'Val / Test mAP@50', value: '53.3% / 55.7%' },
      { label: 'Defect classes', value: 'D00 D10 D20 D40' },
      { label: 'Model footprint', value: 'Lightweight (5.5 MB)' },
    ],
    highlights: [
      'Detects four core pavement distress types with calibrated confidence scores.',
      'Outputs pixel-accurate bounding boxes exported cleanly to CSV, JSON, and annotated video.',
      'Designed specifically for road inspection rather than generic everyday object recognition.',
    ],
    bestFor: 'Day-to-day road surveys, highway corridors, and municipal defect audits.',
  },
  {
    id: 'botsort-drone',
    indexLabel: '#2',
    category: 'TRACKER',
    title: 'BoT-SORT Drone',
    shortTag: 'Motion-Compensated',
    summary:
      'Aerial-tuned multi-object tracker using sparse optical-flow camera stabilization to keep crack and pothole IDs locked while a drone pans, drifts, or rotates.',
    artwork: '/assets/model-botsort-engrave.jpg',
    artworkAlt: 'Cobalt engraving of optical-flow motion vector arrows across curved aerial highway',
    visualMotif: 'flow',
    trackerValue: 'botsort_drone.yaml',
    specs: [
      { label: 'Mode', value: 'Aerial GMC' },
      { label: 'Stabilization', value: 'Optical Flow' },
      { label: 'Speed profile', value: 'Balanced' },
      { label: 'Deduplication', value: 'High stability' },
    ],
    highlights: [
      'Prevents the same crack or pothole from being counted repeatedly across moving frames.',
      'Maintains consistent track IDs during altitude shifts, wind sway, and panning turns.',
      'Combines frame-level hits into clean, deduplicated per-defect totals automatically.',
    ],
    bestFor: 'Moving drone flyovers, curved highways, and handheld or vehicle-mounted sweeps.',
  },
  {
    id: 'bytetrack',
    indexLabel: '#3',
    category: 'TRACKER',
    title: 'ByteTrack',
    shortTag: 'High-Speed Tracking',
    summary:
      'Fast two-stage motion tracker engineered for minimal processing overhead on smooth, steady, or fixed-angle road inspection feeds.',
    artwork: '/assets/model-bytetrack-engrave.jpg',
    artworkAlt: 'Cobalt engraving of sequential frame windows connected by association diagonals',
    visualMotif: 'trajectory',
    trackerValue: 'bytetrack.yaml',
    specs: [
      { label: 'Mode', value: 'Two-Stage IoU' },
      { label: 'Stabilization', value: 'Pure Motion' },
      { label: 'Speed profile', value: 'Fastest' },
      { label: 'Deduplication', value: 'Steady feeds' },
    ],
    highlights: [
      'Maximizes throughput when processing long highway recordings on standard hardware.',
      'Recovers temporarily occluded cracks during brief shadow passes or lighting dips.',
      'Uses majority-vote classification per track ID for consistent report labels.',
    ],
    bestFor: 'Long dashcam clips, tripod cameras, and rapid first-pass corridor screening.',
  },
  {
    id: 'china-drone-ft',
    indexLabel: '#4',
    category: 'AERIAL',
    title: 'Aerial Drone Profile',
    shortTag: 'Overhead Perspective',
    summary:
      'Domain-adaptation roadmap tuned for nadir and oblique UAV imagery from the RDD2022 China Drone dataset, closing the gap between street-level and bird’s-eye pavement views.',
    artwork: '/assets/model-drone-engrave.jpg',
    artworkAlt: 'Cobalt technical engraving of a survey quadcopter scanning an aerial interchange',
    visualMotif: 'scancone',
    specs: [
      { label: 'Dataset', value: 'RDD2022 Aerial' },
      { label: 'Viewpoint', value: 'Nadir / Oblique' },
      { label: 'Target', value: 'Fine pavement cracks' },
      { label: 'Status', value: 'Planned' },
    ],
    highlights: [
      'Addresses thin surface fractures viewed from higher altitudes where scale shrinks sharply.',
      'Supports balanced cross-altitude evaluation across dry, weathered, and patched asphalt.',
      'Pairs naturally with BoT-SORT Drone stabilization for wide-area highway mapping.',
    ],
    bestFor: 'High-altitude UAV mapping and specialized municipal asphalt surveys.',
  },
]

export const DAMAGE_TAXONOMY_INFO = [
  {
    code: 'D00',
    name: 'Longitudinal crack',
    description: 'Linear fracture running parallel to the lane centerline or wheel path.',
  },
  {
    code: 'D10',
    name: 'Transverse crack',
    description: 'Crack extending perpendicular across the road width, often from thermal stress.',
  },
  {
    code: 'D20',
    name: 'Alligator crack',
    description: 'Interconnected fatigue cracking forming a mesh or scaly pattern under heavy load.',
  },
  {
    code: 'D40',
    name: 'Pothole',
    description: 'Localized bowl-shaped depression where asphalt surface material has broken away.',
  },
] as const
