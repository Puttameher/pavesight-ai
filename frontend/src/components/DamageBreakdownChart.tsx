import { useMemo, useState } from 'react'
import type { TimelinePoint } from '../types'
import { formatInteger, formatTimestamp } from '../utils/format'

interface DamageBreakdownChartProps {
  timeline: TimelinePoint[]
}

const CHART_WIDTH = 720
const CHART_HEIGHT = 210
const PAD_LEFT = 42
const PAD_RIGHT = 18
const PAD_TOP = 16
const PAD_BOTTOM = 30

export function DamageBreakdownChart({ timeline }: DamageBreakdownChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const chart = useMemo(() => {
    if (timeline.length === 0) return null
    const sorted = [...timeline].sort((a, b) => a.time_second - b.time_second)
    const maxSec = Math.max(1, sorted[sorted.length - 1].time_second)
    const minSec = sorted[0].time_second
    const spanSec = Math.max(1, maxSec - minSec)
    const maxVal = Math.max(
      1,
      ...sorted.map((p) => Math.max(p.frame_detections, p.unique_new_tracks)),
    )
    const niceMax = maxVal <= 4 ? maxVal : Math.ceil(maxVal / 2) * 2
    const innerW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT
    const innerH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM

    const xFor = (sec: number) =>
      sorted.length === 1
        ? PAD_LEFT + innerW / 2
        : PAD_LEFT + ((sec - minSec) / spanSec) * innerW
    const yFor = (val: number) => PAD_TOP + innerH - (val / niceMax) * innerH

    const points = sorted.map((p) => ({
      ...p,
      x: xFor(p.time_second),
      yFrame: yFor(p.frame_detections),
      yUnique: yFor(p.unique_new_tracks),
    }))

    const frameLine = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yFrame.toFixed(1)}`)
      .join(' ')

    const frameArea =
      points.length > 1
        ? `${frameLine} L ${points[points.length - 1].x.toFixed(1)} ${(PAD_TOP + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(PAD_TOP + innerH).toFixed(1)} Z`
        : ''

    const uniqueLine = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yUnique.toFixed(1)}`)
      .join(' ')

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      value: Math.round(niceMax * t),
      y: PAD_TOP + innerH - t * innerH,
    }))
    const uniqueYTicks = yTicks.filter(
      (tick, i, arr) => i === 0 || tick.value !== arr[i - 1].value,
    )

    const xTickIndices = new Set<number>([0, points.length - 1])
    if (points.length >= 4) {
      xTickIndices.add(Math.floor(points.length * 0.25))
      xTickIndices.add(Math.floor(points.length * 0.5))
      xTickIndices.add(Math.floor(points.length * 0.75))
    } else if (points.length === 3) {
      xTickIndices.add(1)
    }
    const xTicks = Array.from(xTickIndices)
      .sort((a, b) => a - b)
      .map((idx) => points[idx])

    const barWidth = Math.max(4, Math.min(18, (innerW / Math.max(points.length, 1)) * 0.45))

    return {
      points,
      frameLine,
      frameArea,
      uniqueLine,
      yTicks: uniqueYTicks,
      xTicks,
      innerW,
      innerH,
      barWidth,
    }
  }, [timeline])

  const hovered = hoveredIdx !== null && chart ? chart.points[hoveredIdx] ?? null : null

  return (
    <section className="panel-frame overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#273038] px-4 py-3">
        <div>
          <h2 className="text-[13px] font-semibold text-[#E8EDF2]">Detections over time</h2>
          <p className="mt-0.5 text-[11.5px] text-[#697682]">
            Per-second frame detections compared with newly tracked unique objects.
          </p>
        </div>
        <div className="flex items-center gap-4 text-[11px] text-[#97A3AE]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[1px] bg-[#C6F135]" />
            Frame detections
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[1px] bg-[#4CB5C3]" />
            New unique tracks
          </span>
        </div>
      </div>

      {!chart ? (
        <div className="flex h-[180px] items-center justify-center px-4 text-[12px] text-[#697682]">
          No timeline data recorded for this inspection.
        </div>
      ) : (
        <div className="relative px-3 py-3 sm:px-4">
          <div className="mb-1 flex h-5 items-center justify-between font-mono text-[11px] tabular-nums">
            {hovered ? (
              <div className="flex flex-wrap items-center gap-3 text-[#E8EDF2]">
                <span className="text-[#97A3AE]">t={formatTimestamp(hovered.time_second)}</span>
                <span className="text-[#C6F135]">
                  {formatInteger(hovered.frame_detections)} frame
                </span>
                <span className="text-[#4CB5C3]">
                  {formatInteger(hovered.unique_new_tracks)} new unique
                </span>
              </div>
            ) : (
              <span className="text-[#697682]">
                Hover over the timeline to inspect per-second counts
              </span>
            )}
            <span className="hidden text-[#697682] sm:inline">
              {chart.points.length} second{chart.points.length === 1 ? '' : 's'}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-auto w-full select-none"
            role="img"
            aria-label="Detections and new unique tracks over time"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Horizontal grid lines */}
            {chart.yTicks.map((tick) => (
              <g key={tick.value}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="#273038"
                  strokeWidth="1"
                  strokeDasharray={tick.value === 0 ? undefined : '2 3'}
                />
                <text
                  x={PAD_LEFT - 8}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  fill="#697682"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {tick.value}
                </text>
              </g>
            ))}

            {/* Frame detections area + line */}
            {chart.frameArea && (
              <path d={chart.frameArea} fill="#C6F135" fillOpacity="0.08" />
            )}
            {chart.points.length > 1 ? (
              <path
                d={chart.frameLine}
                fill="none"
                stroke="#C6F135"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
            ) : (
              <rect
                x={chart.points[0].x - chart.barWidth / 2}
                y={chart.points[0].yFrame}
                width={chart.barWidth}
                height={PAD_TOP + chart.innerH - chart.points[0].yFrame}
                fill="#C6F135"
                fillOpacity="0.85"
                rx="1"
              />
            )}

            {/* Unique new tracks bars + line */}
            {chart.points.map((p) => (
              <rect
                key={`bar-${p.time_second}`}
                x={p.x - chart.barWidth / 2}
                y={p.yUnique}
                width={chart.barWidth}
                height={Math.max(0, PAD_TOP + chart.innerH - p.yUnique)}
                fill="#4CB5C3"
                fillOpacity={hovered?.time_second === p.time_second ? 0.65 : 0.35}
                rx="1"
              />
            ))}
            {chart.points.length > 1 && (
              <path
                d={chart.uniqueLine}
                fill="none"
                stroke="#4CB5C3"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            )}

            {/* Active crosshair */}
            {hovered && (
              <g>
                <line
                  x1={hovered.x}
                  x2={hovered.x}
                  y1={PAD_TOP}
                  y2={PAD_TOP + chart.innerH}
                  stroke="#37444F"
                  strokeWidth="1"
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.yFrame}
                  r="3.5"
                  fill="#0E1114"
                  stroke="#C6F135"
                  strokeWidth="2"
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.yUnique}
                  r="3"
                  fill="#0E1114"
                  stroke="#4CB5C3"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* X axis labels */}
            {chart.xTicks.map((tick) => (
              <text
                key={`x-${tick.time_second}`}
                x={tick.x}
                y={CHART_HEIGHT - 8}
                textAnchor="middle"
                fill="#697682"
                fontSize="10"
                fontFamily="IBM Plex Mono, monospace"
              >
                {formatTimestamp(tick.time_second)}
              </text>
            ))}

            {/* Hit areas */}
            {chart.points.map((p, idx) => {
              const prevX = idx > 0 ? chart.points[idx - 1].x : PAD_LEFT
              const nextX =
                idx < chart.points.length - 1 ? chart.points[idx + 1].x : CHART_WIDTH - PAD_RIGHT
              const left = idx === 0 ? PAD_LEFT : (prevX + p.x) / 2
              const right = idx === chart.points.length - 1 ? CHART_WIDTH - PAD_RIGHT : (p.x + nextX) / 2
              return (
                <rect
                  key={`hit-${p.time_second}`}
                  x={left}
                  y={PAD_TOP}
                  width={Math.max(4, right - left)}
                  height={chart.innerH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              )
            })}
          </svg>
        </div>
      )}
    </section>
  )
}
