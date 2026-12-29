import { AlertCircle, Crosshair } from 'lucide-react'
import type { InspectionDetail } from '../types'
import {
  formatConfidence,
  formatInteger,
  formatTimestamp,
  getClassColor,
  getClassDisplayName,
} from '../utils/format'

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

  const maxUnique = Math.max(
    1,
    ...classKeys.map((key) => inspection?.class_counts[key] ?? 0),
  )
  const maxFrame = Math.max(
    1,
    ...classKeys.map((key) => inspection?.frame_class_counts[key] ?? 0),
  )

  const recentDetections = inspection?.recent_detections ?? []
  const untrackedTotal = inspection?.untracked_frame_detections ?? 0

  return (
    <aside className="panel-frame flex h-full min-h-[420px] flex-col overflow-hidden">
      {/* Class Breakdown Header */}
      <div className="border-b border-[#273038] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Damage summary</h2>
          {inspection && (
            <span className="font-mono text-[11px] text-[#97A3AE] tabular-nums">
              {formatInteger(inspection.unique_tracked_objects)} unique
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[11.5px] text-[#697682]">
          {inspection
            ? `Unique tracked objects vs. frame detections for ${inspection.source_name}`
            : 'Select or start an inspection to see class-level damage counts.'}
        </p>
      </div>

      {/* Class Counts */}
      <div className="border-b border-[#273038] px-4 py-3">
        {!inspection || classKeys.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[4px] border border-dashed border-[#273038] bg-[#0E1114]/50 px-3 py-6 text-center">
            <Crosshair className="h-4 w-4 text-[#697682]" />
            <p className="mt-2 text-[12px] text-[#97A3AE]">
              {inspection ? 'No damage detections recorded yet' : 'No active inspection selected'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#697682]">
              {inspection
                ? 'Tracked defects appear here as frames are processed.'
                : 'Class breakdown renders strictly from real API results.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {classKeys.map((cls) => {
              const uniqueCount = inspection.class_counts[cls] ?? 0
              const frameCount = inspection.frame_class_counts[cls] ?? 0
              const untrackedCount = inspection.untracked_class_counts[cls] ?? 0
              const color = getClassColor(cls)
              const widthPct =
                uniqueCount > 0
                  ? Math.max(4, (uniqueCount / maxUnique) * 100)
                  : frameCount > 0
                    ? Math.max(4, (frameCount / maxFrame) * 100)
                    : 0

              return (
                <div key={cls} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-[12px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: color }}
                      />
                      <span className="font-mono text-[11px] font-medium text-[#97A3AE]">
                        {cls}
                      </span>
                      <span className="truncate text-[#E8EDF2]">
                        {getClassDisplayName(cls, displayNames)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-1.5 font-mono tabular-nums">
                      <span className="text-[12.5px] font-semibold text-[#E8EDF2]">
                        {formatInteger(uniqueCount)}
                      </span>
                      <span className="text-[10.5px] text-[#697682]">
                        / {formatInteger(frameCount)}f
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[#1B2228]">
                    <div
                      className="h-full rounded-[2px] transition-all duration-300"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: color,
                        opacity: uniqueCount > 0 ? 0.9 : 0.4,
                      }}
                    />
                  </div>
                  {untrackedCount > 0 && (
                    <p className="font-mono text-[10.5px] text-[#E5B84B] tabular-nums">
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
      <div className="flex items-center justify-between border-b border-[#273038] px-4 py-2.5">
        <h3 className="text-[12px] font-semibold text-[#E8EDF2]">Recent detections</h3>
        <span className="font-mono text-[11px] text-[#697682] tabular-nums">
          {recentDetections.length > 0 ? `${recentDetections.length} shown` : '0 events'}
        </span>
      </div>

      {/* Scrollable Feed */}
      <div className="max-h-[380px] flex-1 overflow-y-auto divide-y divide-[#273038]">
        {recentDetections.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-[#697682]">
            {inspection
              ? 'No detection events stored for this inspection.'
              : 'Detection events stream here in real time.'}
          </div>
        ) : (
          recentDetections.map((det) => {
            const color = getClassColor(det.class_name)
            return (
              <div
                key={det.id}
                className="flex items-center justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-[#1B2228]/70"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-6 w-1 shrink-0 rounded-[1px]"
                    style={{ backgroundColor: color }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-medium text-[#E8EDF2]">
                        {det.display_name || getClassDisplayName(det.class_name, displayNames)}
                      </span>
                      {det.track_id !== null ? (
                        <span className="shrink-0 rounded-[3px] border border-[#4CB5C3]/35 bg-[#4CB5C3]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#4CB5C3] tabular-nums">
                          #{det.track_id}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-[3px] border border-[#37444F] bg-[#1B2228] px-1.5 py-0.5 font-mono text-[10px] text-[#697682]">
                          untracked
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-[#697682] tabular-nums">
                      <span>{det.class_name}</span>
                      <span>·</span>
                      <span>F{det.frame_number}</span>
                      <span>·</span>
                      <span>{formatTimestamp(det.timestamp_seconds)}</span>
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[12px] font-medium text-[#E8EDF2] tabular-nums">
                  {formatConfidence(det.confidence)}
                </span>
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
