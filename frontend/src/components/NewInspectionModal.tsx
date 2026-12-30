import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  FileVideo,
  Lock,
  Radio,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react'
import { ApiError } from '../api/client'
import {
  TRACKER_OPTIONS,
  type InspectionTuningOptions,
  type ModelStatusResponse,
  type StorageInfoResponse,
} from '../types'
import { formatFileSize, getFileExtension, isModelErrorCode } from '../utils/format'
import { EASE_OUT_EXPO, SPRING_CRISP, SPRING_PANEL } from '../utils/motion'

interface NewInspectionModalProps {
  open: boolean
  initialTab?: 'upload' | 'rtsp'
  model: ModelStatusResponse | null
  storage: StorageInfoResponse | null
  hasActiveInspection: boolean
  preferredTracker: string
  onTrackerChange: (tracker: string) => void
  onClose: () => void
  onUpload: (file: File, options: InspectionTuningOptions) => Promise<void>
  onStartRtsp: (streamUrl: string, options: InspectionTuningOptions) => Promise<void>
  onOpenModelStatus: () => void
}

export function NewInspectionModal({
  open,
  initialTab = 'upload',
  model,
  storage,
  hasActiveInspection,
  preferredTracker,
  onTrackerChange,
  onClose,
  onUpload,
  onStartRtsp,
  onOpenModelStatus,
}: NewInspectionModalProps) {
  const [tab, setTab] = useState<'upload' | 'rtsp'>(initialTab)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [rtspUrl, setRtspUrl] = useState('')
  const [confidence, setConfidence] = useState<number>(model?.confidence_threshold ?? 0.35)
  const [sampleFps, setSampleFps] = useState<number>(model?.frame_sample_fps ?? 5)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ message: string; code: string | null } | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const wasOpenRef = useRef(false)
  const allowedExtensions = storage?.allowed_extensions ?? ['.mp4', '.mov', '.avi']
  const maxUploadMb = storage?.max_upload_mb ?? 500

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current
    wasOpenRef.current = open
    if (!justOpened) return
    setTab(initialTab)
    setSelectedFile(null)
    setDragActive(false)
    setRtspUrl('')
    setError(null)
    if (model) {
      setConfidence(model.confidence_threshold)
      setSampleFps(model.frame_sample_fps)
    }
  }, [open, initialTab, model])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, submitting, onClose])

  const validateFile = (file: File): string | null => {
    const ext = getFileExtension(file.name)
    if (!allowedExtensions.includes(ext)) {
      return `Unsupported format "${ext || 'unknown'}". Allowed formats: ${allowedExtensions.join(', ')}.`
    }
    if (file.size === 0) {
      return 'Selected video file is empty.'
    }
    const maxBytes = maxUploadMb * 1024 * 1024
    if (file.size > maxBytes) {
      return `File size (${formatFileSize(file.size)}) exceeds the ${maxUploadMb} MB limit.`
    }
    return null
  }

  const handleFilePick = (file: File | null) => {
    if (!file) return
    const validationErr = validateFile(file)
    if (validationErr) {
      setSelectedFile(null)
      setError({ message: validationErr, code: 'VALIDATION' })
      return
    }
    setError(null)
    setSelectedFile(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const tuning: InspectionTuningOptions = {
      confidence_threshold: confidence,
      frame_sample_fps: sampleFps,
      tracker: preferredTracker,
    }

    if (tab === 'upload') {
      if (!selectedFile) {
        setError({ message: 'Select a drone video file to upload.', code: 'VALIDATION' })
        return
      }
      const validationErr = validateFile(selectedFile)
      if (validationErr) {
        setError({ message: validationErr, code: 'VALIDATION' })
        return
      }
      setSubmitting(true)
      try {
        await onUpload(selectedFile, tuning)
        setSelectedFile(null)
        onClose()
      } catch (err) {
        if (err instanceof ApiError) {
          setError({ message: err.message, code: err.errorCode })
        } else {
          setError({
            message: err instanceof Error ? err.message : 'Failed to start upload inspection.',
            code: null,
          })
        }
      } finally {
        setSubmitting(false)
      }
    } else {
      const trimmed = rtspUrl.trim()
      if (!trimmed) {
        setError({ message: 'Enter an RTSP stream URL.', code: 'VALIDATION' })
        return
      }
      if (!/^rtsps?:\/\//i.test(trimmed)) {
        setError({
          message: 'Stream URL must start with rtsp:// or rtsps://.',
          code: 'VALIDATION',
        })
        return
      }
      setSubmitting(true)
      try {
        await onStartRtsp(trimmed, tuning)
        setRtspUrl('')
        onClose()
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
        setSubmitting(false)
      }
    }
  }

  const isModelError = isModelErrorCode(error?.code)
  const modelNotReady = model !== null && model.status !== 'loaded'

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="new-inspection-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#06071a]/60 p-4 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-inspection-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              onClose()
            }
          }}
        >
          <motion.div
            key="new-inspection-sheet"
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 6 }}
            transition={SPRING_PANEL}
            className="panel-dock w-full max-w-lg overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-5 py-3.5">
              <div>
                <p className="font-mono text-[9.5px] font-medium tracking-[0.11em] text-[var(--ps-cobalt-ink)] uppercase">
                  // Capture Setup
                </p>
                <h2
                  id="new-inspection-title"
                  className="font-display text-[24px] leading-tight font-normal tracking-[-0.015em] text-[var(--ps-ink)] uppercase"
                >
                  New Road Inspection
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                aria-label="Close modal"
                className="btn-outline-editorial h-8 w-8 p-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Source segmented tabs */}
            <div className="border-b border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-5 py-2.5">
              <div className="grid grid-cols-2 gap-1 rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setTab('upload')
                    setError(null)
                  }}
                  className={`relative flex h-8 items-center justify-center gap-2 rounded-[2px] font-mono text-[10.5px] font-medium tracking-[0.06em] uppercase transition-colors ${
                    tab === 'upload'
                      ? 'text-white'
                      : 'text-[var(--ps-ink-secondary)] hover:text-[var(--ps-ink)]'
                  }`}
                >
                  {tab === 'upload' && (
                    <motion.span
                      layoutId="modal-source-pill"
                      transition={SPRING_CRISP}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[1px] bg-[var(--ps-cobalt)]"
                    />
                  )}
                  <Upload className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">Upload video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('rtsp')
                    setError(null)
                  }}
                  className={`relative flex h-8 items-center justify-center gap-2 rounded-[2px] font-mono text-[10.5px] font-medium tracking-[0.06em] uppercase transition-colors ${
                    tab === 'rtsp'
                      ? 'text-white'
                      : 'text-[var(--ps-ink-secondary)] hover:text-[var(--ps-ink)]'
                  }`}
                >
                  {tab === 'rtsp' && (
                    <motion.span
                      layoutId="modal-source-pill"
                      transition={SPRING_CRISP}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[1px] bg-[var(--ps-cobalt)]"
                    />
                  )}
                  <Radio className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">Live RTSP</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 bg-[var(--ps-surface)] p-5">
              {modelNotReady && (
                <div className="flex items-start justify-between gap-3 rounded-[2px] border border-[var(--ps-rule)] border-l-[3px] border-l-[var(--ps-warn)] bg-[var(--ps-warn-bg)] px-3 py-2 text-[11.5px] text-[var(--ps-ink)]">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ps-warn)]" />
                    <span>
                      The detection engine is currently unavailable. Please check engine status
                      before starting a new inspection.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenModelStatus()
                    }}
                    className="shrink-0 font-mono text-[10px] font-semibold tracking-[0.07em] text-[var(--ps-cobalt-ink)] uppercase hover:underline"
                  >
                    Status
                  </button>
                </div>
              )}

              {hasActiveInspection && (
                <div className="flex items-start gap-2 rounded-[2px] border border-[var(--ps-rule-cobalt)] bg-[var(--ps-info-bg)] px-3 py-2 text-[11.5px] text-[var(--ps-cobalt-ink)]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>An inspection is currently active. Stop it before starting a new run.</span>
                </div>
              )}

              {tab === 'upload' ? (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={allowedExtensions.join(',')}
                    className="hidden"
                    onChange={(e) => {
                      handleFilePick(e.target.files?.[0] ?? null)
                      e.target.value = ''
                    }}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragActive(true)
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragActive(false)
                      handleFilePick(e.dataTransfer.files?.[0] ?? null)
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        fileInputRef.current?.click()
                      }
                    }}
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-[2px] border border-dashed px-4 py-8 text-center transition-colors ${
                      dragActive
                        ? 'border-[var(--ps-cobalt)] bg-[var(--ps-cobalt-wash-strong)]'
                        : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] hover:border-[var(--ps-cobalt)]'
                    }`}
                  >
                    {selectedFile ? (
                      <>
                        <FileVideo className="h-6 w-6 text-[var(--ps-cobalt-ink)]" />
                        <p className="mt-2 max-w-full truncate font-mono text-[12px] font-medium text-[var(--ps-ink)]">
                          {selectedFile.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-[var(--ps-ink-muted)] tabular-nums">
                          {formatFileSize(selectedFile.size)} · Click to replace
                        </p>
                      </>
                    ) : (
                      <>
                        <Upload className="h-5 w-5 text-[var(--ps-cobalt-ink)]" />
                        <p className="mt-2 text-[12.5px] font-medium text-[var(--ps-ink)]">
                          Drop drone video here or browse files
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-[var(--ps-ink-muted)] uppercase">
                          {allowedExtensions.join(', ')} · max {maxUploadMb} MB
                        </p>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label
                    htmlFor="modal-rtsp-url"
                    className="block font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--ps-ink-secondary)] uppercase"
                  >
                    RTSP stream URL
                  </label>
                  <input
                    id="modal-rtsp-url"
                    type="url"
                    value={rtspUrl}
                    onChange={(e) => setRtspUrl(e.target.value)}
                    placeholder="rtsp://camera-host:554/stream"
                    className="h-9 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-3 font-mono text-[12px] text-[var(--ps-ink)] placeholder-[var(--ps-ink-muted)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
                  />
                  <p className="flex items-start gap-1.5 text-[11px] text-[var(--ps-ink-secondary)]">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0 text-[var(--ps-cobalt-ink)]" />
                    <span>
                      Embedded stream credentials are masked before saving to inspection history or
                      reports.
                    </span>
                  </p>
                </div>
              )}

              {/* Inference parameters */}
              <div className="panel-sheet-sunk p-3.5">
                <div className="mb-3 flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--ps-ink-secondary)] uppercase">
                  <SlidersHorizontal className="h-3 w-3 text-[var(--ps-cobalt-ink)]" />
                  <span>Inference parameters</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_88px_1.45fr] sm:items-end">
                  <div>
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <label htmlFor="modal-conf" className="text-[var(--ps-ink-secondary)]">
                        Confidence
                      </label>
                      <span className="font-semibold text-[var(--ps-cobalt-ink)] tabular-nums">
                        {confidence.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="modal-conf"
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
                      htmlFor="modal-sample-fps"
                      className="block font-mono text-[10.5px] text-[var(--ps-ink-secondary)]"
                    >
                      Sample FPS
                    </label>
                    <input
                      id="modal-sample-fps"
                      type="number"
                      min={0.5}
                      max={30}
                      step={0.5}
                      value={sampleFps}
                      onChange={(e) => {
                        const raw = e.target.value
                        if (!raw) return
                        const next = Number(raw)
                        if (!Number.isNaN(next)) setSampleFps(Math.max(0.5, Math.min(30, next)))
                      }}
                      className="mt-1 h-8 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] px-2 font-mono text-[12px] text-[var(--ps-ink)] tabular-nums transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="modal-tracker"
                      className="block font-mono text-[10.5px] text-[var(--ps-ink-secondary)]"
                    >
                      Tracker
                    </label>
                    <select
                      id="modal-tracker"
                      value={preferredTracker}
                      onChange={(e) => onTrackerChange(e.target.value)}
                      className="mt-1 h-8 w-full truncate rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] px-2 text-[11.5px] whitespace-nowrap text-[var(--ps-ink)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
                    >
                      {TRACKER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {error && (
                <div className="flex items-start justify-between gap-3 rounded-[2px] border border-[var(--ps-err)]/35 bg-[var(--ps-err-bg)] px-3 py-2 text-[11.5px] text-[var(--ps-err)]">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{error.message}</span>
                  </div>
                  {isModelError && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        onOpenModelStatus()
                      }}
                      className="shrink-0 font-mono text-[10px] font-semibold uppercase underline underline-offset-2"
                    >
                      Engine Status
                    </button>
                  )}
                </div>
              )}

              {/* Footer actions */}
              <div className="flex items-center justify-end gap-2 border-t border-[var(--ps-rule)] pt-3.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="btn-outline-editorial h-8.5 px-3.5 font-mono text-[10.5px] tracking-[0.06em] uppercase"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={submitting || hasActiveInspection}
                  className="btn-cobalt h-8.5 px-4 font-mono text-[10.5px] tracking-[0.07em] uppercase"
                >
                  {submitting
                    ? tab === 'upload'
                      ? 'Uploading...'
                      : 'Connecting...'
                    : tab === 'upload'
                      ? 'Start inspection'
                      : 'Connect stream'}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
