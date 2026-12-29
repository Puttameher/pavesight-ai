import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Radio,
  SlidersHorizontal,
  Square,
  Upload,
} from 'lucide-react'
import { ApiError, getStreamUrl } from '../api/client'
import {
  TRACKER_OPTIONS,
  type InspectionDetail,
  type InspectionTuningOptions,
  type ModelStatusResponse,
  type StorageInfoResponse,
} from '../types'
import {
  formatFileSize,
  formatFps,
  formatInteger,
  formatPercent,
  getFileExtension,
  isInspectionActive,
  isModelErrorCode,
} from '../utils/format'
import { AnnotatedVideoPlayer } from './AnnotatedVideoPlayer'
import { InspectionStatusBadge } from './StatusBadge'

interface VideoWorkspaceProps {
  selectedInspection: InspectionDetail | null
  activeInspectionId: string | null
  model: ModelStatusResponse | null
  storage: StorageInfoResponse | null
  hasAnyInspections: boolean
  onUpload: (file: File, options: InspectionTuningOptions) => Promise<void>
  onStartRtsp: (streamUrl: string, options: InspectionTuningOptions) => Promise<void>
  onStop: (id: string) => Promise<void>
  onOpenReport: (id: string) => void
  onOpenModelStatus: () => void
  onOpenModalTab: (tab: 'upload' | 'rtsp') => void
}

