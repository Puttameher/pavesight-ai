import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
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
import { SPRING_CRISP, SPRING_PANEL } from '../utils/motion'
import { AnnotatedVideoPlayer } from './AnnotatedVideoPlayer'
import { InspectionStatusBadge } from './StatusBadge'

interface VideoWorkspaceProps {
  selectedInspection: InspectionDetail | null
  activeInspectionId: string | null
  model: ModelStatusResponse | null
  storage: StorageInfoResponse | null
  hasAnyInspections: boolean
  preferredTracker: string
  onTrackerChange: (tracker: string) => void
  onUpload: (file: File, options: InspectionTuningOptions) => Promise<void>
  onStartRtsp: (streamUrl: string, options: InspectionTuningOptions) => Promise<void>
  onStop: (id: string) => Promise<void>
  onOpenReport: (id: string) => void
  onOpenModelStatus: () => void
  onOpenModalTab: (tab: 'upload' | 'rtsp') => void
}

function getStandbyModelPill(model: ModelStatusResponse | null): { label: string; dot: string } {
  if (!model) {
    return { label: 'SYSTEM INIT', dot: 'bg-[var(--ps-ink-muted)]' }
  }
  switch (model.status) {
    case 'loaded': {
      const cleanName = model.checkpoint_filename
        ? model.checkpoint_filename.replace(/\.pt$/i, '').toUpperCase()
        : 'MODEL'
      return {
        label: `${cleanName} · ${model.device.toUpperCase()}`,
        dot: 'bg-[var(--ps-ok)]',
      }
    }
    case 'not_configured':
      return { label: 'WEIGHTS NEEDED', dot: 'bg-[var(--ps-warn)]' }
    case 'unsupported_classes':
      return { label: 'CLASS MISMATCH', dot: 'bg-[var(--ps-d20)]' }
    case 'error':
      return { label: 'MODEL ERROR', dot: 'bg-[var(--ps-err)]' }
  }
}

