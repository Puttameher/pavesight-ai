import type { InspectionStatus, ModelHealthState } from '../types'

const CLASS_COLORS: Record<string, string> = {
  D00: 'var(--ps-d00)',
  D10: 'var(--ps-d10)',
  D20: 'var(--ps-d20)',
  D40: 'var(--ps-d40)',
  D50: 'var(--ps-d50)',
}

const DEFAULT_DISPLAY_NAMES: Record<string, string> = {
  D00: 'Longitudinal crack',
  D10: 'Transverse crack',
  D20: 'Alligator crack',
  D40: 'Pothole',
  D50: 'Repair patch',
}

export function getClassColor(className: string): string {
  return CLASS_COLORS[className.toUpperCase()] ?? 'var(--ps-cobalt-ink)'
}

export function getClassDisplayName(
  className: string,
  displayNames?: Record<string, string>,
): string {
  if (displayNames && displayNames[className]) {
    return displayNames[className]
  }
  return DEFAULT_DISPLAY_NAMES[className.toUpperCase()] ?? className
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—'
  }
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatTimestamp(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '00:00.0'
  }
  const clamped = Math.max(0, seconds)
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—'
  }
  return `${Math.max(0, Math.min(100, value)).toFixed(digits)}%`
}

export function formatConfidence(conf: number): string {
  if (!Number.isFinite(conf)) return '—'
  const pct = conf <= 1 ? conf * 100 : conf
  return `${pct.toFixed(1)}%`
}

export function formatFps(fps: number | null | undefined): string {
  if (fps === null || fps === undefined || !Number.isFinite(fps)) {
    return '0.0'
  }
  return fps.toFixed(1)
}

export function formatInteger(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '0'
  }
  return new Intl.NumberFormat().format(Math.round(value))
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let idx = 0
  let value = bytes
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx += 1
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

export function getInspectionStatusLabel(status: InspectionStatus): string {
  switch (status) {
    case 'queued':
      return 'Queued'
    case 'processing':
      return 'Processing'
    case 'completed':
      return 'Completed'
    case 'stopped':
      return 'Stopped'
    case 'failed':
      return 'Failed'
  }
}

export function getModelStatusLabel(status: ModelHealthState): string {
  switch (status) {
    case 'loaded':
      return 'Engine ready'
    case 'not_configured':
      return 'Unavailable'
    case 'unsupported_classes':
      return 'Incompatible'
    case 'error':
      return 'Engine error'
  }
}

export function getTrackerDisplayName(tracker: string | null | undefined): string {
  const cleaned = (tracker ?? '').trim().toLowerCase()
  if (cleaned === 'botsort_drone.yaml') return 'BoT-SORT Drone'
  if (cleaned === 'bytetrack.yaml') return 'ByteTrack'
  if (cleaned === 'botsort.yaml' || !cleaned) return 'BoT-SORT'
  return cleaned.replace(/\.ya?ml$/i, '')
}

export function getModelDisplayName(name: string | null | undefined): string {
  if (!name) return '—'
  if (name.toLowerCase().endsWith('.pt')) return 'YOLO11n · RDD2022'
  return name
}

export function getVideoFormatLabel(codec: string | null | undefined): string {
  if (!codec) return '—'
  const lower = codec.toLowerCase()
  if (lower === 'avc1' || lower === 'h264' || lower === 'x264') return 'MP4 (H.264)'
  if (lower === 'mp4v') return 'MP4 (MPEG-4)'
  return `MP4 (${codec})`
}

export function isInspectionActive(status: InspectionStatus | null | undefined): boolean {
  return status === 'queued' || status === 'processing'
}

export function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.')
  if (dot < 0) return ''
  return filename.slice(dot).toLowerCase()
}

export function formatBbox(x1: number, y1: number, x2: number, y2: number): string {
  return `${Math.round(x1)}, ${Math.round(y1)} → ${Math.round(x2)}, ${Math.round(y2)}`
}

export function isModelErrorCode(code: string | null | undefined): boolean {
  return (
    code === 'MODEL_NOT_CONFIGURED' ||
    code === 'MODEL_UNSUPPORTED_CLASSES' ||
    code === 'MODEL_LOAD_ERROR'
  )
}
