import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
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
import { SPRING_CRISP, SPRING_PANEL } from '../utils/motion'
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

function getStandbyModelPill(model: ModelStatusResponse | null): { label: string; dot: string } {
  if (!model) {
    return { label: 'SYSTEM INIT', dot: 'bg-[#5A6672]' }
  }
  switch (model.status) {
    case 'loaded': {
      const cleanName = model.checkpoint_filename
        ? model.checkpoint_filename.replace(/\.pt$/i, '').toUpperCase()
        : 'MODEL'
      return {
        label: `${cleanName} · ${model.device.toUpperCase()}`,
        dot: 'bg-[#5DD389] shadow-[0_0_6px_rgba(93,211,137,0.6)]',
      }
    }
    case 'not_configured':
      return { label: 'MODEL UNCONFIGURED', dot: 'bg-[#E5B84B]' }
    case 'unsupported_classes':
      return { label: 'CLASS MISMATCH', dot: 'bg-[#E6834D]' }
    case 'error':
      return { label: 'MODEL ERROR', dot: 'bg-[#EB5757]' }
  }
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
  const tuningContainerRef = useRef<HTMLDivElement | null>(null)

  const allowedExtensions = storage?.allowed_extensions ?? ['.mp4', '.mov', '.avi']
  const maxUploadMb = storage?.max_upload_mb ?? 500

  useEffect(() => {
    if (!model) return
    setConfidence(model.confidence_threshold)
    setSampleFps(model.frame_sample_fps)
    setTracker(model.tracker || 'botsort.yaml')
  }, [model?.confidence_threshold, model?.frame_sample_fps, model?.tracker])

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
  const clampedProgress =
    progress !== null ? Math.max(0, Math.min(100, progress)) / 100 : null

  const standbyModelPill = getStandbyModelPill(model)
  const expectedClassCodes = (() => {
    const keys = Object.keys(model?.expected_classes ?? {})
    return keys.length > 0 ? keys : ['D00', 'D10', 'D20', 'D40']
  })()

  const actionDock = (
    <div
      className={
        isStandby
          ? 'rounded-b-[6px] border-t border-white/[0.07] bg-[#0B0E12]/90 p-3 sm:absolute sm:inset-x-3 sm:bottom-3 sm:z-20 sm:rounded-[6px] sm:border sm:border-white/[0.11] sm:bg-[#0A0D11]/78 sm:p-2 sm:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_44px_-18px_rgba(0,0,0,0.9),0_2px_8px_rgba(0,0,0,0.55)] sm:backdrop-blur-xl sm:saturate-[160%]'
          : 'rounded-b-[6px] border-t border-white/[0.07] bg-[#0B0E12]/90 p-3'
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          disabled={busyAction !== null || hasActiveRun}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[4px] border border-white/[0.12] bg-[#13181E]/90 px-3 text-[12px] font-medium text-[#EEF2F6] transition-colors hover:border-[#C6F135]/70 hover:text-[#C6F135] disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">
            {busyAction === 'upload' ? 'Uploading...' : 'Upload footage'}
          </span>
        </button>

        <form onSubmit={handleConnectRtsp} className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Radio className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5A6672]" />
            <input
              ref={rtspInputRef}
              type="url"
              value={rtspUrl}
              onChange={(e) => setRtspUrl(e.target.value)}
              disabled={busyAction !== null || hasActiveRun}
              placeholder="rtsp://camera-host:554/stream"
              aria-label="RTSP stream URL"
              className="h-8 w-full rounded-[4px] border border-white/[0.08] bg-[#07090B]/85 pr-2.5 pl-8 font-mono text-[11.5px] text-[#EEF2F6] placeholder-[#5A6672] transition-colors focus:border-[#C6F135]/75 focus:outline-none disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={busyAction !== null || hasActiveRun}
            className="inline-flex h-8 shrink-0 items-center justify-center rounded-[4px] border border-white/[0.12] bg-[#13181E]/90 px-3 text-[12px] font-medium text-[#EEF2F6] transition-colors hover:border-[#5EC8D8]/70 hover:text-[#5EC8D8] disabled:opacity-50"
          >
            {busyAction === 'rtsp' ? 'Connecting...' : 'Connect'}
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          {hasActiveRun && (
            <button
              type="button"
              onClick={handleStop}
              disabled={busyAction === 'stop'}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[4px] border border-[#EB5757]/40 bg-[#EB5757]/15 px-2.5 text-[12px] font-medium text-[#EB5757] transition-colors hover:bg-[#EB5757]/25 disabled:opacity-50"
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
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[4px] border px-2.5 text-[12px] transition-colors ${
                showTuning
                  ? 'border-[#C6F135]/45 bg-[#C6F135]/10 text-[#C6F135]'
                  : 'border-white/[0.08] bg-[#07090B]/65 text-[#8E9AA6] hover:border-white/[0.16] hover:text-[#EEF2F6]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Parameters</span>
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
                  className="glass-dock absolute right-0 bottom-full z-30 mb-2 w-[min(calc(100vw-3rem),440px)] rounded-[6px] p-3.5"
                >
                  <div className="mb-2.5 flex items-center justify-between border-b border-white/[0.07] pb-2">
                    <span className="font-mono text-[10px] font-medium tracking-[0.09em] text-[#8E9AA6] uppercase">
                      Inference parameters
                    </span>
                    <span className="font-mono text-[10px] text-[#5A6672]">
                      ESC to close
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <label htmlFor="ws-conf" className="text-[#8E9AA6]">
                          Confidence
                        </label>
                        <span className="font-mono text-[#EEF2F6] tabular-nums">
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
                      <label htmlFor="ws-fps" className="block text-[11px] text-[#8E9AA6]">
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
                        className="mt-1 h-8 w-full rounded-[4px] border border-white/[0.12] bg-[#07090B]/90 px-2 font-mono text-[11.5px] text-[#EEF2F6] tabular-nums focus:border-[#C6F135] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="ws-tracker" className="block text-[11px] text-[#8E9AA6]">
                        Tracker
                      </label>
                      <select
                        id="ws-tracker"
                        value={tracker}
                        onChange={(e) => setTracker(e.target.value)}
                        className="mt-1 h-8 w-full rounded-[4px] border border-white/[0.12] bg-[#07090B]/90 px-2 text-[11.5px] text-[#EEF2F6] focus:border-[#C6F135] focus:outline-none"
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
    <section className="panel-frame flex flex-col">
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[6px] border-b border-white/[0.07] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
            Monitoring viewport
          </h2>
          {selectedInspection && (
            <>
              <span className="text-white/[0.18]">/</span>
              <span className="max-w-[180px] truncate font-mono text-[11.5px] text-[#8E9AA6] sm:max-w-[280px]">
                {selectedInspection.source_name}
              </span>
              <InspectionStatusBadge status={selectedInspection.status} />
            </>
          )}
        </div>

        {selectedInspection ? (
          <div className="flex items-center gap-3 font-mono text-[11px] text-[#8E9AA6] tabular-nums">
            {selectedInspection.video_width && selectedInspection.video_height && (
              <span className="hidden sm:inline">
                {selectedInspection.video_width}×{selectedInspection.video_height}
              </span>
            )}
            <button
              type="button"
              onClick={() => onOpenReport(selectedInspection.id)}
              className="font-sans text-[12px] font-medium text-[#5EC8D8] transition-colors hover:text-[#EEF2F6]"
            >
              Open report
            </button>
          </div>
        ) : (
          <span className="hidden font-mono text-[10px] tracking-[0.09em] text-[#5A6672] uppercase sm:inline">
            {hasAnyInspections ? 'Select run below or start capture' : 'Awaiting video source'}
          </span>
        )}
      </div>

      {/* Optical bay + unified action dock (single DOM instance, zero duplicate IDs/refs) */}
      <div className="relative">
      <div
        className={`viewport-brackets relative w-full bg-[#07090B] ${
          isStandby ? 'min-h-[300px] sm:min-h-0 sm:aspect-video sm:rounded-b-[6px]' : 'aspect-video'
        }`}
      >
        {isSelectedActive && selectedInspection ? (
          <div className="relative h-full w-full overflow-hidden">
            <span className="viewport-bracket viewport-bracket--tl" aria-hidden="true" />
            <span className="viewport-bracket viewport-bracket--tr" aria-hidden="true" />

            {streamError ? (
              <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                <AlertCircle className="h-6 w-6 text-[#E5B84B]" />
                <p className="mt-2.5 text-[13px] font-medium text-[#EEF2F6]">
                  Waiting for live video frames
                </p>
                <p className="mt-1 max-w-sm text-[12px] text-[#8E9AA6]">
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

            {/* Top-left live optical tag */}
            <div className="pointer-events-none absolute top-3.5 left-5 z-20 inline-flex items-center gap-2 rounded-[4px] border border-white/[0.12] bg-[#07090B]/70 px-2.5 py-1 font-mono text-[10px] tracking-[0.08em] text-[#EEF2F6] uppercase backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C6F135] shadow-[0_0_8px_rgba(198,241,53,0.85)] animate-pulse" />
              <span>{selectedInspection.status === 'queued' ? 'QUEUED' : 'LIVE FEED'}</span>
              <span className="text-white/[0.2]">·</span>
              <span className="text-[#8E9AA6]">
                {selectedInspection.source_type === 'rtsp' ? 'RTSP' : 'UPLOAD'}
              </span>
            </div>

            {/* Floating glass telemetry bar */}
            <div className="glass-dock absolute inset-x-2.5 bottom-2.5 z-20 overflow-hidden rounded-[5px]">
              {selectedInspection.source_type === 'upload' && clampedProgress !== null && (
                <div className="h-[2px] w-full bg-white/[0.08]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: clampedProgress }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="h-full w-full origin-left bg-[#C6F135] shadow-[0_0_8px_rgba(198,241,53,0.65)]"
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[11px] tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[#C6F135]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#C6F135] animate-pulse" />
                    {selectedInspection.status === 'queued' ? 'QUEUED' : 'LIVE'}
                  </span>
                  <span className="text-[#8E9AA6]">
                    Frame{' '}
                    <span className="text-[#EEF2F6]">
                      {formatInteger(selectedInspection.frames_processed)}
                    </span>
                    {selectedInspection.total_frames
                      ? ` / ${formatInteger(selectedInspection.total_frames)}`
                      : ''}
                  </span>
                  {progress !== null && (
                    <span className="text-[#C6F135]">{formatPercent(progress, 0)}</span>
                  )}
                  <span className="text-[#8E9AA6]">
                    Proc{' '}
                    <span className="text-[#EEF2F6]">
                      {formatFps(selectedInspection.processing_fps)}
                    </span>{' '}
                    fps
                  </span>
                  <span className="hidden text-[#8E9AA6] sm:inline">
                    Infer{' '}
                    <span className="text-[#5EC8D8]">
                      {formatFps(selectedInspection.inference_fps)}
                    </span>{' '}
                    fps
                  </span>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_CRISP}
                  onClick={handleStop}
                  disabled={busyAction === 'stop'}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[4px] border border-[#EB5757]/40 bg-[#EB5757]/15 px-2.5 text-[11.5px] font-medium text-[#EB5757] transition-colors hover:bg-[#EB5757]/25 disabled:opacity-50"
                >
                  <Square className="h-3 w-3 fill-current" />
                  {busyAction === 'stop' ? 'Stopping...' : 'Stop'}
                </motion.button>
              </div>
            </div>
          </div>
        ) : selectedInspection ? (
          <div className="h-full w-full overflow-hidden">
            <AnnotatedVideoPlayer inspection={selectedInspection} />
          </div>
        ) : (
          /* Standby optical bay with aerial highway feed */
          <div className="relative h-full w-full">
            {/* Clipped imagery & atmospheric layers */}
            <div className="absolute inset-0 overflow-hidden sm:rounded-b-[6px]">
              <img
                src="/assets/aerial-highway-standby.jpg"
                alt=""
                aria-hidden="true"
                className="standby-ken-burns pointer-events-none h-full w-full object-cover opacity-55 contrast-[1.08] saturate-[0.72]"
              />

              {/* Radial & edge vignette melting smoothly into obsidian canvas */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 85% 75% at 50% 42%, rgba(7,9,11,0.12) 0%, rgba(7,9,11,0.58) 70%, rgba(7,9,11,0.92) 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(7,9,11,0.72) 0%, transparent 24%, transparent 50%, rgba(7,9,11,0.74) 80%, rgba(7,9,11,0.94) 100%)',
                }}
              />

              {/* Moving cyan optical scanline */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                <div className="optical-scanline absolute inset-0" />
              </div>

              {/* Corner reticle brackets */}
              <span className="viewport-bracket viewport-bracket--tl" aria-hidden="true" />
              <span className="viewport-bracket viewport-bracket--tr" aria-hidden="true" />
              <span className="viewport-bracket viewport-bracket--bl" aria-hidden="true" />
              <span className="viewport-bracket viewport-bracket--br" aria-hidden="true" />

              {/* Subtle mid-edge calibration ticks (keeping highway road completely clear) */}
              <div aria-hidden="true" className="pointer-events-none absolute top-2.5 left-1/2 h-2 w-px -translate-x-1/2 bg-white/[0.26]" />
              <div aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-1/2 h-2 w-px -translate-x-1/2 bg-white/[0.26]" />
              <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 h-px w-2 -translate-y-1/2 bg-white/[0.26]" />
              <div aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 h-px w-2 -translate-y-1/2 bg-white/[0.26]" />
            </div>

            {/* Top HUD telemetry rails */}
            <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2 sm:inset-x-5 sm:top-4">
              <div className="inline-flex items-center gap-2 rounded-[4px] border border-white/[0.11] bg-[#07090B]/65 px-2.5 py-1 font-mono text-[10px] tracking-[0.08em] uppercase backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-[#5EC8D8] shadow-[0_0_6px_rgba(94,200,216,0.75)]" />
                <span className="text-[#EEF2F6]">OPTICAL BAY // STANDBY</span>
                <span className="hidden text-white/[0.18] sm:inline">|</span>
                <span className="hidden items-center gap-1.5 text-[#8E9AA6] sm:inline-flex">
                  <span className={`h-1.5 w-1.5 rounded-full ${standbyModelPill.dot}`} />
                  {standbyModelPill.label}
                </span>
              </div>

              <div className="hidden items-center gap-2 rounded-[4px] border border-white/[0.11] bg-[#07090B]/65 px-2.5 py-1 font-mono text-[10px] tracking-[0.08em] text-[#8E9AA6] uppercase backdrop-blur-md sm:inline-flex">
                <span className="text-[#EEF2F6]">16:9 · READY</span>
                <span className="text-white/[0.18]">|</span>
                <span className="flex items-center gap-1.5">
                  {expectedClassCodes.map((code) => (
                    <span key={code} className="text-[#8E9AA6]">
                      {code}
                    </span>
                  ))}
                </span>
              </div>
            </div>

            {/* Center-lower translucent prompt hovering gracefully over the highway */}
            <div className="relative z-10 flex h-full min-h-[300px] flex-col items-center justify-end px-5 pb-7 text-center sm:min-h-0 sm:pb-[76px] lg:pb-[84px]">
              <div className="max-w-lg">
                <p className="font-mono text-[10px] tracking-[0.11em] text-[#5EC8D8] uppercase sm:hidden">
                  {standbyModelPill.label}
                </p>
                <p className="mt-1 text-[14px] leading-snug font-medium tracking-[-0.01em] text-[#EEF2F6] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] sm:mt-0 sm:text-[15px]">
                  Start your first road inspection by uploading drone footage or connecting a camera.
                </p>
                <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={SPRING_CRISP}
                    onClick={() => onOpenModalTab('upload')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3.5 text-[12.5px] font-semibold text-[#07090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_20px_-8px_rgba(198,241,53,0.45)] transition-colors hover:bg-[#D2F554]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload footage
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={SPRING_CRISP}
                    onClick={() => onOpenModalTab('rtsp')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-white/[0.16] bg-[#07090B]/60 px-3.5 text-[12.5px] font-medium text-[#EEF2F6] backdrop-blur-md transition-colors hover:border-[#5EC8D8]/70 hover:text-[#5EC8D8]"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Connect RTSP stream
                  </motion.button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Unified action dock: floats at bottom of standby bay on sm+, sits cleanly below otherwise */}
      {actionDock}
      </div>

      {/* Inline error / failed inspection banners */}
      {error && (
        <div
          className={`mx-3 mb-3 flex flex-wrap items-start justify-between gap-2 rounded-[4px] border border-[#EB5757]/35 bg-[#EB5757]/10 px-3 py-2 text-[12px] text-[#EB5757] ${
            isStandby ? 'sm:mt-3' : ''
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error.message}</span>
          </div>
          {isModelError && (
            <button
              type="button"
              onClick={onOpenModelStatus}
              className="shrink-0 font-medium text-[#EEF2F6] underline underline-offset-2 hover:text-[#C6F135]"
            >
              Open Model Status
            </button>
          )}
        </div>
      )}

      {!error && selectedInspection?.status === 'failed' && selectedInspection.error_message && (
        <div className="mx-3 mb-3 flex items-start gap-2 rounded-[4px] border border-[#EB5757]/30 bg-[#EB5757]/8 px-3 py-2 text-[12px] text-[#EB5757]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Inspection failed: {selectedInspection.error_message}</span>
        </div>
      )}
    </section>
  )
}
