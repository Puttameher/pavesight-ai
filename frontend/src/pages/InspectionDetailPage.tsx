import { useEffect, useState } from 'react'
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
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#97A3AE] transition-colors hover:text-[#E8EDF2]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to inspections
        </button>
        <div className="panel-frame flex items-center gap-2.5 border-[#E05252]/35 bg-[#E05252]/10 p-5 text-[13px] text-[#E05252]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      </div>
    )
  }

  if (!inspection) {
    return (
      <div className="panel-frame px-4 py-14 text-center text-[13px] text-[#697682]">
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
    <div className="space-y-4">
      {/* Header & downloads */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#97A3AE] transition-colors hover:text-[#E8EDF2]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to inspections
          </button>

          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            {inspection.source_type === 'rtsp' ? (
              <Radio className="h-4 w-4 shrink-0 text-[#4CB5C3]" />
            ) : (
              <Upload className="h-4 w-4 shrink-0 text-[#97A3AE]" />
            )}
            <h1 className="truncate text-[18px] font-semibold tracking-[-0.015em] text-[#E8EDF2]">
              {inspection.source_name}
            </h1>
            <InspectionStatusBadge status={inspection.status} />
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#697682] tabular-nums">
            <span>ID {inspection.id}</span>
            <span>Started {formatDateTime(inspection.started_at)}</span>
            {inspection.completed_at && (
              <span>Ended {formatDateTime(inspection.completed_at)}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {active && (
            <button
              type="button"
              onClick={handleStop}
              disabled={stopping}
              className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#E05252]/40 bg-[#E05252]/15 px-3 text-[12px] font-medium text-[#E05252] transition-colors hover:bg-[#E05252]/25 disabled:opacity-50"
            >
              <Square className="h-3 w-3 fill-current" />
              {stopping ? 'Stopping...' : 'Stop inspection'}
            </button>
          )}
          <a
            href={getCsvReportUrl(inspection.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#37444F] bg-[#1B2228] px-3 text-[12px] font-medium text-[#E8EDF2] transition-colors hover:border-[#C6F135] hover:text-[#C6F135]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            CSV report
          </a>
          <a
            href={getJsonReportUrl(inspection.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#37444F] bg-[#1B2228] px-3 text-[12px] font-medium text-[#E8EDF2] transition-colors hover:border-[#C6F135] hover:text-[#C6F135]"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON report
          </a>
          {inspection.annotated_video_available && (
            <a
              href={getAnnotatedVideoUrl(inspection.id)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3 text-[12px] font-semibold text-[#0E1114] transition-colors hover:bg-[#9DC124]"
            >
              <Download className="h-3.5 w-3.5" />
              Annotated MP4
            </a>
          )}
        </div>
      </div>

      {(stopError || inspection.error_message) && (
        <div className="flex items-start gap-2 rounded-[6px] border border-[#E05252]/35 bg-[#E05252]/10 px-4 py-2.5 text-[12.5px] text-[#E05252]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{stopError ?? inspection.error_message}</span>
        </div>
      )}

      {/* Metadata strip */}
      <section className="panel-frame grid grid-cols-2 divide-y divide-[#273038] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        {[
          { label: 'Duration', value: formatDuration(inspection.duration_seconds) },
          {
            label: 'Frames processed',
            value: inspection.total_frames
              ? `${formatInteger(inspection.frames_processed)} / ${formatInteger(inspection.total_frames)}`
              : formatInteger(inspection.frames_processed),
          },
          {
            label: 'Unique / Frame',
            value: `${formatInteger(inspection.unique_tracked_objects)} / ${formatInteger(inspection.total_frame_detections)}`,
            cyan: true,
          },
          {
            label: 'Proc / Infer FPS',
            value: `${formatFps(inspection.processing_fps)} / ${formatFps(inspection.inference_fps)}`,
          },
          {
            label: 'Resolution / Codec',
            value: `${
              inspection.video_width && inspection.video_height
                ? `${inspection.video_width}×${inspection.video_height}`
                : '—'
            } · ${inspection.output_codec ?? '—'}`,
          },
          {
            label: 'Model / Conf / FPS',
            value: `${inspection.model_checkpoint ?? '—'} · ${inspection.confidence_threshold.toFixed(2)} · ${inspection.frame_sample_fps}`,
          },
        ].map((item) => (
          <div key={item.label} className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#97A3AE]">{item.label}</div>
            <div
              className={`mt-1 truncate font-mono text-[12.5px] font-medium tabular-nums ${
                item.cyan ? 'text-[#4CB5C3]' : 'text-[#E8EDF2]'
              }`}
              title={item.value}
            >
              {item.value}
            </div>
          </div>
        ))}
      </section>

      {/* Video & Class Breakdown */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        <div className="panel-frame overflow-hidden lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#273038] px-4 py-2.5">
            <span className="text-[12.5px] font-semibold text-[#E8EDF2]">
              {active ? 'Live annotated stream' : 'Annotated inspection recording'}
            </span>
            <span className="font-mono text-[11px] text-[#697682] tabular-nums">
              Tracker: {inspection.tracker}
              {inspection.progress_percent !== null && active
                ? ` · ${formatPercent(inspection.progress_percent, 0)}`
                : ''}
            </span>
          </div>
          <div className="aspect-video w-full bg-[#0E1114]">
            {active ? (
              streamError ? (
                <div className="flex h-full items-center justify-center px-6 text-center text-[12.5px] text-[#97A3AE]">
                  Waiting for live MJPEG stream frames...
                </div>
              ) : (
                <img
                  src={getStreamUrl(inspection.id)}
                  alt={`Live stream for ${inspection.source_name}`}
                  onError={() => setStreamError(true)}
                  className="h-full w-full object-contain"
                />
              )
            ) : (
              <AnnotatedVideoPlayer inspection={inspection} />
            )}
          </div>
        </div>

        <div className="panel-frame overflow-hidden lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#273038] px-4 py-2.5">
            <h2 className="text-[12.5px] font-semibold text-[#E8EDF2]">Class breakdown</h2>
            <span className="font-mono text-[11px] text-[#697682] tabular-nums">
              {formatInteger(inspection.untracked_frame_detections)} untracked
            </span>
          </div>

          {classKeys.length === 0 ? (
            <div className="px-4 py-12 text-center text-[12.5px] text-[#697682]">
              No damage classes detected in this inspection.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#273038] bg-[#0E1114]/45 text-[11px] text-[#97A3AE]">
                    <th className="px-4 py-2 font-medium">Class</th>
                    <th className="px-3 py-2 font-medium text-right">Unique</th>
                    <th className="px-3 py-2 font-medium text-right">Frame</th>
                    <th className="px-4 py-2 font-medium text-right">Untracked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#273038]">
                  {classKeys.map((cls) => (
                    <tr key={cls}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-[2px]"
                            style={{ backgroundColor: getClassColor(cls) }}
                          />
                          <span className="font-mono text-[11px] text-[#97A3AE]">{cls}</span>
                          <span className="text-[#E8EDF2]">
                            {getClassDisplayName(cls, inspection.display_names)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#4CB5C3] tabular-nums">
                        {formatInteger(inspection.class_counts[cls] ?? 0)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#E8EDF2] tabular-nums">
                        {formatInteger(inspection.frame_class_counts[cls] ?? 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#97A3AE] tabular-nums">
                        {formatInteger(inspection.untracked_class_counts[cls] ?? 0)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#1B2228]/55 font-medium">
                    <td className="px-4 py-2.5 text-[#97A3AE]">Total</td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#4CB5C3] tabular-nums">
                      {formatInteger(inspection.unique_tracked_objects)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#E8EDF2] tabular-nums">
                      {formatInteger(inspection.total_frame_detections)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[#97A3AE] tabular-nums">
                      {formatInteger(inspection.untracked_frame_detections)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Timeline chart */}
      <DamageBreakdownChart timeline={inspection.timeline} />

      {/* Stored detections table with pagination & bounding boxes */}
      <section className="panel-frame overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#273038] px-4 py-3">
          <div>
            <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Detection records</h2>
            <p className="mt-0.5 text-[11.5px] text-[#697682]">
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
              className="h-8 rounded-[4px] border border-[#273038] bg-[#0E1114] px-2.5 text-[12px] text-[#E8EDF2] focus:border-[#C6F135] focus:outline-none"
            >
              <option value="">All classes</option>
              {classKeys.map((cls) => (
                <option key={cls} value={cls}>
                  {cls} · {getClassDisplayName(cls, inspection.display_names)}
                </option>
              ))}
            </select>

            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[4px] border border-[#273038] bg-[#0E1114] px-2.5 text-[12px] text-[#97A3AE]">
              <input
                type="checkbox"
                checked={trackedOnly}
                onChange={(e) => {
                  setTrackedOnly(e.target.checked)
                  setDetOffset(0)
                }}
                className="accent-[#C6F135]"
              />
              Tracked only
            </label>
          </div>
        </div>

        {detError && (
          <div className="border-b border-[#273038] bg-[#E05252]/10 px-4 py-2 text-[12px] text-[#E05252]">
            {detError}
          </div>
        )}

        {detRows.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12.5px] text-[#697682]">
            {detLoading
              ? 'Loading detections...'
              : 'No detection records match the current filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#273038] bg-[#0E1114]/45 text-[11px] text-[#97A3AE]">
                  <th className="px-4 py-2 font-medium">Frame</th>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Track ID</th>
                  <th className="px-3 py-2 font-medium">Class</th>
                  <th className="px-3 py-2 font-medium text-right">Confidence</th>
                  <th className="px-4 py-2 font-medium text-right">Bounding box (px)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#273038]">
                {detRows.map((det) => (
                  <tr key={det.id} className="hover:bg-[#1B2228]/55">
                    <td className="px-4 py-2 font-mono text-[11.5px] text-[#97A3AE] tabular-nums">
                      F{det.frame_number}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11.5px] text-[#E8EDF2] tabular-nums">
                      {formatTimestamp(det.timestamp_seconds)}
                    </td>
                    <td className="px-3 py-2">
                      {det.track_id !== null ? (
                        <span className="rounded-[3px] border border-[#4CB5C3]/35 bg-[#4CB5C3]/10 px-1.5 py-0.5 font-mono text-[10.5px] text-[#4CB5C3] tabular-nums">
                          #{det.track_id}
                        </span>
                      ) : (
                        <span className="rounded-[3px] border border-[#37444F] bg-[#1B2228] px-1.5 py-0.5 font-mono text-[10.5px] text-[#697682]">
                          untracked
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-[2px]"
                          style={{ backgroundColor: getClassColor(det.class_name) }}
                        />
                        <span className="font-mono text-[11px] text-[#97A3AE]">
                          {det.class_name}
                        </span>
                        <span className="text-[#E8EDF2]">
                          {det.display_name ||
                            getClassDisplayName(det.class_name, inspection.display_names)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[#E8EDF2] tabular-nums">
                      {formatConfidence(det.confidence)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-[11.5px] text-[#97A3AE] tabular-nums">
                      {formatBbox(det.x1, det.y1, det.x2, det.y2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#273038] bg-[#0E1114]/35 px-4 py-2.5 text-[11.5px] text-[#97A3AE]">
          <span className="font-mono tabular-nums">
            Showing {formatInteger(pageStart)}–{formatInteger(pageEnd)} of{' '}
            {formatInteger(detTotal)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={detOffset === 0 || detLoading}
              onClick={() => setDetOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
              className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[#273038] bg-[#151A1F] px-2 text-[#E8EDF2] transition-colors hover:border-[#37444F] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={detOffset + PAGE_SIZE >= detTotal || detLoading}
              onClick={() => setDetOffset((prev) => prev + PAGE_SIZE)}
              className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[#273038] bg-[#151A1F] px-2 text-[#E8EDF2] transition-colors hover:border-[#37444F] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
