import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  Radio,
  Square,
  Upload,
} from 'lucide-react'
import {
  ApiError,
  getAnnotatedVideoUrl,
  getCsvReportUrl,
  getInspectionDetections,
  getJsonReportUrl,
  getStreamUrl,
} from '../api/client'
import { AnnotatedVideoPlayer } from '../components/AnnotatedVideoPlayer'
import { DamageBreakdownChart } from '../components/DamageBreakdownChart'
import { InspectionStatusBadge } from '../components/StatusBadge'
import type { DetectionRecord, InspectionDetail } from '../types'
import {
  formatBbox,
  formatConfidence,
  formatDateTime,
  formatDuration,
  formatFps,
  formatInteger,
  formatPercent,
  formatTimestamp,
  getClassColor,
  getClassDisplayName,
  isInspectionActive,
} from '../utils/format'
import { AnimatedNumber } from '../utils/motion'

interface InspectionDetailPageProps {
  inspectionId: string
  inspection: InspectionDetail | null
  error: string | null
  onBack: () => void
  onStop: (id: string) => Promise<void>
}

const PAGE_SIZE = 50

export function InspectionDetailPage({
  inspectionId,
  inspection,
  error,
  onBack,
  onStop,
}: InspectionDetailPageProps) {
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  const [streamError, setStreamError] = useState(false)

  const [detRows, setDetRows] = useState<DetectionRecord[]>([])
  const [detTotal, setDetTotal] = useState(0)
  const [detOffset, setDetOffset] = useState(0)
  const [classFilter, setClassFilter] = useState('')
  const [trackedOnly, setTrackedOnly] = useState(false)
  const [detLoading, setDetLoading] = useState(false)
  const [detError, setDetError] = useState<string | null>(null)

  useEffect(() => {
    setDetOffset(0)
    setClassFilter('')
    setTrackedOnly(false)
    setStreamError(false)
    setStopError(null)
  }, [inspectionId])

  useEffect(() => {
    let cancelled = false
    setDetLoading(true)
    setDetError(null)
    getInspectionDetections(inspectionId, {
      limit: PAGE_SIZE,
      offset: detOffset,
      class_name: classFilter || undefined,
      tracked_only: trackedOnly,
    })
      .then((res) => {
        if (cancelled) return
        setDetRows(res.items)
        setDetTotal(res.total)
      })
      .catch((err) => {
        if (cancelled) return
        setDetError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load detection records for this inspection.',
        )
      })
      .finally(() => {
        if (!cancelled) setDetLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [inspectionId, detOffset, classFilter, trackedOnly, inspection?.total_frame_detections])

  const handleStop = async () => {
    setStopError(null)
    setStopping(true)
    try {
      await onStop(inspectionId)
    } catch (err) {
      setStopError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to stop inspection.',
      )
    } finally {
      setStopping(false)
    }
  }

  if (error && !inspection) {
    return (
      <div className="space-y-3.5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#8E9AA6] transition-colors hover:text-[#EEF2F6]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to inspections
        </button>
        <div className="panel-frame relative flex items-center gap-2.5 overflow-hidden py-4 pr-4 pl-5 text-[12.5px] text-[#EB5757]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#EB5757]"
          />
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      </div>
    )
  }

  if (!inspection) {
    return (
      <div className="panel-frame px-4 py-14 text-center font-mono text-[12px] text-[#5A6672]">
        Loading inspection report...
      </div>
    )
  }

  const active = isInspectionActive(inspection.status)
  const classKeys = Array.from(
    new Set([
      ...Object.keys(inspection.class_counts),
      ...Object.keys(inspection.frame_class_counts),
      ...Object.keys(inspection.untracked_class_counts),
    ]),
  ).sort()

  const pageStart = detTotal === 0 ? 0 : detOffset + 1
  const pageEnd = Math.min(detTotal, detOffset + detRows.length)

  return (
    <div className="space-y-3.5">
      {/* Header & downloads */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#8E9AA6] transition-colors hover:text-[#EEF2F6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to inspections
          </button>

          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            {inspection.source_type === 'rtsp' ? (
              <Radio className="h-4 w-4 shrink-0 text-[#5EC8D8]" />
            ) : (
              <Upload className="h-4 w-4 shrink-0 text-[#8E9AA6]" />
            )}
            <h1 className="truncate text-[18px] font-semibold tracking-[-0.02em] text-[#EEF2F6]">
              {inspection.source_name}
            </h1>
            <InspectionStatusBadge status={inspection.status} />
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-[#5A6672] tabular-nums">
            <span>ID {inspection.id}</span>
            <span>Started {formatDateTime(inspection.started_at)}</span>
            {inspection.completed_at && <span>Ended {formatDateTime(inspection.completed_at)}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {active && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleStop}
              disabled={stopping}
              className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#EB5757]/40 bg-[#EB5757]/12 px-3 text-[11.5px] font-medium text-[#EB5757] transition-colors hover:bg-[#EB5757]/20 disabled:opacity-50"
            >
              <Square className="h-3 w-3 fill-current" />
              {stopping ? 'Stopping...' : 'Stop inspection'}
            </motion.button>
          )}
          <a
            href={getCsvReportUrl(inspection.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-white/[0.14] bg-[#13181E] px-3 text-[11.5px] font-medium text-[#EEF2F6] transition-colors hover:border-[#C6F135]/70 hover:text-[#C6F135]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            CSV report
          </a>
          <a
            href={getJsonReportUrl(inspection.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-white/[0.14] bg-[#13181E] px-3 text-[11.5px] font-medium text-[#EEF2F6] transition-colors hover:border-[#C6F135]/70 hover:text-[#C6F135]"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON report
          </a>
          {inspection.annotated_video_available && (
            <motion.a
              href={getAnnotatedVideoUrl(inspection.id)}
              whileTap={{ scale: 0.97 }}
              className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3.5 text-[11.5px] font-semibold text-[#07090B] transition-colors hover:bg-[#9DC124]"
            >
              <Download className="h-3.5 w-3.5" />
              Annotated MP4
            </motion.a>
          )}
        </div>
      </div>

      {(stopError || inspection.error_message) && (
        <div className="glass-dock relative flex items-start gap-2 overflow-hidden rounded-[5px] py-2 pr-3.5 pl-4 text-[12px] text-[#EB5757]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#EB5757]"
          />
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{stopError ?? inspection.error_message}</span>
        </div>
      )}

      {/* Metadata hairline strip */}
      <section className="panel-frame grid grid-cols-2 divide-y divide-white/[0.06] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <div className="px-4 py-2.5">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
            Duration
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[#EEF2F6] tabular-nums">
            {formatDuration(inspection.duration_seconds)}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
            Frames processed
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[#EEF2F6] tabular-nums">
            <AnimatedNumber value={inspection.frames_processed} format={formatInteger} />
            {inspection.total_frames ? (
              <>
                <span className="mx-1 text-[#5A6672]">/</span>
                <AnimatedNumber value={inspection.total_frames} format={formatInteger} />
              </>
            ) : null}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
            Unique / Frame
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-semibold text-[#5EC8D8] tabular-nums">
            <AnimatedNumber value={inspection.unique_tracked_objects} format={formatInteger} />
            <span className="mx-1 font-normal text-[#5A6672]">/</span>
            <AnimatedNumber
              value={inspection.total_frame_detections}
              format={formatInteger}
              className="font-medium text-[#EEF2F6]"
            />
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
            Proc / Infer FPS
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[#EEF2F6] tabular-nums">
            <AnimatedNumber value={inspection.processing_fps ?? 0} format={formatFps} />
            <span className="mx-1 text-[#5A6672]">/</span>
            <AnimatedNumber value={inspection.inference_fps ?? 0} format={formatFps} />
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
            Resolution / Codec
          </div>
          <div
            className="mt-1 truncate font-mono text-[12.5px] font-medium text-[#EEF2F6] tabular-nums"
            title={`${
              inspection.video_width && inspection.video_height
                ? `${inspection.video_width}×${inspection.video_height}`
                : '—'
            } · ${inspection.output_codec ?? '—'}`}
          >
            {inspection.video_width && inspection.video_height
              ? `${inspection.video_width}×${inspection.video_height}`
              : '—'}{' '}
            · {inspection.output_codec ?? '—'}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
            Model / Conf / FPS
          </div>
          <div
            className="mt-1 truncate font-mono text-[12px] font-medium text-[#EEF2F6] tabular-nums"
            title={`${inspection.model_checkpoint ?? '—'} · ${inspection.confidence_threshold.toFixed(2)} · ${inspection.frame_sample_fps}`}
          >
            {inspection.model_checkpoint ?? '—'} · {inspection.confidence_threshold.toFixed(2)} ·{' '}
            {inspection.frame_sample_fps}
          </div>
        </div>
      </section>

      {/* Video & Class Breakdown */}
      <div className="grid gap-3.5 lg:grid-cols-12 lg:items-start">
        <div className="panel-frame overflow-hidden lg:col-span-7">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
            <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
              {active ? 'Live annotated stream' : 'Annotated inspection recording'}
            </span>
            <span className="font-mono text-[10.5px] text-[#5A6672] tabular-nums">
              {inspection.tracker}
              {inspection.progress_percent !== null && active
                ? ` · ${formatPercent(inspection.progress_percent, 0)}`
                : ''}
            </span>
          </div>
          <div className="aspect-video w-full bg-[#07090B]">
            {active ? (
              streamError ? (
                <div className="flex h-full items-center justify-center px-6 text-center font-mono text-[12px] text-[#8E9AA6]">
                  Waiting for live MJPEG stream frames...
                </div>
              ) : (
                <img
                  src={getStreamUrl(inspection.id)}
                  alt={`Live stream for ${inspection.source_name}`}
                  onError={() => setStreamError(true)}
                  className="h-full w-full bg-[#07090B] object-contain"
                />
              )
            ) : (
              <AnnotatedVideoPlayer inspection={inspection} />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3.5 lg:col-span-5">
          <div className="panel-frame overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
              <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
                Class matrix
              </h2>
              <span className="font-mono text-[10.5px] text-[#7C8894] tabular-nums">
                {formatInteger(inspection.untracked_frame_detections)} untracked
              </span>
            </div>

            {classKeys.length === 0 ? (
              <div className="px-4 py-12 text-center text-[12px] text-[#5A6672]">
                No damage classes detected in this inspection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-white/[0.07] bg-[#07090B]/60 font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#7C8894]">
                      <th className="px-4 py-2 font-medium">Class</th>
                      <th className="px-3 py-2 text-right font-medium">Unique</th>
                      <th className="px-3 py-2 text-right font-medium">Frame</th>
                      <th className="px-4 py-2 text-right font-medium">Untracked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {classKeys.map((cls) => (
                      <tr key={cls} className="h-9 transition-colors hover:bg-white/[0.02]">
                        <td className="px-4 py-1.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-[2px]"
                              style={{ backgroundColor: getClassColor(cls) }}
                            />
                            <span className="font-mono text-[11px] text-[#8E9AA6]">{cls}</span>
                            <span className="text-[#EEF2F6]">
                              {getClassDisplayName(cls, inspection.display_names)}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-semibold text-[#5EC8D8] tabular-nums">
                          {formatInteger(inspection.class_counts[cls] ?? 0)}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-[#EEF2F6] tabular-nums">
                          {formatInteger(inspection.frame_class_counts[cls] ?? 0)}
                        </td>
                        <td className="px-4 py-1.5 text-right font-mono text-[#8E9AA6] tabular-nums">
                          {formatInteger(inspection.untracked_class_counts[cls] ?? 0)}
                        </td>
                      </tr>
                    ))}
                    <tr className="h-9 bg-white/[0.025] font-medium">
                      <td className="px-4 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#8E9AA6]">
                        Total
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-[#5EC8D8] tabular-nums">
                        {formatInteger(inspection.unique_tracked_objects)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-[#EEF2F6] tabular-nums">
                        {formatInteger(inspection.total_frame_detections)}
                      </td>
                      <td className="px-4 py-1.5 text-right font-mono text-[#8E9AA6] tabular-nums">
                        {formatInteger(inspection.untracked_frame_detections)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="panel-frame flex-1 overflow-hidden">
            <div className="border-b border-white/[0.07] px-4 py-2.5">
              <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
                Run configuration
              </h2>
            </div>
            <dl className="divide-y divide-white/[0.06] text-[12px]">
              {[
                { label: 'Input source', value: inspection.source_type.toUpperCase() },
                { label: 'Tracker', value: inspection.tracker },
                { label: 'Model checkpoint', value: inspection.model_checkpoint ?? '—' },
                { label: 'Confidence threshold', value: inspection.confidence_threshold.toFixed(2) },
                { label: 'Target sample FPS', value: `${inspection.frame_sample_fps} fps` },
                { label: 'Video encoder codec', value: inspection.output_codec ?? '—' },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 px-4 py-2">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7C8894]">
                    {item.label}
                  </dt>
                  <dd className="font-mono text-[11.5px] text-[#EEF2F6] tabular-nums">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      {/* Timeline chart */}
      <DamageBreakdownChart timeline={inspection.timeline} />

      {/* Stored detections table with pagination & bounding boxes */}
      <section className="panel-frame overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2.5">
          <div>
            <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
              Detection records
            </h2>
            <p className="mt-0.5 text-[11px] text-[#5A6672]">
              Frame-level predictions with track IDs and pixel bounding-box coordinates (x1, y1 →
              x2, y2).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value)
                setDetOffset(0)
              }}
              aria-label="Filter detections by class"
              className="h-8 rounded-[4px] border border-white/[0.07] bg-[#07090B] px-2.5 text-[11.5px] text-[#EEF2F6] transition-colors focus:border-[#C6F135]/70 focus:outline-none"
            >
              <option value="">All classes</option>
              {classKeys.map((cls) => (
                <option key={cls} value={cls}>
                  {cls} · {getClassDisplayName(cls, inspection.display_names)}
                </option>
              ))}
            </select>

            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[4px] border border-white/[0.09] bg-[#07090B] px-2.5 text-[11.5px] text-[#8E9AA6] transition-colors hover:border-white/[0.16] hover:text-[#EEF2F6]">
              <input
                type="checkbox"
                checked={trackedOnly}
                onChange={(e) => {
                  setTrackedOnly(e.target.checked)
                  setDetOffset(0)
                }}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border transition-colors ${
                  trackedOnly
                    ? 'border-[#C6F135] bg-[#C6F135] text-[#07090B]'
                    : 'border-white/[0.22] bg-[#13181E] text-transparent'
                }`}
              >
                <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 fill-none stroke-current stroke-[2.2]">
                  <path d="M2.5 6.5L5 9L9.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              Tracked only
            </label>
          </div>
        </div>

        {detError && (
          <div className="border-b border-white/[0.07] border-l-2 border-l-[#EB5757] bg-[#07090B]/70 px-4 py-2 text-[11.5px] text-[#EB5757]">
            {detError}
          </div>
        )}

        {detRows.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12px] text-[#5A6672]">
            {detLoading
              ? 'Loading detections...'
              : 'No detection records match the current filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-white/[0.07] bg-[#07090B]/60 font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
                  <th className="px-4 py-2 font-medium">Frame</th>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Track ID</th>
                  <th className="px-3 py-2 font-medium">Class</th>
                  <th className="px-3 py-2 text-right font-medium">Confidence</th>
                  <th className="px-4 py-2 text-right font-medium">Bounding box (px)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {detRows.map((det) => (
                  <tr key={det.id} className="h-9 transition-colors hover:bg-white/[0.02]">
                    <td className="px-4 py-1.5 font-mono text-[11px] text-[#8E9AA6] tabular-nums">
                      F{det.frame_number}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-[#EEF2F6] tabular-nums">
                      {formatTimestamp(det.timestamp_seconds)}
                    </td>
                    <td className="px-3 py-1.5">
                      {det.track_id !== null ? (
                        <span className="rounded-[3px] border border-[#5EC8D8]/35 bg-[#5EC8D8]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#5EC8D8] tabular-nums">
                          #{det.track_id}
                        </span>
                      ) : (
                        <span className="rounded-[3px] border border-white/[0.07] bg-[#13181E] px-1.5 py-0.5 font-mono text-[10px] text-[#5A6672]">
                          untracked
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-[2px]"
                          style={{ backgroundColor: getClassColor(det.class_name) }}
                        />
                        <span className="font-mono text-[11px] text-[#8E9AA6]">
                          {det.class_name}
                        </span>
                        <span className="text-[#EEF2F6]">
                          {det.display_name ||
                            getClassDisplayName(det.class_name, inspection.display_names)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-[11.5px] text-[#EEF2F6] tabular-nums">
                      {formatConfidence(det.confidence)}
                    </td>
                    <td className="px-4 py-1.5 text-right font-mono text-[11px] text-[#8E9AA6] tabular-nums">
                      {formatBbox(det.x1, det.y1, det.x2, det.y2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#07090B]/45 px-4 py-2 text-[11px] text-[#8E9AA6]">
          <span className="font-mono tabular-nums">
            Showing {formatInteger(pageStart)}–{formatInteger(pageEnd)} of{' '}
            {formatInteger(detTotal)}
          </span>
          <div className="flex items-center gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              disabled={detOffset === 0 || detLoading}
              onClick={() => setDetOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
              className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-white/[0.07] bg-[#13181E] px-2 text-[#EEF2F6] transition-colors hover:border-white/[0.14] hover:bg-[#192028] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              disabled={detOffset + PAGE_SIZE >= detTotal || detLoading}
              onClick={() => setDetOffset((prev) => prev + PAGE_SIZE)}
              className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-white/[0.07] bg-[#13181E] px-2 text-[#EEF2F6] transition-colors hover:border-white/[0.14] hover:bg-[#192028] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        </div>
      </section>
    </div>
  )
}