export function VideoWorkspace({
  selectedInspection,
  activeInspectionId,
  model,
  storage,
  hasAnyInspections,
  onUpload,
  onStartRtsp,
  onStop,
  onOpenReport,
  onOpenModelStatus,
  onOpenModalTab,
}: VideoWorkspaceProps) {
  const [rtspUrl, setRtspUrl] = useState('')
  const [showTuning, setShowTuning] = useState(false)
  const [confidence, setConfidence] = useState<number>(model?.confidence_threshold ?? 0.25)
  const [sampleFps, setSampleFps] = useState<number>(model?.frame_sample_fps ?? 5)
  const [tracker, setTracker] = useState<string>(model?.tracker ?? 'botsort.yaml')
  const [busyAction, setBusyAction] = useState<'upload' | 'rtsp' | 'stop' | null>(null)
  const [error, setError] = useState<{ message: string; code: string | null } | null>(null)
  const [streamError, setStreamError] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const rtspInputRef = useRef<HTMLInputElement | null>(null)

  const allowedExtensions = storage?.allowed_extensions ?? ['.mp4', '.mov', '.avi']
  const maxUploadMb = storage?.max_upload_mb ?? 500

  useEffect(() => {
    if (!model) return
    setConfidence(model.confidence_threshold)
    setSampleFps(model.frame_sample_fps)
    setTracker(model.tracker || 'botsort.yaml')
  }, [model?.confidence_threshold, model?.frame_sample_fps, model?.tracker])

  const isSelectedActive = isInspectionActive(selectedInspection?.status)
  const hasActiveRun = activeInspectionId !== null || isSelectedActive

  useEffect(() => {
    setStreamError(false)
  }, [selectedInspection?.id, selectedInspection?.status])

  const tuningOptions = (): InspectionTuningOptions => ({
    confidence_threshold: confidence,
    frame_sample_fps: sampleFps,
    tracker,
  })

  const handleFileChange = async (file: File | null) => {
    if (!file) return
    setError(null)
    const ext = getFileExtension(file.name)
    if (!allowedExtensions.includes(ext)) {
      setError({
        message: `Unsupported format "${ext || 'unknown'}". Allowed formats: ${allowedExtensions.join(', ')}.`,
        code: 'VALIDATION',
      })
      return
    }
    if (file.size === 0) {
      setError({ message: 'Selected video file is empty.', code: 'VALIDATION' })
      return
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      setError({
        message: `File size (${formatFileSize(file.size)}) exceeds the ${maxUploadMb} MB limit.`,
        code: 'VALIDATION',
      })
      return
    }

    setBusyAction('upload')
    try {
      await onUpload(file, tuningOptions())
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, code: err.errorCode })
      } else {
        setError({
          message: err instanceof Error ? err.message : 'Failed to upload video.',
          code: null,
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleConnectRtsp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const trimmed = rtspUrl.trim()
    if (!trimmed) {
      setError({ message: 'Enter an RTSP stream URL before connecting.', code: 'VALIDATION' })
      return
    }
    if (!/^rtsps?:\/\//i.test(trimmed)) {
      setError({
        message: 'Stream URL must begin with rtsp:// or rtsps://.',
        code: 'VALIDATION',
      })
      return
    }

    setBusyAction('rtsp')
    try {
      await onStartRtsp(trimmed, tuningOptions())
      setRtspUrl('')
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, code: err.errorCode })
      } else {
        setError({
          message: err instanceof Error ? err.message : 'Failed to connect RTSP stream.',
          code: null,
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleStop = async () => {
    const targetId = isSelectedActive ? selectedInspection?.id : activeInspectionId
    if (!targetId) return
    setError(null)
    setBusyAction('stop')
    try {
      await onStop(targetId)
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, code: err.errorCode })
      } else {
        setError({
          message: err instanceof Error ? err.message : 'Failed to stop active inspection.',
          code: null,
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  const isModelError = isModelErrorCode(error?.code)

  const progress = selectedInspection?.progress_percent ?? null

  return (
    <section className="panel-frame flex flex-col overflow-hidden">
      {/* Viewport header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#273038] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Monitoring viewport</h2>
          {selectedInspection && (
            <>
              <span className="text-[#37444F]">/</span>
              <span className="max-w-[200px] truncate font-mono text-[11.5px] text-[#97A3AE] sm:max-w-[280px]">
                {selectedInspection.source_name}
              </span>
              <InspectionStatusBadge status={selectedInspection.status} />
            </>
          )}
        </div>

        {selectedInspection && (
          <div className="flex items-center gap-3 font-mono text-[11px] text-[#97A3AE] tabular-nums">
            {selectedInspection.video_width && selectedInspection.video_height && (
              <span className="hidden sm:inline">
                {selectedInspection.video_width}×{selectedInspection.video_height}
              </span>
            )}
            <button
              type="button"
              onClick={() => onOpenReport(selectedInspection.id)}
              className="font-sans text-[12px] font-medium text-[#4CB5C3] transition-colors hover:text-[#E8EDF2]"
            >
              Open report
            </button>
          </div>
        )}
      </div>

      {/* 16:9 Monitoring bay */}
      <div className="viewport-brackets relative aspect-video w-full overflow-hidden bg-[#0E1114]">
        {isSelectedActive && selectedInspection ? (
          <>
            {streamError ? (
              <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                <AlertCircle className="h-6 w-6 text-[#E5B84B]" />
                <p className="mt-2.5 text-[13px] font-medium text-[#E8EDF2]">
                  Waiting for live video frames
                </p>
                <p className="mt-1 max-w-sm text-[12px] text-[#97A3AE]">
                  The MJPEG stream interrupted or is still initializing. Telemetry updates will
                  continue automatically.
                </p>
              </div>
            ) : (
              <img
                key={selectedInspection.id}
                src={getStreamUrl(selectedInspection.id)}
                alt={`Live stream for ${selectedInspection.source_name}`}
                onError={() => setStreamError(true)}
                className="h-full w-full object-contain"
              />
            )}

            {/* Live telemetry overlay bar */}
            <div className="absolute inset-x-0 bottom-0 z-20 border-t border-[#273038]/80 bg-[#0E1114]/88 backdrop-blur-sm">
              {selectedInspection.source_type === 'upload' && progress !== null && (
                <div className="h-[2px] w-full bg-[#1B2228]">
                  <div
                    className="h-full bg-[#C6F135] transition-all duration-300"
                    style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[11px] tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[#C6F135]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#C6F135] animate-pulse" />
                    {selectedInspection.status === 'queued' ? 'QUEUED' : 'LIVE'}
                  </span>
                  <span className="text-[#E8EDF2]">
                    {selectedInspection.source_type === 'rtsp' ? 'RTSP' : 'UPLOAD'}
                  </span>
                  <span className="text-[#97A3AE]">
                    Frame{' '}
                    <span className="text-[#E8EDF2]">
                      {formatInteger(selectedInspection.frames_processed)}
                    </span>
                    {selectedInspection.total_frames
                      ? ` / ${formatInteger(selectedInspection.total_frames)}`
                      : ''}
                  </span>
                  {progress !== null && (
                    <span className="text-[#C6F135]">{formatPercent(progress, 0)}</span>
                  )}
                  <span className="text-[#97A3AE]">
                    Proc{' '}
                    <span className="text-[#E8EDF2]">
                      {formatFps(selectedInspection.processing_fps)}
                    </span>{' '}
                    fps
                  </span>
                  <span className="hidden text-[#97A3AE] sm:inline">
                    Infer{' '}
                    <span className="text-[#4CB5C3]">
                      {formatFps(selectedInspection.inference_fps)}
                    </span>{' '}
                    fps
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleStop}
                  disabled={busyAction === 'stop'}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[4px] border border-[#E05252]/40 bg-[#E05252]/15 px-2.5 text-[11.5px] font-medium text-[#E05252] transition-colors hover:bg-[#E05252]/25 disabled:opacity-50"
                >
                  <Square className="h-3 w-3 fill-current" />
                  {busyAction === 'stop' ? 'Stopping...' : 'Stop inspection'}
                </button>
              </div>
            </div>
          </>
        ) : selectedInspection ? (
          <AnnotatedVideoPlayer inspection={selectedInspection} />
        ) : (
          /* Standby reticle empty state */
          <div className="relative flex h-full w-full flex-col items-center justify-center px-6 text-center">
            <span className="viewport-bracket viewport-bracket--tl" aria-hidden="true" />
            <span className="viewport-bracket viewport-bracket--tr" aria-hidden="true" />
            <span className="viewport-bracket viewport-bracket--bl" aria-hidden="true" />
            <span className="viewport-bracket viewport-bracket--br" aria-hidden="true" />

            {/* Subtle horizontal centerline calibration ticks */}
            <div
              className="pointer-events-none absolute top-1/2 left-6 right-6 hidden h-px bg-[#273038]/60 sm:block"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-y-6 left-1/2 hidden w-px bg-[#273038]/60 sm:block"
              aria-hidden="true"
            />

            <div className="relative z-10 max-w-md rounded-[6px] border border-[#273038] bg-[#151A1F]/90 px-6 py-6 backdrop-blur-[2px]">
              <p className="font-mono text-[11px] text-[#4CB5C3]">
                {hasAnyInspections ? 'Standby · Select a run below' : 'Standby · No source active'}
              </p>
              <p className="mt-2 text-[14px] leading-relaxed font-medium text-[#E8EDF2]">
                Start your first road inspection by uploading drone footage or connecting a camera.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenModalTab('upload')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3.5 text-[12.5px] font-semibold text-[#0E1114] transition-colors hover:bg-[#9DC124]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload footage
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModalTab('rtsp')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#37444F] bg-[#1B2228] px-3.5 text-[12.5px] font-medium text-[#E8EDF2] transition-colors hover:border-[#4CB5C3] hover:text-[#4CB5C3]"
                >
                  <Radio className="h-3.5 w-3.5" />
                  Connect RTSP stream
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Control bar below viewport */}
      <div className="border-t border-[#273038] bg-[#151A1F] p-3.5">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <input
            ref={fileInputRef}
            type="file"
            accept={allowedExtensions.join(',')}
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />

          <button
            type="button"
            disabled={busyAction !== null || hasActiveRun}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[4px] border border-[#37444F] bg-[#1B2228] px-3.5 text-[12.5px] font-medium text-[#E8EDF2] transition-colors hover:border-[#C6F135] hover:text-[#C6F135] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {busyAction === 'upload' ? 'Uploading...' : 'Upload footage'}
          </button>

          <form
            onSubmit={handleConnectRtsp}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <Radio className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#697682]" />
              <input
                ref={rtspInputRef}
                type="url"
                value={rtspUrl}
                onChange={(e) => setRtspUrl(e.target.value)}
                disabled={busyAction !== null || hasActiveRun}
                placeholder="rtsp://camera-host:554/stream"
                aria-label="RTSP stream URL"
                className="h-9 w-full rounded-[4px] border border-[#273038] bg-[#0E1114] pr-3 pl-8 font-mono text-[12px] text-[#E8EDF2] placeholder-[#697682] transition-colors focus:border-[#C6F135] focus:outline-none disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={busyAction !== null || hasActiveRun}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-[4px] bg-[#1B2228] border border-[#37444F] px-3.5 text-[12.5px] font-medium text-[#E8EDF2] transition-colors hover:border-[#4CB5C3] hover:text-[#4CB5C3] disabled:opacity-50"
            >
              {busyAction === 'rtsp' ? 'Connecting...' : 'Connect'}
            </button>
          </form>

          <div className="flex items-center gap-2">
            {hasActiveRun && (
              <button
                type="button"
                onClick={handleStop}
                disabled={busyAction === 'stop'}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border border-[#E05252]/40 bg-[#E05252]/12 px-3 text-[12.5px] font-medium text-[#E05252] transition-colors hover:bg-[#E05252]/20 disabled:opacity-50"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowTuning((prev) => !prev)}
              aria-expanded={showTuning}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border border-[#273038] bg-[#0E1114]/60 px-2.5 text-[12px] text-[#97A3AE] transition-colors hover:border-[#37444F] hover:text-[#E8EDF2]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Parameters</span>
              {showTuning ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible P1 tuning row */}
        {showTuning && (
          <div className="mt-3 grid gap-3 rounded-[4px] border border-[#273038] bg-[#1B2228]/55 px-3.5 py-3 sm:grid-cols-3">
            <div>
              <div className="flex items-center justify-between text-[11.5px]">
                <label htmlFor="ws-conf" className="text-[#97A3AE]">
                  Confidence threshold
                </label>
                <span className="font-mono text-[#E8EDF2] tabular-nums">
                  {confidence.toFixed(2)}
                </span>
              </div>
              <input
                id="ws-conf"
                type="range"
                min={0.05}
                max={0.95}
                step={0.05}
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
                className="range-lime mt-2 w-full"
              />
            </div>

            <div>
              <label htmlFor="ws-fps" className="block text-[11.5px] text-[#97A3AE]">
                Frame sample FPS (0.5–30)
              </label>
              <input
                id="ws-fps"
                type="number"
                min={0.5}
                max={30}
                step={0.5}
                value={sampleFps}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  if (!Number.isNaN(val)) setSampleFps(val)
                }}
                className="mt-1 h-8 w-full rounded-[4px] border border-[#37444F] bg-[#0E1114] px-2.5 font-mono text-[12px] text-[#E8EDF2] tabular-nums focus:border-[#C6F135] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ws-tracker" className="block text-[11.5px] text-[#97A3AE]">
                Tracker configuration
              </label>
              <select
                id="ws-tracker"
                value={tracker}
                onChange={(e) => setTracker(e.target.value)}
                className="mt-1 h-8 w-full rounded-[4px] border border-[#37444F] bg-[#0E1114] px-2.5 text-[12px] text-[#E8EDF2] focus:border-[#C6F135] focus:outline-none"
              >
                {TRACKER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Inline error banner */}
        {error && (
          <div className="mt-3 flex flex-wrap items-start justify-between gap-2 rounded-[4px] border border-[#E05252]/35 bg-[#E05252]/10 px-3 py-2 text-[12px] text-[#E05252]">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error.message}</span>
            </div>
            {isModelError && (
              <button
                type="button"
                onClick={onOpenModelStatus}
                className="shrink-0 font-medium text-[#E8EDF2] underline underline-offset-2 hover:text-[#C6F135]"
              >
                Open Model Status
              </button>
            )}
          </div>
        )}

        {/* Failed inspection note if selected */}
        {!error && selectedInspection?.status === 'failed' && selectedInspection.error_message && (
          <div className="mt-3 flex items-start gap-2 rounded-[4px] border border-[#E05252]/30 bg-[#E05252]/8 px-3 py-2 text-[12px] text-[#E05252]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Inspection failed: {selectedInspection.error_message}
            </span>
          </div>
        )}
      </div>
    </section>
  )
}
