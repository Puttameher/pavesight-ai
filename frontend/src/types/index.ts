export type ModelHealthState =
  | 'not_configured'
  | 'loaded'
  | 'error'
  | 'unsupported_classes'

export type InspectionStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'stopped'
  | 'failed'

export type SourceType = 'upload' | 'rtsp'

export interface ModelStatusResponse {
  status: ModelHealthState
  loaded: boolean
  device: string
  device_label: string
  cuda_available: boolean
  tracker: string
  confidence_threshold: number
  inference_image_size: number
  frame_sample_fps: number
  supported_classes: Record<string, string>
  class_display_names: Record<string, string>
  expected_classes: Record<string, string>
  error_message: string | null
}

export interface StorageInfoResponse {
  max_upload_mb: number
  allowed_extensions: string[]
}

export interface DashboardSummaryResponse {
  total_inspections: number
  total_frame_detections: number
  unique_tracked_objects: number
  current_processing_fps: number
}

export interface HealthResponse {
  status: 'ok'
  app_name: string
  version: string
  model: ModelStatusResponse
  busy?: boolean
  active_inspection_id: string | null
  storage: StorageInfoResponse
  summary: DashboardSummaryResponse
}

export interface DetectionRecord {
  id: number
  inspection_id: string
  frame_number: number
  timestamp_seconds: number
  track_id: number | null
  class_name: string
  display_name: string
  confidence: number
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface TimelinePoint {
  time_second: number
  frame_detections: number
  unique_new_tracks: number
  by_class: Record<string, number>
}

export interface InspectionSummary {
  id: string
  source_type: SourceType
  source_name: string
  status: InspectionStatus
  started_at: string
  completed_at: string | null
  duration_seconds: number
  frames_processed: number
  total_frames: number | null
  progress_percent: number | null
  video_fps: number | null
  video_width: number | null
  video_height: number | null
  processing_fps: number
  inference_fps: number
  total_frame_detections: number
  unique_tracked_objects: number
  untracked_frame_detections: number
  class_counts: Record<string, number>
  frame_class_counts: Record<string, number>
  untracked_class_counts: Record<string, number>
  confidence_threshold: number
  frame_sample_fps: number
  tracker: string
  model_checkpoint: string | null
  output_codec: string | null
  annotated_video_available: boolean
  error_message: string | null
}

export interface InspectionDetail extends InspectionSummary {
  recent_detections: DetectionRecord[]
  timeline: TimelinePoint[]
  display_names: Record<string, string>
  total_detections_stored: number
}

export interface InspectionListResponse {
  items: InspectionSummary[]
  total: number
}

export interface PaginatedDetectionsResponse {
  items: DetectionRecord[]
  total: number
  limit: number
  offset: number
}

export interface LiveOverlayDetection {
  class_name: string
  display_name: string
  track_id: number | null
  confidence: number
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface LiveOverlayFrame {
  frame_number: number
  timestamp_seconds: number
  detections: LiveOverlayDetection[]
}

export interface LiveOverlayResponse {
  inspection_id: string
  status: InspectionStatus
  video_width: number | null
  video_height: number | null
  frames_processed: number
  total_frames: number | null
  scanned_until_seconds: number
  frames: LiveOverlayFrame[]
}

export interface InspectionTuningOptions {
  confidence_threshold?: number
  frame_sample_fps?: number
  tracker?: string
}

export interface RtspInspectionPayload extends InspectionTuningOptions {
  stream_url: string
}

export type AppRoute =
  | { page: 'overview' }
  | { page: 'inspections' }
  | { page: 'inspection-detail'; id: string }
  | { page: 'model' }

export const TRACKER_OPTIONS = [
  { value: 'botsort.yaml', label: 'BoT-SORT (default)' },
  { value: 'botsort_drone.yaml', label: 'BoT-SORT Drone' },
  { value: 'bytetrack.yaml', label: 'ByteTrack' },
] as const
