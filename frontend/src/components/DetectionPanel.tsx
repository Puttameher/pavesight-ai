import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, Crosshair } from 'lucide-react'
import type { InspectionDetail } from '../types'
import {
  formatConfidence,
  formatInteger,
  formatTimestamp,
  getClassColor,
  getClassDisplayName,
} from '../utils/format'
import { EASE_OUT_EXPO } from '../utils/motion'

interface DetectionPanelProps {
  inspection: InspectionDetail | null
  expectedClasses?: Record<string, string>
}

export function DetectionPanel({ inspection, expectedClasses }: DetectionPanelProps) {
  const displayNames = {
    ...(expectedClasses ?? {}),
    ...(inspection?.display_names ?? {}),
  }

  const classKeys = inspection
    ? Array.from(
        new Set([
          ...Object.keys(inspection.class_counts),
          ...Object.keys(inspection.frame_class_counts),
          ...Object.keys(inspection.untracked_class_counts),
        ]),
      ).sort((a, b) => {
        const diff = (inspection.class_counts[b] ?? 0) - (inspection.class_counts[a] ?? 0)
        if (diff !== 0) return diff
        return (inspection.frame_class_counts[b] ?? 0) - (inspection.frame_class_counts[a] ?? 0)
      })
    : []

  const maxUnique = Math.max(1, ...classKeys.map((key) => inspection?.class_counts[key] ?? 0))
  const maxFrame = Math.max(1, ...classKeys.map((key) => inspection?.frame_class_counts[key] ?? 0))

  const recentDetections = inspection?.recent_detections ?? []
  const untrackedTotal = inspection?.untracked_frame_detections ?? 0

  const taxonomyPreview = Object.entries(expectedClasses ?? {
    D00: 'Longitudinal crack',
    D10: 'Transverse crack',
    D20: 'Alligator crack',
    D40: 'Pothole',
  })

  return (
    <aside className="panel-sheet flex h-full min-h-[420px] flex-col overflow-hidden lg:max-h-[580px]">
      {/* Header */}
      <div className="border-b border-[var(--ps-rule)] px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-medium tracking-[0.1em] text-[var(--ps-cobalt-ink)] uppercase">
              // Log
            </span>
            <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
              Issues Found
            </h2>
          </div>
          {inspection && (
            <span className="tag-boxed tag-boxed-cobalt tabular-nums">
              {inspection.unique_tracked_objects > 0
                ? `${formatInteger(inspection.unique_tracked_objects)} tracked`
                : `${formatInteger(inspection.total_frame_detections)} boxes`}
            </span>
          )}
        </div>
        <p className="mt-1 font-mono text-[10.5px] text-[var(--ps-ink-muted)]">
          {inspection
            ? `Unique tracked defects & total detections · ${inspection.source_name}`
            : 'Automatically scans for potholes and cracks.'}
        </p>
      </div>

      {/* Class Counts or Armed Taxonomy */}
      <div className="border-b border-[var(--ps-rule)] px-4 py-3">
        {!inspection || classKeys.length === 0 ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              {taxonomyPreview.map(([code, label]) => (
                <div
                  key={code}
                  className="rule-dotted flex items-center justify-between gap-2 py-1.5 last:border-b-0"
                >
                  <span className="flex items-center gap-2 text-[12px]">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                      style={{ backgroundColor: getClassColor(code) }}
                    />
                    <span className="font-mono text-[10.5px] font-semibold text-[var(--ps-ink)]">
                      {code}
                    </span>
                    <span className="text-[var(--ps-ink-secondary)]">{label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[var(--ps-ink-muted)] tabular-nums">
                    {inspection ? '0' : 'READY'}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-2.5 py-2 text-[11px] text-[var(--ps-ink-secondary)]">
              <Crosshair className="h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
              <span>
                {inspection
                  ? 'Tracked defects populate here as frames are analyzed.'
                  : 'Damage counts appear automatically as footage is analyzed.'}
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {classKeys.map((cls) => {
              const uniqueCount = inspection.class_counts[cls] ?? 0
              const frameCount = inspection.frame_class_counts[cls] ?? 0
              const untrackedCount = inspection.untracked_class_counts[cls] ?? 0
              const color = getClassColor(cls)
              const ratio =
                uniqueCount > 0
                  ? Math.max(0.04, Math.min(1, uniqueCount / maxUnique))
                  : frameCount > 0
                    ? Math.max(0.04, Math.min(1, frameCount / maxFrame))
                    : 0

              return (
                <div key={cls} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-[12px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: color }}
                      />
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--ps-ink)]">
                        {cls}
                      </span>
                      <span className="truncate text-[var(--ps-ink-secondary)]">
                        {getClassDisplayName(cls, displayNames)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-1 font-mono tabular-nums">
                      <span className="text-[12.5px] font-semibold text-[var(--ps-ink)]">
                        {formatInteger(uniqueCount)}
                      </span>
                      <span className="text-[10px] text-[var(--ps-ink-muted)]">
                        / {formatInteger(frameCount)}f
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-[1px] bg-[var(--ps-surface-sunk)]">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: ratio }}
                      transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                      className="h-full w-full origin-left"
                      style={{
                        backgroundColor: color,
                        opacity: uniqueCount > 0 ? 1 : 0.45,
                      }}
                    />
                  </div>
                  {untrackedCount > 0 && uniqueCount === 0 && (
                    <p className="font-mono text-[10px] text-[var(--ps-ink-muted)] tabular-nums">
                      {formatInteger(frameCount)} box detection{frameCount === 1 ? '' : 's'} shown in video
                    </p>
                  )}
                </div>
              )
            })}

            {untrackedTotal > 0 && (
              <div className="flex items-start gap-2 rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-2.5 py-2 text-[11px] text-[var(--ps-ink-secondary)]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
                <span>
                  All visible boxes are saved in the video & report.{' '}
                  <span className="font-mono font-medium tabular-nums">
                    {formatInteger(untrackedTotal)}
                  </span>{' '}
                  appeared briefly without a repeat track ID.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Event Feed Header */}
      <div className="flex items-center justify-between border-b border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-4 py-2">
        <h3 className="font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--ps-ink-secondary)] uppercase">
          Recent detections
        </h3>
        <span className="font-mono text-[10px] text-[var(--ps-ink-muted)] tabular-nums">
          {recentDetections.length > 0 ? `${recentDetections.length} shown` : '0 events'}
        </span>
      </div>

      {/* Scrollable Feed */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {recentDetections.length === 0 ? (
          <div className="px-4 py-10 text-center font-mono text-[11px] text-[var(--ps-ink-muted)]">
            {inspection
              ? 'No detection events stored for this run.'
              : '// Stream empty — awaiting inspection'}
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {recentDetections.map((det) => {
              const color = getClassColor(det.class_name)
              return (
                <motion.div
                  key={det.id}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -6 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="rule-dotted flex items-center justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-[var(--ps-cobalt-wash)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-6 w-[3px] shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12px] font-medium text-[var(--ps-ink)]">
                          {det.display_name || getClassDisplayName(det.class_name, displayNames)}
                        </span>
                        {det.track_id !== null ? (
                          <span className="tag-boxed tag-boxed-cobalt py-px px-1 text-[9.5px] tabular-nums">
                            #{det.track_id}
                          </span>
                        ) : (
                          <span className="tag-boxed py-px px-1 text-[9px] text-[var(--ps-ink-muted)]">
                            untracked
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[var(--ps-ink-muted)] tabular-nums">
                        <span>{det.class_name}</span>
                        <span>·</span>
                        <span>F{det.frame_number}</span>
                        <span>·</span>
                        <span>{formatTimestamp(det.timestamp_seconds)}</span>
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11.5px] font-semibold text-[var(--ps-ink)] tabular-nums">
                    {formatConfidence(det.confidence)}
                  </span>
                </motion.div>
              )
            })}
          </AnimatePresence>
        )}
      </div>
    </aside>
  )
}
