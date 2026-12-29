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
  onClose,
  onUpload,
  onStartRtsp,
  onOpenModelStatus,
}: NewInspectionModalProps) {
  const [tab, setTab] = useState<'upload' | 'rtsp'>(initialTab)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [rtspUrl, setRtspUrl] = useState('')
  const [confidence, setConfidence] = useState<number>(model?.confidence_threshold ?? 0.25)
  const [sampleFps, setSampleFps] = useState<number>(model?.frame_sample_fps ?? 5)
  const [tracker, setTracker] = useState<string>(model?.tracker ?? 'botsort.yaml')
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
    setError(null)
    if (model) {
      setConfidence(model.confidence_threshold)
      setSampleFps(model.frame_sample_fps)
      setTracker(model.tracker || 'botsort.yaml')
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
      tracker,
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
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
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={SPRING_PANEL}
            className="glass-dock panel-frame w-full max-w-lg overflow-hidden border border-white/[0.14] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <div>
                <h2
                  id="new-inspection-title"
                  className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#EEF2F6]"
                >
                  New road inspection
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#8E9AA6]">
                  Upload recorded drone footage or connect a live RTSP stream.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                aria-label="Close modal"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/[0.07] bg-[#13181E] text-[#8E9AA6] transition-colors hover:border-white/[0.14] hover:text-[#EEF2F6] disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Source segmented tabs */}
            <div className="border-b border-white/[0.07] px-5 py-2.5">
              <div className="grid grid-cols-2 gap-1 rounded-[5px] border border-white/[0.07] bg-[#07090B]/80 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('upload')
                    setError(null)
                  }}
                  className={`relative flex h-8 items-center justify-center gap-2 rounded-[4px] text-[12px] font-medium transition-colors ${
                    tab === 'upload' ? 'text-[#EEF2F6]' : 'text-[#8E9AA6] hover:text-[#EEF2F6]'
                  }`}
                >
                  {tab === 'upload' && (
                    <motion.span
                      layoutId="modal-source-pill"
                      transition={SPRING_CRISP}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[4px] border border-white/[0.14] bg-[#192028]"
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
                  className={`relative flex h-8 items-center justify-center gap-2 rounded-[4px] text-[12px] font-medium transition-colors ${
                    tab === 'rtsp' ? 'text-[#EEF2F6]' : 'text-[#8E9AA6] hover:text-[#EEF2F6]'
                  }`}
                >
                  {tab === 'rtsp' && (
                    <motion.span
                      layoutId="modal-source-pill"
                      transition={SPRING_CRISP}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[4px] border border-white/[0.14] bg-[#192028]"
                    />
                  )}
                  <Radio className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">Live RTSP stream</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              {modelNotReady && (
                <div className="flex items-start justify-between gap-3 rounded-[4px] border border-white/[0.07] border-l-2 border-l-[#E5B84B] bg-[#07090B]/70 px-3 py-2 text-[11.5px] text-[#8E9AA6]">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E5B84B]" />
                    <span>
                      Trained model weights are not loaded. Inference requires a valid RDD2022 road
                      damage checkpoint.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenModelStatus()
                    }}
                    className="shrink-0 font-medium text-[#E5B84B] transition-colors hover:text-[#EEF2F6]"
                  >
                    Setup
                  </button>
                </div>
              )}

              {hasActiveInspection && (
                <div className="flex items-start gap-2 rounded-[4px] border border-white/[0.07] border-l-2 border-l-[#5EC8D8] bg-[#07090B]/70 px-3 py-2 text-[11.5px] text-[#5EC8D8]">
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
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-[5px] border border-dashed px-4 py-8 text-center transition-colors ${
                      dragActive
                        ? 'border-[#C6F135] bg-[#C6F135]/[0.05]'
                        : 'border-white/[0.14] bg-[#07090B]/60 hover:border-[#5EC8D8]/70'
                    }`}
                  >
                    {selectedFile ? (
                      <>
                        <FileVideo className="h-6 w-6 text-[#C6F135]" />
                        <p className="mt-2 max-w-full truncate font-mono text-[12px] font-medium text-[#EEF2F6]">
                          {selectedFile.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-[#8E9AA6] tabular-nums">
                          {formatFileSize(selectedFile.size)} · Click to replace
                        </p>
                      </>
                    ) : (
                      <>
                        <Upload className="h-5 w-5 text-[#8E9AA6]" />
                        <p className="mt-2 text-[12.5px] font-medium text-[#EEF2F6]">
                          Drop drone video here or browse files
                        </p>
                        <p className="mt-1 font-mono text-[10.5px] text-[#5A6672]">
                          {allowedExtensions.join(', ').toUpperCase()} · max {maxUploadMb} MB
                        </p>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label
                    htmlFor="modal-rtsp-url"
                    className="block font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#8E9AA6]"
                  >
                    RTSP stream URL
                  </label>
                  <input
                    id="modal-rtsp-url"
                    type="url"
                    value={rtspUrl}
                    onChange={(e) => setRtspUrl(e.target.value)}
                    placeholder="rtsp://camera-host:554/stream"
                    className="h-9 w-full rounded-[4px] border border-white/[0.14] bg-[#07090B] px-3 font-mono text-[12px] text-[#EEF2F6] placeholder-[#5A6672] transition-colors focus:border-[#C6F135]/80 focus:outline-none"
                  />
                  <p className="flex items-start gap-1.5 text-[11px] text-[#8E9AA6]">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0 text-[#5EC8D8]" />
                    <span>
                      Embedded stream credentials are masked before saving to inspection history or
                      reports.
                    </span>
                  </p>
                </div>
              )}

              {/* Inference parameters */}
              <div className="rounded-[5px] border border-white/[0.07] bg-[#13181E]/65 p-3.5">
                <div className="mb-3 flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#8E9AA6]">
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>Inference parameters</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_88px_1.45fr] sm:items-end">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="modal-conf" className="text-[#8E9AA6]">
                        Confidence
                      </label>
                      <span className="font-mono text-[#EEF2F6] tabular-nums">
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
                      className="range-lime mt-2 w-full"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="modal-sample-fps"
                      className="block text-[11px] text-[#8E9AA6]"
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
                        const next = Number(e.target.value)
                        if (!Number.isNaN(next)) setSampleFps(next)
                      }}
                      className="mt-1 h-8 w-full rounded-[4px] border border-white/[0.14] bg-[#07090B] px-2 font-mono text-[12px] text-[#EEF2F6] tabular-nums transition-colors focus:border-[#C6F135]/80 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="modal-tracker"
                      className="block text-[11px] text-[#8E9AA6]"
                    >
                      Tracker
                    </label>
                    <select
                      id="modal-tracker"
                      value={tracker}
                      onChange={(e) => setTracker(e.target.value)}
                      className="mt-1 h-8 w-full truncate rounded-[4px] border border-white/[0.14] bg-[#07090B] px-2 text-[12px] whitespace-nowrap text-[#EEF2F6] transition-colors focus:border-[#C6F135]/80 focus:outline-none"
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
                <div className="flex items-start justify-between gap-3 rounded-[4px] border border-white/[0.07] border-l-2 border-l-[#EB5757] bg-[#07090B]/70 px-3 py-2 text-[11.5px] text-[#EB5757]">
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
                      className="shrink-0 font-medium underline underline-offset-2 transition-colors hover:text-[#EEF2F6]"
                    >
                      Model Status
                    </button>
                  )}
                </div>
              )}

              {/* Footer actions */}
              <div className="flex items-center justify-end gap-2 border-t border-white/[0.07] pt-3.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="h-8 rounded-[4px] border border-white/[0.14] bg-[#13181E] px-3 text-[12px] font-medium text-[#EEF2F6] transition-colors hover:bg-[#192028] disabled:opacity-50"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={submitting || hasActiveInspection}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-4 text-[12px] font-semibold text-[#07090B] transition-colors hover:bg-[#9DC124] disabled:opacity-50"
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
