import type {
  HealthResponse,
  InspectionDetail,
  InspectionListResponse,
  InspectionStatus,
  InspectionSummary,
  InspectionTuningOptions,
  LiveOverlayResponse,
  PaginatedDetectionsResponse,
  RtspInspectionPayload,
  SourceType,
} from '../types'

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim()
const API_BASE = RAW_BASE.endsWith('/') ? RAW_BASE.slice(0, -1) : RAW_BASE

export class ApiError extends Error {
  readonly status: number
  readonly errorCode: string | null

  constructor(message: string, status: number, errorCode: string | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errorCode = errorCode
  }
}

function buildUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${normalized}`
}

async function parseError(response: Response): Promise<ApiError> {
  const headerCode = response.headers.get('X-Error-Code')
  let detail = `${response.status} ${response.statusText || 'Request failed'}`
  let errorCode: string | null = headerCode

  try {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as {
        detail?: unknown
        error_code?: unknown
      }
      if (typeof body.detail === 'string' && body.detail.trim()) {
        detail = body.detail
      } else if (Array.isArray(body.detail) && body.detail.length > 0) {
        const first = body.detail[0] as { msg?: unknown; loc?: unknown }
        if (typeof first.msg === 'string') {
          detail = first.msg
        }
      }
      if (typeof body.error_code === 'string' && body.error_code.trim()) {
        errorCode = body.error_code
      }
    }
  } catch {
    // Keep fallback status message when response body cannot be parsed.
  }

  return new ApiError(detail, response.status, errorCode)
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(buildUrl(path), init)
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? 'Unable to reach the inspection service right now. Please try again in a moment.'
        : 'Unable to reach the inspection service right now. Please try again.'
    throw new ApiError(message, 0, 'NETWORK_ERROR')
  }

  if (!response.ok) {
    throw await parseError(response)
  }
  return (await response.json()) as T
}

export async function getHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health')
}

export interface ListInspectionsParams {
  status?: InspectionStatus | ''
  source_type?: SourceType | ''
  limit?: number
}

export async function listInspections(
  params: ListInspectionsParams = {},
): Promise<InspectionListResponse> {
  const search = new URLSearchParams()
  if (params.status) search.set('status', params.status)
  if (params.source_type) search.set('source_type', params.source_type)
  search.set('limit', String(params.limit ?? 100))
  return requestJson<InspectionListResponse>(`/api/inspections?${search.toString()}`)
}

export async function getInspectionDetail(id: string): Promise<InspectionDetail> {
  return requestJson<InspectionDetail>(`/api/inspections/${encodeURIComponent(id)}`)
}

export interface ListDetectionsParams {
  limit?: number
  offset?: number
  class_name?: string
  tracked_only?: boolean
}

export async function getInspectionDetections(
  id: string,
  params: ListDetectionsParams = {},
): Promise<PaginatedDetectionsResponse> {
  const search = new URLSearchParams()
  search.set('limit', String(params.limit ?? 100))
  search.set('offset', String(params.offset ?? 0))
  if (params.class_name) search.set('class_name', params.class_name)
  if (params.tracked_only) search.set('tracked_only', 'true')
  return requestJson<PaginatedDetectionsResponse>(
    `/api/inspections/${encodeURIComponent(id)}/detections?${search.toString()}`,
  )
}

export async function uploadInspection(
  file: File,
  options: InspectionTuningOptions = {},
): Promise<InspectionSummary> {
  const formData = new FormData()
  formData.append('file', file)
  if (options.confidence_threshold !== undefined) {
    formData.append('confidence_threshold', String(options.confidence_threshold))
  }
  if (options.frame_sample_fps !== undefined) {
    formData.append('frame_sample_fps', String(options.frame_sample_fps))
  }
  if (options.tracker) {
    formData.append('tracker', options.tracker)
  }
  return requestJson<InspectionSummary>('/api/inspections/upload', {
    method: 'POST',
    body: formData,
  })
}

export async function startRtspInspection(
  payload: RtspInspectionPayload,
): Promise<InspectionSummary> {
  return requestJson<InspectionSummary>('/api/inspections/rtsp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function stopInspection(id: string): Promise<InspectionSummary> {
  return requestJson<InspectionSummary>(`/api/inspections/${encodeURIComponent(id)}/stop`, {
    method: 'POST',
  })
}

export function getStreamUrl(id: string): string {
  return buildUrl(`/api/inspections/${encodeURIComponent(id)}/stream`)
}

export async function getInspectionOverlay(
  id: string,
  sinceFrame = -1,
): Promise<LiveOverlayResponse> {
  const search = new URLSearchParams({ since_frame: String(sinceFrame) })
  return requestJson<LiveOverlayResponse>(
    `/api/inspections/${encodeURIComponent(id)}/overlay?${search.toString()}`,
  )
}

export function getPreviewUrl(id: string, cacheBust?: string | number): string {
  const base = buildUrl(`/api/inspections/${encodeURIComponent(id)}/preview.jpg`)
  return cacheBust !== undefined ? `${base}?t=${encodeURIComponent(String(cacheBust))}` : base
}

export function getCsvReportUrl(id: string): string {
  return buildUrl(`/api/inspections/${encodeURIComponent(id)}/report.csv`)
}

export function getJsonReportUrl(id: string): string {
  return buildUrl(`/api/inspections/${encodeURIComponent(id)}/report.json`)
}

export function getAnnotatedVideoUrl(id: string, download = false): string {
  const base = buildUrl(`/api/inspections/${encodeURIComponent(id)}/annotated.mp4`)
  return download ? `${base}?download=1` : base
}
