import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  Radio,
  ShieldAlert,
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
import { SmoothLiveOverlay } from '../components/SmoothLiveOverlay'
import { InspectionStatusBadge } from '../components/StatusBadge'
import type { DetectionRecord, InspectionDetail } from '../types'
import {
  formatBbox,
  formatConfidence,
  formatDateTime,
  formatDuration,
  formatInteger,
  formatPercent,
  formatTimestamp,
  getClassColor,
  getClassDisplayName,
  getModelDisplayName,
  getTrackerDisplayName,
  getVideoFormatLabel,
  isInspectionActive,
} from '../utils/format'
import { AnimatedNumber } from '../utils/motion'

interface InspectionDetailPageProps {
  inspectionId: string
  inspection: InspectionDetail | null
  localVideoUrl?: string | null
  error: string | null
  onBack: () => void
  onStop: (id: string) => Promise<void>
}

const PAGE_SIZE = 50

export function InspectionDetailPage({
  inspectionId,
  inspection,
  localVideoUrl,
  error,
  onBack,
  onStop,
}: InspectionDetailPageProps) {
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)
  const [streamError, setStreamError] = useState(false)
  const [localVideoError, setLocalVideoError] = useState(false)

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
    setLocalVideoError(false)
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
      <div className="mx-auto max-w-[1380px] space-y-4 px-4 pt-5 sm:px-6 sm:pt-7">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium tracking-[0.07em] text-[var(--ps-cobalt-ink)] uppercase hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to archive
        </button>
        <div className="panel-sheet flex items-center gap-2.5 border-l-[3px] border-l-[var(--ps-err)] px-4 py-4 text-[12.5px] text-[var(--ps-err)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      </div>
    )
  }

  if (!inspection) {
    return (
      <div className="mx-auto max-w-[1380px] px-4 pt-5 sm:px-6 sm:pt-7">
        <div className="panel-sheet px-4 py-14 text-center font-mono text-[12px] text-[var(--ps-ink-muted)]">
          Loading inspection report...
        </div>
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
  ).sort((a, b) => {
    const diff = (inspection.frame_class_counts[b] ?? 0) - (inspection.frame_class_counts[a] ?? 0)
    if (diff !== 0) return diff
    return a.localeCompare(b)
  })

  const totalUnique = inspection.unique_tracked_objects
  const totalBoxes = inspection.total_frame_detections
  const potholeBoxes = inspection.frame_class_counts.D40 ?? 0
  const hasDamage = totalBoxes > 0

  const condition = !hasDamage
    ? {
        label: 'Good',
        tone: 'text-[var(--ps-ok)] border-[var(--ps-ok)]/40 bg-[var(--ps-ok-bg)]',
        accent: 'border-l-[var(--ps-ok)]',
        summary: active
          ? 'Scanning footage — detected road issues will summarize here automatically.'
          : inspection.status === 'failed'
            ? 'This scan could not be completed. Check the message below and try again.'
            : 'No potholes or surface cracks were detected in the scanned frames.',
      }
    : potholeBoxes > 0 || totalUnique >= 4 || totalBoxes >= 25
      ? {
          label: 'Needs Attention',
          tone: 'text-[var(--ps-err)] border-[var(--ps-err)]/40 bg-[var(--ps-err-bg)]',
          accent: 'border-l-[var(--ps-err)]',
          summary:
            totalUnique > 0
              ? `Found ${formatInteger(totalUnique)} distinct tracked road issue${totalUnique === 1 ? '' : 's'} (${formatInteger(totalBoxes)} total boxes across ${formatInteger(inspection.frames_processed)} scanned frames)${potholeBoxes > 0 ? ', including potholes' : ''}.`
              : `Spotted ${formatInteger(totalBoxes)} road-damage detections across ${formatInteger(inspection.frames_processed)} scanned frames. Review the highlighted video below.`,
        }
      : {
          label: 'Fair',
          tone: 'text-[var(--ps-warn)] border-[var(--ps-warn)]/40 bg-[var(--ps-warn-bg)]',
          accent: 'border-l-[var(--ps-warn)]',
          summary:
            totalUnique > 0
              ? `Found ${formatInteger(totalUnique)} distinct road issue${totalUnique === 1 ? '' : 's'} (${formatInteger(totalBoxes)} total detections across ${formatInteger(inspection.frames_processed)} scanned frames).`
              : `Spotted ${formatInteger(totalBoxes)} minor road-damage detections across ${formatInteger(inspection.frames_processed)} scanned frames.`,
        }

  const pageStart = detTotal === 0 ? 0 : detOffset + 1
  const pageEnd = Math.min(detTotal, detOffset + detRows.length)

  return (
    <div className="mx-auto max-w-[1380px] space-y-4 px-4 pt-5 pb-4 sm:px-6 sm:pt-7">
      {/* Header & downloads */}
      <div className="flex flex-col gap-3 border-b border-[var(--ps-rule)] pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium tracking-[0.07em] text-[var(--ps-cobalt-ink)] uppercase hover:underline hover:underline-offset-4"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to inspections
          </button>

          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            {inspection.source_type === 'rtsp' ? (
              <Radio className="h-4 w-4 shrink-0 text-[var(--ps-cobalt-ink)]" />
            ) : (
              <Upload className="h-4 w-4 shrink-0 text-[var(--ps-ink-muted)]" />
            )}
            <h1 className="truncate font-display text-[32px] leading-none font-normal tracking-[-0.02em] text-[var(--ps-ink)] uppercase sm:text-[38px]">
              {inspection.source_name}
            </h1>
            <InspectionStatusBadge status={inspection.status} />
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-[var(--ps-ink-muted)] tabular-nums">
            <span>Started {formatDateTime(inspection.started_at)}</span>
            {inspection.completed_at && <span>Finished {formatDateTime(inspection.completed_at)}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {active && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleStop}
              disabled={stopping}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-[2px] border border-[var(--ps-err)]/45 bg-[var(--ps-err-bg)] px-3 font-mono text-[10.5px] font-medium tracking-[0.06em] text-[var(--ps-err)] uppercase transition-colors hover:bg-[var(--ps-err)] hover:text-white disabled:opacity-50"
            >
              <Square className="h-3 w-3 fill-current" />
              {stopping ? 'Stopping...' : 'Stop'}
            </motion.button>
          )}
          <a
            href={getCsvReportUrl(inspection.id)}
            className="btn-outline-editorial h-8.5 px-3 font-mono text-[10.5px] tracking-[0.06em] uppercase"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Spreadsheet (CSV)
          </a>
          <a
            href={getJsonReportUrl(inspection.id)}
            className="btn-outline-editorial h-8.5 px-3 font-mono text-[10.5px] tracking-[0.06em] uppercase"
          >
            <FileJson className="h-3.5 w-3.5" />
            Data (JSON)
          </a>
          {inspection.annotated_video_available && (
            <motion.a
              href={getAnnotatedVideoUrl(inspection.id, true)}
              whileTap={{ scale: 0.97 }}
              className="btn-cobalt h-8.5 px-3.5 font-mono text-[10.5px] tracking-[0.07em] uppercase"
            >
              <Download className="h-3.5 w-3.5" />
              Download Video
            </motion.a>
          )}
        </div>
      </div>

      {/* Plain-English Road Condition Summary */}
      {inspection.status !== 'failed' && (
        <section
          className={`panel-sheet border-l-[4px] ${condition.accent} px-4 py-3.5 sm:px-5`}
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {inspection.status === 'completed' ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-[0.08em] text-[var(--ps-ok)] uppercase">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Report ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-[var(--ps-cobalt-ink)] uppercase">
                    <span className="h-2 w-2 rounded-full bg-[var(--ps-cobalt-ink)] animate-pulse" />
                    Scan in progress
                  </span>
                )}
                {!active && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.06em] uppercase ${condition.tone}`}
                  >
                    {hasDamage && <ShieldAlert className="h-3 w-3" />}
                    Road condition: {condition.label}
                  </span>
                )}
              </div>
              <p className="text-[14px] leading-snug font-medium text-[var(--ps-ink)]">
                {condition.summary}
              </p>
            </div>

            {classKeys.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {classKeys.map((cls) => {
                  const frameCount = inspection.frame_class_counts[cls] ?? 0
                  const uniqueCount = inspection.class_counts[cls] ?? 0
                  return (
                    <div
                      key={cls}
                      className="inline-flex items-center gap-2 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-2.5 py-1.5 text-[11.5px]"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: getClassColor(cls) }}
                      />
                      <span className="font-medium text-[var(--ps-ink)]">
                        {getClassDisplayName(cls, inspection.display_names)}
                      </span>
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--ps-cobalt-ink)] tabular-nums">
                        {uniqueCount > 0 ? `${uniqueCount} tracked` : `${frameCount}×`}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {(stopError || inspection.error_message) && (
        <div className="panel-sheet flex items-start gap-2 border-l-[3px] border-l-[var(--ps-err)] px-4 py-2.5 text-[12px] text-[var(--ps-err)]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{stopError ?? inspection.error_message}</span>
        </div>
      )}

      {/* Plain-English summary hairline strip */}
      <section className="panel-sheet grid grid-cols-2 divide-y divide-[var(--ps-rule)] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <div className="px-4 py-2.5">
          <div className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
            Video Length
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[var(--ps-ink)] tabular-nums">
            {formatDuration(inspection.duration_seconds)}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
            Frames Scanned
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[var(--ps-ink)] tabular-nums">
            <AnimatedNumber value={inspection.frames_processed} format={formatInteger} />
            {inspection.total_frames ? (
              <>
                <span className="mx-1 text-[var(--ps-ink-muted)]">of</span>
                <AnimatedNumber value={inspection.total_frames} format={formatInteger} />
              </>
            ) : null}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
            Tracked Issues
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-semibold text-[var(--ps-cobalt-ink)] tabular-nums">
            <AnimatedNumber value={inspection.unique_tracked_objects} format={formatInteger} />
            <span className="ml-1 text-[10px] font-normal text-[var(--ps-ink-muted)]">unique</span>
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
            Total Boxes
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[var(--ps-ink)] tabular-nums">
            <AnimatedNumber value={inspection.total_frame_detections} format={formatInteger} />
            <span className="ml-1 text-[10px] font-normal text-[var(--ps-ink-muted)]">hits</span>
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
            Video Format
          </div>
          <div className="mt-1 truncate font-mono text-[12.5px] font-medium text-[var(--ps-ink)] tabular-nums">
            {getVideoFormatLabel(inspection.output_codec)}
          </div>
          <div className="font-mono text-[10px] leading-tight text-[var(--ps-ink-muted)] tabular-nums">
            {inspection.video_width && inspection.video_height
              ? `${inspection.video_width}×${inspection.video_height}`
              : '—'}
          </div>
        </div>

        <div className="px-4 py-2.5">
          <div className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
            Scan Profile
          </div>
          <div className="mt-1 font-mono text-[11.5px] leading-snug font-medium text-[var(--ps-ink)] tabular-nums">
            {getModelDisplayName(inspection.model_checkpoint)}
          </div>
          <div className="font-mono text-[10px] leading-tight text-[var(--ps-ink-muted)] tabular-nums">
            {Math.round(inspection.confidence_threshold * 100)}% sensitivity · {inspection.frame_sample_fps}/sec
          </div>
        </div>
      </section>

      {/* Video & Class Breakdown */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        <div className="panel-sheet overflow-hidden lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
            <span className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
              {active ? 'Scanning Live Preview' : 'Annotated Video'}
            </span>
            <span className="font-mono text-[10.5px] text-[var(--ps-ink-muted)] tabular-nums">
              {getTrackerDisplayName(inspection.tracker)}
              {inspection.progress_percent !== null && active
                ? ` · ${formatPercent(inspection.progress_percent, 0)}`
                : ''}
            </span>
          </div>
          <div className="relative aspect-video w-full overflow-hidden bg-[#090b1f]">
            {active ? (
              localVideoUrl && !localVideoError ? (
                <SmoothLiveOverlay
                  inspection={inspection}
                  localVideoUrl={localVideoUrl}
                  onPlaybackError={() => setLocalVideoError(true)}
                />
              ) : (
                <>
                  {streamError ? (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center text-[#b4badd]">
                      <div className="mb-3 h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-[#6b85ff]" />
                      <p className="font-mono text-[12px]">Scanning video frames for road damage...</p>
                    </div>
                  ) : (
                    <img
                      src={getStreamUrl(inspection.id)}
                      alt={`Live scanning preview for ${inspection.source_name}`}
                      onError={() => setStreamError(true)}
                      className="h-full w-full bg-[#090b1f] object-contain"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="ps-active-scan-grid pointer-events-none absolute inset-0 z-10 overflow-hidden"
                  >
                    <div className="ps-active-scan-beam" />
                  </div>
                  <div className="pointer-events-none absolute top-3 left-3 z-20 inline-flex items-center gap-2 rounded-[2px] border border-[#7d96ff]/50 bg-[#090b1f]/85 px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.08em] text-white uppercase">
                    <span className="h-2 w-2 rounded-full bg-[#6b85ff] animate-pulse" />
                    SCANNING · LIVE BOXES
                  </div>
                </>
              )
            ) : (
              <AnnotatedVideoPlayer inspection={inspection} />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="panel-sheet overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
              <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                Damage Breakdown
              </h2>
              <span className="font-mono text-[10px] text-[var(--ps-ink-muted)] tabular-nums">
                {formatInteger(inspection.total_frame_detections)} total boxes
              </span>
            </div>

            {classKeys.length === 0 ? (
              <div className="px-4 py-12 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                No potholes or cracks detected in this video.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] font-mono text-[9.5px] font-medium tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                      <th className="px-4 py-2 font-medium">Issue Type</th>
                      <th className="px-3 py-2 text-right font-medium">Tracked</th>
                      <th className="px-4 py-2 text-right font-medium">All Boxes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classKeys.map((cls) => (
                      <tr key={cls} className="rule-dotted h-9 hover:bg-[var(--ps-cobalt-wash)]">
                        <td className="px-4 py-1.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                              style={{ backgroundColor: getClassColor(cls) }}
                            />
                            <span className="font-medium text-[var(--ps-ink)]">
                              {getClassDisplayName(cls, inspection.display_names)}
                            </span>
                            <span className="font-mono text-[10px] text-[var(--ps-ink-muted)]">
                              {cls}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-semibold text-[var(--ps-cobalt-ink)] tabular-nums">
                          {formatInteger(inspection.class_counts[cls] ?? 0)}
                        </td>
                        <td className="px-4 py-1.5 text-right font-mono text-[var(--ps-ink)] tabular-nums">
                          {formatInteger(inspection.frame_class_counts[cls] ?? 0)}
                        </td>
                      </tr>
                    ))}
                    <tr className="h-9 bg-[var(--ps-surface-alt)] font-medium">
                      <td className="px-4 py-1.5 font-mono text-[10px] tracking-[0.07em] text-[var(--ps-ink-secondary)] uppercase">
                        Total
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono font-semibold text-[var(--ps-cobalt-ink)] tabular-nums">
                        {formatInteger(inspection.unique_tracked_objects)}
                      </td>
                      <td className="px-4 py-1.5 text-right font-mono text-[var(--ps-ink)] tabular-nums">
                        {formatInteger(inspection.total_frame_detections)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="panel-sheet overflow-hidden">
            <div className="border-b border-[var(--ps-rule)] px-4 py-2.5">
              <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                Scan Details
              </h2>
            </div>
            <dl className="text-[12px]">
              {[
                { label: 'Source type', value: inspection.source_type === 'rtsp' ? 'Live camera' : 'Uploaded video' },
                { label: 'Camera tracking', value: getTrackerDisplayName(inspection.tracker) },
                { label: 'Detection model', value: getModelDisplayName(inspection.model_checkpoint) },
                { label: 'Sensitivity', value: `${Math.round(inspection.confidence_threshold * 100)}% min match` },
                { label: 'Scan rate', value: `${inspection.frame_sample_fps} frames / sec` },
                { label: 'Video format', value: getVideoFormatLabel(inspection.output_codec) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rule-dotted flex items-center justify-between gap-4 px-4 py-2 last:border-b-0"
                >
                  <dt className="font-mono text-[10px] tracking-[0.07em] text-[var(--ps-ink-muted)] uppercase">
                    {item.label}
                  </dt>
                  <dd className="font-mono text-[11.5px] font-medium text-[var(--ps-ink)] tabular-nums">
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

      {/* Stored detections table with pagination */}
      <section className="panel-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ps-rule)] px-4 py-2.5">
          <div>
            <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
              Detection Records
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[var(--ps-ink-muted)]">
              Frame-level predictions with track IDs and pixel bounding-box coordinates.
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
              className="h-8.5 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-2.5 font-mono text-[11px] text-[var(--ps-ink)] focus:border-[var(--ps-cobalt)] focus:outline-none"
            >
              <option value="">All classes</option>
              {classKeys.map((cls) => (
                <option key={cls} value={cls}>
                  {cls} · {getClassDisplayName(cls, inspection.display_names)}
                </option>
              ))}
            </select>

            <label className="inline-flex h-8.5 cursor-pointer items-center gap-2 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-2.5 font-mono text-[11px] text-[var(--ps-ink-secondary)] transition-colors hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-ink)]">
              <input
                type="checkbox"
                checked={trackedOnly}
                onChange={(e) => {
                  setTrackedOnly(e.target.checked)
                  setDetOffset(0)
                }}
                className="h-3.5 w-3.5 rounded-[1px]"
              />
              Tracked only
            </label>
          </div>
        </div>

        {detError && (
          <div className="border-b border-[var(--ps-rule)] border-l-[3px] border-l-[var(--ps-err)] bg-[var(--ps-err-bg)] px-4 py-2 text-[11.5px] text-[var(--ps-err)]">
            {detError}
          </div>
        )}

        {detRows.length === 0 ? (
          <div className="px-4 py-10 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
            {detLoading
              ? 'Loading detections...'
              : 'No detection records match the current filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] font-mono text-[9.5px] font-medium tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                  <th className="px-4 py-2 font-medium">Frame</th>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Track ID</th>
                  <th className="px-3 py-2 font-medium">Class</th>
                  <th className="px-3 py-2 text-right font-medium">Confidence</th>
                  <th className="px-4 py-2 text-right font-medium">Bounding box (px)</th>
                </tr>
              </thead>
              <tbody>
                {detRows.map((det) => (
                  <tr
                    key={det.id}
                    className="rule-dotted h-9 transition-colors last:border-b-0 hover:bg-[var(--ps-cobalt-wash)]"
                  >
                    <td className="px-4 py-1.5 font-mono text-[11px] text-[var(--ps-ink-secondary)] tabular-nums">
                      F{det.frame_number}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-[var(--ps-ink)] tabular-nums">
                      {formatTimestamp(det.timestamp_seconds)}
                    </td>
                    <td className="px-3 py-1.5">
                      {det.track_id !== null ? (
                        <span className="tag-boxed tag-boxed-cobalt py-px px-1.5 text-[9.5px] tabular-nums">
                          #{det.track_id}
                        </span>
                      ) : (
                        <span className="tag-boxed py-px px-1.5 text-[9.5px] text-[var(--ps-ink-muted)]">
                          untracked
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-[1px]"
                          style={{ backgroundColor: getClassColor(det.class_name) }}
                        />
                        <span className="font-mono text-[11px] font-semibold text-[var(--ps-ink)]">
                          {det.class_name}
                        </span>
                        <span className="text-[var(--ps-ink-secondary)]">
                          {det.display_name ||
                            getClassDisplayName(det.class_name, inspection.display_names)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-[11.5px] font-semibold text-[var(--ps-ink)] tabular-nums">
                      {formatConfidence(det.confidence)}
                    </td>
                    <td className="px-4 py-1.5 text-right font-mono text-[11px] text-[var(--ps-ink-secondary)] tabular-nums">
                      {formatBbox(det.x1, det.y1, det.x2, det.y2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-4 py-2 text-[11px] text-[var(--ps-ink-secondary)]">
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
              className="btn-outline-editorial h-7 px-2 font-mono text-[10px] uppercase"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              disabled={detOffset + PAGE_SIZE >= detTotal || detLoading}
              onClick={() => setDetOffset((prev) => prev + PAGE_SIZE)}
              className="btn-outline-editorial h-7 px-2 font-mono text-[10px] uppercase"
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
