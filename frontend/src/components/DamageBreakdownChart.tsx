import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { TimelinePoint } from '../types'
import { formatInteger, formatTimestamp } from '../utils/format'
import { EASE_OUT_EXPO } from '../utils/motion'

interface DamageBreakdownChartProps {
  timeline: TimelinePoint[]
}

const CHART_WIDTH = 720
const CHART_HEIGHT = 220
const PAD_LEFT = 42
const PAD_RIGHT = 32
const PAD_TOP = 26
const PAD_BOTTOM = 30

function buildSmoothLine(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return ''
  if (coords.length === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1]
    const curr = coords[i]
    const midX = ((prev.x + curr.x) / 2).toFixed(1)
    d += ` C ${midX} ${prev.y.toFixed(1)}, ${midX} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`
  }
  return d
}

function buildSmoothArea(coords: Array<{ x: number; y: number }>, baselineY: number): string {
  if (coords.length <= 1) return ''
  const line = buildSmoothLine(coords)
  const last = coords[coords.length - 1]
  const first = coords[0]
  return `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
}

export function DamageBreakdownChart({ timeline }: DamageBreakdownChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const chart = useMemo(() => {
    if (timeline.length === 0) return null
    const sorted = [...timeline].sort((a, b) => a.time_second - b.time_second)
    const maxSec = Math.max(1, sorted[sorted.length - 1].time_second)
    const minSec = sorted[0].time_second
    const spanSec = Math.max(1, maxSec - minSec)
    const rawMax = Math.max(
      1,
      ...sorted.map((p) => Math.max(p.frame_detections, p.unique_new_tracks)),
    )
    // Pick a clean uniform integer step across 3 intervals so Y ticks are always evenly spaced (e.g. 0, 2, 4, 6).
    const step = rawMax <= 3 ? 1 : Math.ceil(rawMax / 3)
    const niceMax = step * 3
    const innerW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT
    const innerH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM
    const baselineY = PAD_TOP + innerH

    const xFor = (sec: number) =>
      sorted.length === 1
        ? PAD_LEFT + innerW / 2
        : PAD_LEFT + ((sec - minSec) / spanSec) * innerW
    const yFor = (val: number) => baselineY - (val / niceMax) * innerH

    const points = sorted.map((p) => ({
      ...p,
      x: xFor(p.time_second),
      yFrame: yFor(p.frame_detections),
      yUnique: yFor(p.unique_new_tracks),
    }))

    const frameCoords = points.map((p) => ({ x: p.x, y: p.yFrame }))
    const uniqueCoords = points.map((p) => ({ x: p.x, y: p.yUnique }))

    const frameLine = buildSmoothLine(frameCoords)
    const frameArea = buildSmoothArea(frameCoords, baselineY)
    const uniqueLine = buildSmoothLine(uniqueCoords)
    const uniqueArea = buildSmoothArea(uniqueCoords, baselineY)

    const uniqueYTicks = [0, 1, 2, 3].map((i) => ({
      value: i * step,
      y: yFor(i * step),
    }))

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

    const barWidth = Math.max(6, Math.min(22, (innerW / Math.max(points.length, 1)) * 0.36))

    return {
      points,
      frameLine,
      frameArea,
      uniqueLine,
      uniqueArea,
      yTicks: uniqueYTicks,
      xTicks,
      innerW,
      innerH,
      baselineY,
      barWidth,
    }
  }, [timeline])

  const hovered = hoveredIdx !== null && chart ? chart.points[hoveredIdx] ?? null : null
  const tooltipLeftPct = hovered ? Math.min(82, Math.max(18, (hovered.x / CHART_WIDTH) * 100)) : 50

  return (
    <section className="panel-frame overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2.5">
        <div>
          <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
            Detections over time
          </h2>
          <p className="mt-0.5 text-[11px] text-[#5A6672]">
            Per-second frame detections compared with newly tracked unique objects.
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono text-[10.5px] text-[#8E9AA6] tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-[1px] bg-[#C6F135]" />
            Frame detections
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-[1px] bg-[#5EC8D8]" />
            New unique tracks
          </span>
          {chart && (
            <span className="hidden text-[#5A6672] sm:inline">
              {chart.points.length}s window
            </span>
          )}
        </div>
      </div>

      {!chart ? (
        <div className="flex h-[180px] items-center justify-center px-4 text-[12px] text-[#5A6672]">
          No timeline data recorded for this inspection.
        </div>
      ) : (
        <div className="relative px-3 pt-2 pb-3 sm:px-4">
          <AnimatePresence>
            {hovered && (
              <motion.div
                key="chart-readout"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 2 }}
                transition={{ duration: 0.12, ease: EASE_OUT_EXPO }}
                style={{ left: `${tooltipLeftPct}%` }}
                className="glass-dock pointer-events-none absolute top-2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-[5px] border border-white/[0.14] px-2.5 py-1 font-mono text-[10.5px] whitespace-nowrap shadow-xl tabular-nums"
              >
                <span className="text-[#8E9AA6]">t={formatTimestamp(hovered.time_second)}</span>
                <span className="inline-flex items-center gap-1 text-[#C6F135]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#C6F135]" />
                  {formatInteger(hovered.frame_detections)} frame
                </span>
                <span className="inline-flex items-center gap-1 text-[#5EC8D8]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#5EC8D8]" />
                  {formatInteger(hovered.unique_new_tracks)} unique
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-auto w-full select-none"
            role="img"
            aria-label="Detections and new unique tracks over time"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="pavesight-lime-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C6F135" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#C6F135" stopOpacity="0.00" />
              </linearGradient>
              <linearGradient id="pavesight-cyan-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5EC8D8" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#5EC8D8" stopOpacity="0.00" />
              </linearGradient>
            </defs>

            {/* Razor-thin horizontal gridlines */}
            {chart.yTicks.map((tick) => (
              <g key={tick.value}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y1={tick.y}
                  y2={tick.y}
                  stroke={tick.value === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)'}
                  strokeWidth="1"
                  strokeDasharray={tick.value === 0 ? undefined : '2 4'}
                />
                <text
                  x={PAD_LEFT - 10}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  fill="#5A6672"
                  fontSize="10"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  {tick.value}
                </text>
              </g>
            ))}

            {/* Frame detections smooth area + line */}
            {chart.frameArea && <path d={chart.frameArea} fill="url(#pavesight-lime-area)" />}
            {chart.points.length > 1 ? (
              <path
                d={chart.frameLine}
                fill="none"
                stroke="#C6F135"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <rect
                x={chart.points[0].x - chart.barWidth - 2}
                y={chart.points[0].yFrame}
                width={chart.barWidth}
                height={Math.max(0, chart.baselineY - chart.points[0].yFrame)}
                fill="#C6F135"
                fillOpacity="0.8"
                rx="1.5"
              />
            )}

            {/* Unique new tracks smooth area + line */}
            {chart.uniqueArea && <path d={chart.uniqueArea} fill="url(#pavesight-cyan-area)" />}
            {chart.points.length > 1 ? (
              <path
                d={chart.uniqueLine}
                fill="none"
                stroke="#5EC8D8"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <rect
                x={chart.points[0].x + 2}
                y={chart.points[0].yUnique}
                width={chart.barWidth}
                height={Math.max(0, chart.baselineY - chart.points[0].yUnique)}
                fill="#5EC8D8"
                fillOpacity="0.8"
                rx="1.5"
              />
            )}

            {/* Active hover crosshair & dual anchor points */}
            {hovered && (
              <g>
                <line
                  x1={hovered.x}
                  x2={hovered.x}
                  y1={PAD_TOP}
                  y2={chart.baselineY}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.yFrame}
                  r="4"
                  fill="#07090B"
                  stroke="#C6F135"
                  strokeWidth="2"
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.yUnique}
                  r="3.5"
                  fill="#07090B"
                  stroke="#5EC8D8"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* X axis labels */}
            {chart.xTicks.map((tick, idx) => (
              <text
                key={`x-${tick.time_second}`}
                x={tick.x}
                y={CHART_HEIGHT - 8}
                textAnchor={
                  chart.xTicks.length === 1
                    ? 'middle'
                    : idx === 0
                      ? 'start'
                      : idx === chart.xTicks.length - 1
                        ? 'end'
                        : 'middle'
                }
                fill="#7C8894"
                fontSize="10"
                fontFamily="'JetBrains Mono', monospace"
              >
                {formatTimestamp(tick.time_second)}
              </text>
            ))}

            {/* Invisible hover hit bands */}
            {chart.points.map((p, idx) => {
              const prevX = idx > 0 ? chart.points[idx - 1].x : PAD_LEFT
              const nextX =
                idx < chart.points.length - 1 ? chart.points[idx + 1].x : CHART_WIDTH - PAD_RIGHT
              const left = idx === 0 ? PAD_LEFT : (prevX + p.x) / 2
              const right =
                idx === chart.points.length - 1 ? CHART_WIDTH - PAD_RIGHT : (p.x + nextX) / 2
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