export function VideoWorkspace({
  selectedInspection,
  activeInspectionId,
  model,
  storage,
  hasAnyInspections,
  preferredTracker,
  onTrackerChange,
  onUpload,
  onStartRtsp,
  onStop,
  onOpenReport,
  onOpenModelStatus,
  onOpenModalTab,
}: VideoWorkspaceProps) {
  const [rtspUrl, setRtspUrl] = useState('')
  const [showTuning, setShowTuning] = useState(false)
  const [standbyMode, setStandbyMode] = useState<'engraving' | 'aerial'>('engraving')
  const [confidence, setConfidence] = useState<number>(model?.confidence_threshold ?? 0.35)
  const [sampleFps, setSampleFps] = useState<number>(model?.frame_sample_fps ?? 5)
  const [busyAction, setBusyAction] = useState<'upload' | 'rtsp' | 'stop' | null>(null)
  const [error, setError] = useState<{ message: string; code: string | null } | null>(null)
  const [streamError, setStreamError] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const rtspInputRef = useRef<HTMLInputElement | null>(null)
  const tuningContainerRef = useRef<HTMLDivElement | null>(null)

  const allowedExtensions = storage?.allowed_extensions ?? ['.mp4', '.mov', '.avi']
  const maxUploadMb = storage?.max_upload_mb ?? 500

  useEffect(() => {
    if (!model) return
    setConfidence(model.confidence_threshold)
    setSampleFps(model.frame_sample_fps)
  }, [model?.confidence_threshold, model?.frame_sample_fps])

  const isSelectedActive = isInspectionActive(selectedInspection?.status)
  const isStandby = !selectedInspection
  const hasActiveRun = activeInspectionId !== null || isSelectedActive

  useEffect(() => {
    setStreamError(false)
  }, [selectedInspection?.id, selectedInspection?.status])

  useEffect(() => {
    if (!showTuning) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowTuning(false)
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (
        tuningContainerRef.current &&
        !tuningContainerRef.current.contains(event.target as Node)
      ) {
        setShowTuning(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showTuning])

  const tuningOptions = (): InspectionTuningOptions => ({
    confidence_threshold: confidence,
    frame_sample_fps: sampleFps,
    tracker: preferredTracker,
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
  const clampedProgress =
    progress !== null ? Math.max(0, Math.min(100, progress)) / 100 : null

  const standbyModelPill = getStandbyModelPill(model)
  const expectedClassCodes = (() => {
    const keys = Object.keys(model?.expected_classes ?? {})
    return keys.length > 0 ? keys : ['D00', 'D10', 'D20', 'D40']
  })()

  const actionDock = (
    <div className="border-t border-[var(--ps-rule)] bg-[var(--ps-surface)] p-2.5 sm:p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          disabled={busyAction !== null || hasActiveRun}
          onClick={() => fileInputRef.current?.click()}
          className="btn-outline-editorial h-8.5 shrink-0 px-3 font-mono text-[10.5px] tracking-[0.06em] uppercase"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">
            {busyAction === 'upload' ? 'Uploading...' : 'Upload file'}
          </span>
        </button>

        <form onSubmit={handleConnectRtsp} className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Radio className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ps-ink-muted)]" />
            <input
              ref={rtspInputRef}
              type="url"
              value={rtspUrl}
              onChange={(e) => setRtspUrl(e.target.value)}
              disabled={busyAction !== null || hasActiveRun}
              placeholder="rtsp://camera-host:554/stream"
              aria-label="RTSP stream URL"
              className="h-8.5 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] pr-2.5 pl-8 font-mono text-[11.5px] text-[var(--ps-ink)] placeholder-[var(--ps-ink-muted)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={busyAction !== null || hasActiveRun}
            className="btn-outline-editorial h-8.5 shrink-0 px-3 font-mono text-[10.5px] tracking-[0.06em] uppercase"
          >
            {busyAction === 'rtsp' ? 'Linking...' : 'Connect'}
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          {hasActiveRun && (
            <button
              type="button"
              onClick={handleStop}
              disabled={busyAction === 'stop'}
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-[2px] border border-[var(--ps-err)]/45 bg-[var(--ps-err-bg)] px-2.5 font-mono text-[10.5px] font-medium tracking-[0.06em] text-[var(--ps-err)] uppercase transition-colors hover:bg-[var(--ps-err)] hover:text-white disabled:opacity-50"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}

          <div ref={tuningContainerRef} className="relative">
            <button
              type="button"
              onClick={() => setShowTuning((prev) => !prev)}
              aria-expanded={showTuning}
              className={`inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-[2px] border px-2.5 font-mono text-[10.5px] font-medium tracking-[0.06em] uppercase transition-colors ${
                showTuning
                  ? 'border-[var(--ps-cobalt)] bg-[var(--ps-cobalt)] text-white'
                  : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] text-[var(--ps-ink-secondary)] hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Params</span>
              {showTuning ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            <AnimatePresence>
              {showTuning && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={SPRING_PANEL}
                  role="dialog"
                  aria-label="Inference parameters"
                  className="panel-dock absolute right-0 bottom-full z-30 mb-2 w-[min(calc(100vw-3rem),500px)] p-4"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-dotted border-[var(--ps-rule-dot)] pb-2">
                    <span className="font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--ps-ink)] uppercase">
                      // Inference Parameters
                    </span>
                    <span className="ps-kbd">ESC</span>
                  </div>
                  <div className="grid gap-3.5 sm:grid-cols-[1fr_84px_1.7fr]">
                    <div>
                      <div className="flex items-center justify-between font-mono text-[10.5px]">
                        <label htmlFor="ws-conf" className="text-[var(--ps-ink-secondary)]">
                          Conf
                        </label>
                        <span className="font-semibold text-[var(--ps-cobalt-ink)] tabular-nums">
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
                        className="range-cobalt mt-2.5 w-full"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="ws-fps"
                        className="block font-mono text-[10.5px] text-[var(--ps-ink-secondary)]"
                      >
                        Sample FPS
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
                        className="mt-1.5 h-8 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-2 font-mono text-[11.5px] text-[var(--ps-ink)] tabular-nums focus:border-[var(--ps-cobalt)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="ws-tracker"
                        className="block font-mono text-[10.5px] text-[var(--ps-ink-secondary)]"
                      >
                        Tracker
                      </label>
                      <select
                        id="ws-tracker"
                        value={preferredTracker}
                        onChange={(e) => onTrackerChange(e.target.value)}
                        className="mt-1.5 h-8 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] pr-6 pl-2 text-[11.5px] text-[var(--ps-ink)] focus:border-[var(--ps-cobalt)] focus:outline-none"
                      >
                        {TRACKER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <section className="panel-sheet flex flex-col">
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

      {/* Viewport header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ps-rule)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="font-mono text-[10px] font-medium tracking-[0.1em] text-[var(--ps-cobalt-ink)] uppercase">
            // Stage
          </span>
          <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
            Optical Viewport
          </h2>
          {selectedInspection && (
            <>
              <span className="text-[var(--ps-rule-strong)]">/</span>
              <span className="max-w-[180px] truncate font-mono text-[11px] text-[var(--ps-ink-secondary)] sm:max-w-[260px]">
                {selectedInspection.source_name}
              </span>
              <InspectionStatusBadge status={selectedInspection.status} />
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isStandby && (
            <div
              role="group"
              aria-label="Standby plate visual mode"
              className="inline-flex rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setStandbyMode('engraving')}
                className={`rounded-[1px] px-2 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.07em] uppercase transition-colors ${
                  standbyMode === 'engraving'
                    ? 'bg-[var(--ps-cobalt)] text-white'
                    : 'text-[var(--ps-ink-secondary)] hover:text-[var(--ps-ink)]'
                }`}
              >
                Plate
              </button>
              <button
                type="button"
                onClick={() => setStandbyMode('aerial')}
                className={`inline-flex items-center gap-1 rounded-[1px] px-2 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.07em] uppercase transition-colors ${
                  standbyMode === 'aerial'
                    ? 'bg-[var(--ps-cobalt)] text-white'
                    : 'text-[var(--ps-ink-secondary)] hover:text-[var(--ps-ink)]'
                }`}
              >
                <ImageIcon className="h-2.5 w-2.5" />
                Aerial
              </button>
            </div>
          )}

          {selectedInspection ? (
            <div className="flex items-center gap-3 font-mono text-[10.5px] text-[var(--ps-ink-secondary)] tabular-nums">
              {selectedInspection.video_width && selectedInspection.video_height && (
                <span className="hidden sm:inline">
                  {selectedInspection.video_width}×{selectedInspection.video_height}
                </span>
              )}
              <button
                type="button"
                onClick={() => onOpenReport(selectedInspection.id)}
                className="font-mono text-[10.5px] font-medium tracking-[0.06em] text-[var(--ps-cobalt-ink)] uppercase hover:underline hover:underline-offset-4"
              >
                Open report →
              </button>
            </div>
          ) : (
            <span className="hidden font-mono text-[9.5px] tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase sm:inline">
              {hasAnyInspections ? 'Select run below' : 'Awaiting source'}
            </span>
          )}
        </div>
      </div>

      {/* Optical Bay */}
      <div className="relative aspect-video w-full overflow-hidden bg-[var(--ps-art-plate)]">
        {isSelectedActive && selectedInspection ? (
          <div className="relative h-full w-full bg-[#090b1f]">
            <span className="ps-bracket ps-bracket--tl" aria-hidden="true" />
            <span className="ps-bracket ps-bracket--tr" aria-hidden="true" />

            {streamError ? (
              <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center text-[#f2f3f8]">
                <AlertCircle className="h-6 w-6 text-[#f2b44f]" />
                <p className="mt-2.5 font-display text-[20px] uppercase">
                  Waiting for live video frames
                </p>
                <p className="mt-1 max-w-sm text-[12px] text-[#b4badd]">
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

            <div className="pointer-events-none absolute top-3.5 left-5 z-20 inline-flex items-center gap-2 rounded-[2px] border border-white/25 bg-[#090b1f]/80 px-2.5 py-1 font-mono text-[10px] tracking-[0.08em] text-white uppercase">
              <span className="h-1.5 w-1.5 rounded-[1px] bg-[#6b85ff] animate-pulse" />
              <span>{selectedInspection.status === 'queued' ? 'QUEUED' : 'LIVE FEED'}</span>
              <span className="text-white/30">|</span>
              <span className="text-white/75">
                {selectedInspection.source_type === 'rtsp' ? 'RTSP' : 'UPLOAD'}
              </span>
            </div>

            <div className="panel-dock absolute inset-x-2.5 bottom-2.5 z-20 overflow-hidden bg-[#090b1f]/90 text-white">
              {selectedInspection.source_type === 'upload' && clampedProgress !== null && (
                <div className="h-[2px] w-full bg-white/15">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: clampedProgress }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="h-full w-full origin-left bg-[#6b85ff]"
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] tabular-nums">
                  <span className="text-white/75">
                    Frame{' '}
                    <span className="text-white">
                      {formatInteger(selectedInspection.frames_processed)}
                    </span>
                    {selectedInspection.total_frames
                      ? ` / ${formatInteger(selectedInspection.total_frames)}`
                      : ''}
                  </span>
                  {progress !== null && (
                    <span className="text-[#7d96ff]">{formatPercent(progress, 0)}</span>
                  )}
                  <span className="text-white/75">
                    Proc <span className="text-white">{formatFps(selectedInspection.processing_fps)}</span> fps
                  </span>
                  <span className="hidden text-white/75 sm:inline">
                    Infer <span className="text-[#7d96ff]">{formatFps(selectedInspection.inference_fps)}</span> fps
                  </span>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_CRISP}
                  onClick={handleStop}
                  disabled={busyAction === 'stop'}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[2px] border border-[#ff6479]/50 bg-[#ff6479]/15 px-2.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[#ff8e9e] uppercase transition-colors hover:bg-[#ff6479] hover:text-white disabled:opacity-50"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  {busyAction === 'stop' ? 'Stopping...' : 'Stop'}
                </motion.button>
              </div>
            </div>
          </div>
        ) : selectedInspection ? (
          <div className="h-full w-full bg-[#090b1f]">
            <AnnotatedVideoPlayer inspection={selectedInspection} />
          </div>
        ) : (
          /* Standby optical bay: toggles cleanly between custom Cobalt Engraving Plate and Aerial Photo */
          <div className="ps-engraving-frame relative h-full w-full">
            <AnimatePresence mode="wait" initial={false}>
              {standbyMode === 'engraving' ? (
                <motion.img
                  key="plate-engraving"
                  src="/assets/hero-survey-engrave.jpg"
                  alt=""
                  aria-hidden="true"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="ps-engraving-img ps-ken-burns pointer-events-none h-full w-full object-cover"
                />
              ) : (
                <motion.img
                  key="plate-aerial"
                  src="/assets/aerial-highway-standby.jpg"
                  alt=""
                  aria-hidden="true"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.92 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="ps-ken-burns pointer-events-none h-full w-full object-cover contrast-[1.08] saturate-[0.7]"
                />
              )}
            </AnimatePresence>

            {/* Moving cobalt optical scanline */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <div className="ps-scanline absolute inset-0" />
            </div>

            {/* Subtle top/bottom fade scrim to anchor typography legibly */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  standbyMode === 'engraving'
                    ? 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 48%, color-mix(in oklab, var(--ps-surface) 92%, transparent) 100%)'
                    : 'linear-gradient(180deg, rgba(9,11,31,0.5) 0%, rgba(9,11,31,0.12) 40%, rgba(9,11,31,0.88) 100%)',
              }}
            />

            {/* Corner reticles */}
            <span
              className="ps-bracket ps-bracket--tl"
              style={standbyMode === 'aerial' ? { borderColor: '#f4f4f8' } : undefined}
              aria-hidden="true"
            />
            <span
              className="ps-bracket ps-bracket--tr"
              style={standbyMode === 'aerial' ? { borderColor: '#f4f4f8' } : undefined}
              aria-hidden="true"
            />

            {/* Top HUD telemetry rails */}
            <div className="pointer-events-none absolute inset-x-4 top-3.5 z-20 flex flex-wrap items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1 font-mono text-[9.5px] font-medium tracking-[0.08em] uppercase ${
                  standbyMode === 'aerial'
                    ? 'border-white/28 bg-[#090b1f]/80 text-white'
                    : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface)]/92 text-[var(--ps-ink)]'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-[1px] ${standbyModelPill.dot}`} />
                <span>{standbyModelPill.label}</span>
                <span className="opacity-35">|</span>
                <span className={standbyMode === 'aerial' ? 'text-[#7d96ff]' : 'text-[var(--ps-cobalt-ink)]'}>
                  {preferredTracker.replace('.yaml', '')}
                </span>
              </div>

              <div
                className={`hidden items-center gap-2 rounded-[2px] border px-2.5 py-1 font-mono text-[9.5px] tracking-[0.08em] uppercase sm:inline-flex ${
                  standbyMode === 'aerial'
                    ? 'border-white/28 bg-[#090b1f]/80 text-white/85'
                    : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface)]/92 text-[var(--ps-ink-secondary)]'
                }`}
              >
                <span>RDD2022</span>
                <span className="opacity-35">·</span>
                <span>{expectedClassCodes.join(' ')}</span>
              </div>
            </div>

            {/* Bottom call-to-action strip inside standby bay */}
            <div className="absolute inset-x-4 bottom-4 z-20 flex flex-wrap items-end justify-between gap-3 sm:inset-x-5 sm:bottom-5">
              <div className="max-w-md">
                <p
                  className={`font-mono text-[9.5px] font-medium tracking-[0.11em] uppercase ${
                    standbyMode === 'aerial' ? 'text-[#9bb0ff]' : 'text-[var(--ps-cobalt-ink)]'
                  }`}
                >
                  // Ready For Inference
                </p>
                <p
                  className={`mt-1 text-[13.5px] leading-snug font-medium ${
                    standbyMode === 'aerial' ? 'text-white' : 'text-[var(--ps-ink)]'
                  }`}
                >
                  Upload drone footage or connect an RTSP feed to run live crack detection and
                  BoT-SORT tracking.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_CRISP}
                  onClick={() => onOpenModalTab('upload')}
                  className="btn-cobalt h-8.5 px-3.5 font-mono text-[10.5px] tracking-[0.07em] uppercase"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload footage
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_CRISP}
                  onClick={() => onOpenModalTab('rtsp')}
                  className={
                    standbyMode === 'aerial'
                      ? 'inline-flex h-8.5 items-center gap-1.5 rounded-[2px] border border-white/45 bg-[#090b1f]/75 px-3.5 font-mono text-[10.5px] font-medium tracking-[0.07em] text-white uppercase transition-colors hover:bg-white hover:text-[#090b1f]'
                      : 'btn-outline-editorial h-8.5 px-3.5 font-mono text-[10.5px] tracking-[0.07em] uppercase'
                  }
                >
                  <Radio className="h-3.5 w-3.5" />
                  Connect RTSP
                </motion.button>
              </div>
            </div>
          </div>
        )}
      </div>

      {actionDock}

      {/* Inline error / failed banners */}
      {error && (
        <div className="flex flex-wrap items-start justify-between gap-2 border-t border-[var(--ps-err)]/35 bg-[var(--ps-err-bg)] px-4 py-2.5 text-[12px] text-[var(--ps-err)]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error.message}</span>
          </div>
          {isModelError && (
            <button
              type="button"
              onClick={onOpenModelStatus}
              className="shrink-0 font-mono text-[10.5px] font-medium tracking-[0.06em] uppercase underline underline-offset-2"
            >
              Open Model Lab
            </button>
          )}
        </div>
      )}

      {!error && selectedInspection?.status === 'failed' && selectedInspection.error_message && (
        <div className="flex items-start gap-2 border-t border-[var(--ps-err)]/35 bg-[var(--ps-err-bg)] px-4 py-2.5 text-[12px] text-[var(--ps-err)]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Inspection failed: {selectedInspection.error_message}</span>
        </div>
      )}
    </section>
  )
}
