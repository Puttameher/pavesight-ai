import type { DashboardSummaryResponse } from '../types'
import { formatFps, formatInteger } from '../utils/format'
import { AnimatedNumber } from '../utils/motion'

interface MetricStripProps {
  summary: DashboardSummaryResponse | null
  activeProcessing: boolean
}

interface MetricCell {
  label: string
  title: string
  rawValue: number
  format: (v: number) => string
  badge: string
  accent?: 'cyan' | 'lime'
  liveDot?: boolean
}

export function MetricStrip({ summary, activeProcessing }: MetricStripProps) {
  const totalInspections = summary?.total_inspections ?? 0
  const frameDetections = summary?.total_frame_detections ?? 0
  const uniqueTracked = summary?.unique_tracked_objects ?? 0
  const processingFps = summary?.current_processing_fps ?? 0

  const metrics: MetricCell[] = [
    {
      label: 'Inspections',
      title: 'Total recorded inspections',
      rawValue: totalInspections,
      format: formatInteger,
      badge: totalInspections === 1 ? 'RUN' : 'RUNS',
    },
    {
      label: 'Detections',
      title: 'Total frame detections across sampled frames',
      rawValue: frameDetections,
      format: formatInteger,
      badge: 'FRAMES',
    },
    {
      label: 'Unique IDs',
      title: 'Deduplicated unique tracked objects',
      rawValue: uniqueTracked,
      format: formatInteger,
      badge: 'TRACKED',
      accent: 'cyan',
    },
    {
      label: 'Proc FPS',
      title: activeProcessing ? 'Live processing throughput (FPS)' : 'Latest run processing FPS',
      rawValue: processingFps,
      format: formatFps,
      badge: activeProcessing ? 'LIVE' : 'FPS',
      accent: activeProcessing ? 'lime' : undefined,
      liveDot: activeProcessing,
    },
  ]

  const cellDivider = (index: number): string => {
    if (index === 0) return 'border-b border-r border-white/[0.07] lg:border-b-0'
    if (index === 1) return 'border-b border-white/[0.07] lg:border-b-0 lg:border-r'
    if (index === 2) return 'border-r border-white/[0.07]'
    return ''
  }

  return (
    <section
      aria-label="Inspection telemetry summary"
      className="panel-frame grid overflow-hidden grid-cols-2 lg:grid-cols-4"
    >
      {metrics.map((metric, index) => {
        const valueColor =
          metric.accent === 'cyan'
            ? 'text-[#5EC8D8]'
            : metric.accent === 'lime'
              ? 'text-[#C6F135]'
              : 'text-[#EEF2F6]'

        const badgeStyles = metric.liveDot
          ? 'border-[#C6F135]/30 bg-[#C6F135]/10 text-[#C6F135]'
          : metric.accent === 'cyan'
            ? 'border-[#5EC8D8]/25 bg-[#5EC8D8]/8 text-[#5EC8D8]'
            : 'border-white/[0.07] bg-white/[0.03] text-[#5A6672]'

        return (
          <div
            key={metric.label}
            title={metric.title}
            className={`flex flex-col justify-center gap-1 px-3.5 py-2.5 lg:h-12 lg:flex-row lg:items-center lg:justify-between lg:gap-2.5 lg:px-4 lg:py-0 ${cellDivider(index)}`}
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[#5A6672] uppercase whitespace-nowrap">
              {metric.liveDot && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C6F135] shadow-[0_0_6px_rgba(198,241,53,0.75)] animate-pulse" />
              )}
              {metric.label}
            </span>

            <div className="flex shrink-0 items-center gap-2">
              {summary ? (
                <AnimatedNumber
                  value={metric.rawValue}
                  format={metric.format}
                  className={`font-mono text-[20px] leading-none font-semibold tracking-[-0.025em] lg:text-[21px] ${valueColor}`}
                />
              ) : (
                <span className="font-mono text-[20px] leading-none font-semibold text-[#5A6672] tabular-nums lg:text-[21px]">
                  —
                </span>
              )}
              <span
                className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-medium tracking-[0.07em] uppercase whitespace-nowrap ${badgeStyles}`}
              >
                {metric.badge}
              </span>
            </div>
          </div>
        )
      })}
    </section>
  )
}
