import type { DashboardSummaryResponse } from '../types'
import { formatFps, formatInteger } from '../utils/format'

interface MetricStripProps {
  summary: DashboardSummaryResponse | null
  activeProcessing: boolean
}

export function MetricStrip({ summary, activeProcessing }: MetricStripProps) {
  const totalInspections = summary?.total_inspections ?? 0
  const frameDetections = summary?.total_frame_detections ?? 0
  const uniqueTracked = summary?.unique_tracked_objects ?? 0
  const processingFps = summary?.current_processing_fps ?? 0

  const metrics = [
    {
      label: 'Total inspections',
      value: summary ? formatInteger(totalInspections) : '—',
      hint: totalInspections === 1 ? 'recorded run' : 'recorded runs',
      accent: false,
    },
    {
      label: 'Frame detections',
      value: summary ? formatInteger(frameDetections) : '—',
      hint: 'all sampled frames',
      accent: false,
    },
    {
      label: 'Unique tracked objects',
      value: summary ? formatInteger(uniqueTracked) : '—',
      hint: 'deduplicated track IDs',
      accent: true,
    },
    {
      label: 'Processing FPS',
      value: summary ? formatFps(processingFps) : '—',
      hint: activeProcessing ? 'live throughput' : 'latest run FPS',
      unit: 'fps',
      accent: false,
    },
  ]

  return (
    <section
      aria-label="Inspection telemetry summary"
      className="panel-frame grid grid-cols-2 divide-y divide-[#273038] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
    >
      {metrics.map((metric, index) => (
        <div
          key={metric.label}
          className={`flex flex-col justify-between px-4 py-3.5 sm:px-5 ${
            index % 2 === 1 ? 'border-l border-[#273038] sm:border-l-0' : ''
          }`}
        >
          <span className="text-[12px] font-medium text-[#97A3AE]">{metric.label}</span>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-[22px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[24px] ${
                metric.accent ? 'text-[#4CB5C3]' : 'text-[#E8EDF2]'
              }`}
            >
              {metric.value}
            </span>
            {metric.unit && summary && (
              <span className="font-mono text-[11px] text-[#697682]">{metric.unit}</span>
            )}
          </div>
          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#697682]">
            {metric.label === 'Processing FPS' && activeProcessing && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#C6F135] animate-pulse" />
            )}
            {metric.hint}
          </span>
        </div>
      ))}
    </section>
  )
}
