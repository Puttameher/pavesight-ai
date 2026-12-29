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

const OBSIDIAN_CLASS_COLORS: Record<string, string> = {
  D00: '#5EC8D8',
  D10: '#E5B84B',
  D20: '#E6834D',
  D40: '#EB5757',
}

function getDamageHue(className: string): string {
  return OBSIDIAN_CLASS_COLORS[className.toUpperCase()] ?? getClassColor(className)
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

  return (
    <aside className="panel-frame flex h-full min-h-[420px] flex-col overflow-hidden lg:max-h-[560px]">
      {/* Class Breakdown Header */}
      <div className="border-b border-white/[0.07] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
            Damage summary
          </h2>
          {inspection && (
            <span className="rounded-[3px] border border-[#5EC8D8]/25 bg-[#5EC8D8]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[#5EC8D8] uppercase tabular-nums">
              {formatInteger(inspection.unique_tracked_objects)} unique
            </span>
          )}
        </div>
        <p className="mt-1 text-[11.5px] text-[#5A6672]">
          {inspection
            ? `Unique tracks vs. frame hits · ${inspection.source_name}`
            : 'Select or start an inspection to inspect class-level counts.'}
        </p>
      </div>

      {/* Class Counts */}
      <div className="border-b border-white/[0.07] px-4 py-3">
        {!inspection || classKeys.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[5px] border border-dashed border-white/[0.09] bg-[#07090B]/45 px-3 py-6 text-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.02]">
              <Crosshair className="h-4 w-4 text-[#5A6672]" />
            </div>
            <p className="mt-2.5 text-[12px] font-medium text-[#8E9AA6]">
              {inspection ? 'No damage detections recorded yet' : 'No active inspection selected'}
            </p>
            <p className="mt-0.5 max-w-[240px] text-[11px] leading-relaxed text-[#5A6672]">
              {inspection
                ? 'Tracked defects populate here as frames are processed.'
                : 'Class breakdowns render strictly from live API results.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {classKeys.map((cls) => {
              const uniqueCount = inspection.class_counts[cls] ?? 0
              const frameCount = inspection.frame_class_counts[cls] ?? 0
              const untrackedCount = inspection.untracked_class_counts[cls] ?? 0
              const color = getDamageHue(cls)
              const ratio =
                uniqueCount > 0
                  ? Math.max(0.03, Math.min(1, uniqueCount / maxUnique))
                  : frameCount > 0
                    ? Math.max(0.03, Math.min(1, frameCount / maxFrame))
                    : 0

              return (
                <div key={cls} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-[12px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: color }}
                      />
                      <span className="font-mono text-[10.5px] font-medium tracking-[0.04em] text-[#8E9AA6]">
                        {cls}
                      </span>
                      <span className="truncate text-[#EEF2F6]">
                        {getClassDisplayName(cls, displayNames)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-1.5 font-mono tabular-nums">
                      <span className="text-[12.5px] font-semibold text-[#EEF2F6]">
                        {formatInteger(uniqueCount)}
                      </span>
                      <span className="text-[10px] text-[#5A6672]">
                        / {formatInteger(frameCount)}f
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-white/[0.06]">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: ratio }}
                      transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                      className="h-full w-full origin-left rounded-[2px]"
                      style={{
                        backgroundColor: color,
                        opacity: uniqueCount > 0 ? 0.92 : 0.42,
                      }}
                    />
                  </div>
                  {untrackedCount > 0 && (
                    <p className="font-mono text-[10px] text-[#E5B84B] tabular-nums">
                      {formatInteger(untrackedCount)} untracked frame detection
                      {untrackedCount === 1 ? '' : 's'}
                    </p>
                  )}
                </div>
              )
            })}

            {untrackedTotal > 0 && (
              <div className="flex items-start gap-2 rounded-[4px] border border-[#E5B84B]/25 bg-[#E5B84B]/8 px-2.5 py-2 text-[11px] text-[#E5B84B]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-mono font-medium tabular-nums">
                    {formatInteger(untrackedTotal)}
                  </span>{' '}
                  frame detection{untrackedTotal === 1 ? '' : 's'} had no track ID and are excluded
                  from unique counts.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent Detection Feed Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
        <h3 className="font-mono text-[10.5px] font-medium tracking-[0.08em] text-[#8E9AA6] uppercase">
          Recent detections
        </h3>
        <span className="font-mono text-[10.5px] text-[#5A6672] tabular-nums">
          {recentDetections.length > 0 ? `${recentDetections.length} shown` : '0 events'}
        </span>
      </div>

      {/* Scrollable Feed */}
      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-white/[0.05]">
        {recentDetections.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-[#5A6672]">
            {inspection
              ? 'No detection events stored for this inspection.'
              : 'Detection events stream here in real time.'}
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {recentDetections.map((det) => {
              const color = getDamageHue(det.class_name)
              return (
                <motion.div
                  key={det.id}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -6 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="flex items-center justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-white/[0.03]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-6 w-[3px] shrink-0 rounded-[1px]"
                      style={{ backgroundColor: color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12.5px] font-medium text-[#EEF2F6]">
                          {det.display_name || getClassDisplayName(det.class_name, displayNames)}
                        </span>
                        {det.track_id !== null ? (
                          <span className="shrink-0 rounded-[3px] border border-[#5EC8D8]/35 bg-[#5EC8D8]/10 px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-[#5EC8D8] tabular-nums">
                            #{det.track_id}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-[3px] border border-white/[0.1] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] leading-none text-[#5A6672]">
                            untracked
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-[#5A6672] tabular-nums">
                        <span>{det.class_name}</span>
                        <span>·</span>
                        <span>F{det.frame_number}</span>
                        <span>·</span>
                        <span>{formatTimestamp(det.timestamp_seconds)}</span>
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[12px] font-medium text-[#EEF2F6] tabular-nums">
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
