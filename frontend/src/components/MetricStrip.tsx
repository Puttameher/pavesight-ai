import type { DashboardSummaryResponse } from '../types'
import { formatFps, formatInteger } from '../utils/format'
import { AnimatedNumber } from '../utils/motion'

interface MetricStripProps {
  summary: DashboardSummaryResponse | null
  activeProcessing: boolean
}

interface MetricCell {
  index: string
  label: string
  title: string
  rawValue: number
  format: (v: number) => string
  unit: string
  accent?: boolean
  liveDot?: boolean
}

export function MetricStrip({ summary, activeProcessing }: MetricStripProps) {
  const totalInspections = summary?.total_inspections ?? 0
  const frameDetections = summary?.total_frame_detections ?? 0
  const uniqueTracked = summary?.unique_tracked_objects ?? 0
  const processingFps = summary?.current_processing_fps ?? 0

  const metrics: MetricCell[] = [
    {
      index: '01',
      label: 'Inspections',
      title: 'Total recorded inspections',
      rawValue: totalInspections,
      format: formatInteger,
      unit: totalInspections === 1 ? 'RUN' : 'RUNS',
    },
    {
      index: '02',
      label: 'Frame Hits',
      title: 'Total frame detections across sampled frames',
      rawValue: frameDetections,
      format: formatInteger,
      unit: 'BOXES',
    },
    {
      index: '03',
      label: 'Unique IDs',
      title: 'Deduplicated unique tracked objects',
      rawValue: uniqueTracked,
      format: formatInteger,
      unit: 'TRACKED',
      accent: true,
    },
    {
      index: '04',
      label: 'Proc Throughput',
      title: activeProcessing ? 'Live processing throughput (FPS)' : 'Latest run processing FPS',
      rawValue: processingFps,
      format: formatFps,
      unit: activeProcessing ? 'LIVE FPS' : 'FPS',
      accent: activeProcessing,
      liveDot: activeProcessing,
    },
  ]

  return (
    <section
      aria-label="Inspection telemetry summary"
      className="panel-sheet grid grid-cols-2 lg:grid-cols-4"
    >
      {metrics.map((metric, idx) => {
        const dividerClasses =
          idx === 0
            ? 'border-r border-b border-[var(--ps-rule)] lg:border-b-0'
            : idx === 1
              ? 'border-b border-[var(--ps-rule)] lg:border-r lg:border-b-0'
              : idx === 2
                ? 'border-r border-[var(--ps-rule)]'
                : ''

        return (
          <div
            key={metric.label}
            title={metric.title}
            className={`group flex flex-col justify-between gap-2 px-4 py-3 transition-colors hover:bg-[var(--ps-cobalt-wash)] sm:px-5 ${dividerClasses}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                <span className="text-[var(--ps-cobalt-ink)]">{metric.index}</span>
                <span aria-hidden="true">/</span>
                <span>{metric.label}</span>
              </span>
              {metric.liveDot && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-[1px] bg-[var(--ps-cobalt)] animate-pulse"
                />
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2">
              {summary ? (
                <AnimatedNumber
                  value={metric.rawValue}
                  format={metric.format}
                  className={`font-display text-[32px] leading-none font-normal tracking-[-0.02em] sm:text-[36px] ${
                    metric.accent ? 'text-[var(--ps-cobalt-ink)]' : 'text-[var(--ps-ink)]'
                  }`}
                />
              ) : (
                <span className="font-display text-[32px] leading-none font-light text-[var(--ps-ink-muted)] tabular-nums sm:text-[36px]">
                  —
                </span>
              )}
              <span className="font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-ink-muted)] uppercase">
                {metric.unit}
              </span>
            </div>
          </div>
        )
      })}
    </section>
  )
}
