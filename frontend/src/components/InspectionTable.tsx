import { motion } from 'framer-motion'
import { Download, FileJson, FileSpreadsheet, Radio, Upload } from 'lucide-react'
import {
  getAnnotatedVideoUrl,
  getCsvReportUrl,
  getJsonReportUrl,
} from '../api/client'
import type { InspectionSummary } from '../types'
import { formatDuration, formatInteger, formatShortDate } from '../utils/format'
import { AnimatedNumber, SPRING_CRISP } from '../utils/motion'
import { InspectionStatusBadge } from './StatusBadge'

interface InspectionTableProps {
  inspections: InspectionSummary[]
  selectedId?: string | null
  title?: string
  emptyMessage?: string
  onOpenReport: (id: string) => void
  onSelectPreview?: (id: string) => void
  onViewAll?: () => void
}

export function InspectionTable({
  inspections,
  selectedId,
  title = 'Recent inspection history',
  emptyMessage = 'No inspections recorded yet.',
  onOpenReport,
  onSelectPreview,
  onViewAll,
}: InspectionTableProps) {
  return (
    <section className="panel-frame overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#EEF2F6]">
            {title}
          </h2>
          <span className="inline-flex items-center rounded-[3px] border border-white/[0.07] bg-[#13181E] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#8E9AA6] tabular-nums">
            <AnimatedNumber value={inspections.length} format={formatInteger} />
          </span>
        </div>
        {onViewAll && inspections.length > 0 && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-[11.5px] font-medium text-[#5EC8D8] transition-colors hover:text-[#EEF2F6]"
          >
            View all
          </button>
        )}
      </div>

      {inspections.length === 0 ? (
        <div className="px-4 py-10 text-center text-[12px] text-[#5A6672]">{emptyMessage}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-white/[0.07] bg-[#07090B]/60 font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A6672]">
                <th className="py-2 pr-3 pl-4 font-medium">Timestamp</th>
                <th className="px-3 py-2 font-medium">Source</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Duration</th>
                <th className="px-3 py-2 text-right font-medium">Unique / Frame</th>
                <th className="py-2 pr-4 pl-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {inspections.map((item) => {
                const isSelected = selectedId === item.id
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectPreview?.(item.id)}
                    className={`group h-10 transition-colors ${
                      onSelectPreview ? 'cursor-pointer' : ''
                    } ${isSelected ? 'bg-white/[0.03]' : 'hover:bg-white/[0.02]'}`}
                  >
                    <td className="relative py-1.5 pr-3 pl-4 font-mono text-[11px] whitespace-nowrap text-[#8E9AA6] tabular-nums">
                      {isSelected && (
                        <motion.span
                          layoutId="archive-selected-bar"
                          transition={SPRING_CRISP}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#C6F135]"
                        />
                      )}
                      {formatShortDate(item.started_at)}
                    </td>

                    <td className="px-3 py-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        {item.source_type === 'rtsp' ? (
                          <Radio className="h-3.5 w-3.5 shrink-0 text-[#5EC8D8]" />
                        ) : (
                          <Upload className="h-3.5 w-3.5 shrink-0 text-[#5A6672]" />
                        )}
                        <span className="max-w-[260px] truncate text-[12px] font-medium text-[#EEF2F6]">
                          {item.source_name}
                        </span>
                        <span className="hidden shrink-0 rounded-[3px] border border-white/[0.07] bg-[#07090B]/70 px-1 py-px font-mono text-[9.5px] text-[#5A6672] sm:inline">
                          {item.source_type === 'rtsp' ? 'RTSP' : 'FILE'} · {item.id.slice(0, 6)}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-1.5 whitespace-nowrap">
                      <InspectionStatusBadge status={item.status} />
                    </td>

                    <td className="px-3 py-1.5 text-right font-mono text-[11px] whitespace-nowrap text-[#8E9AA6] tabular-nums">
                      {formatDuration(item.duration_seconds)}
                    </td>

                    <td
                      className="px-3 py-1.5 text-right font-mono whitespace-nowrap tabular-nums"
                      title={`${formatInteger(item.unique_tracked_objects)} unique tracked objects (${formatInteger(item.total_frame_detections)} frame detections)`}
                    >
                      <span className="text-[12px] font-semibold text-[#EEF2F6]">
                        {formatInteger(item.unique_tracked_objects)}
                      </span>
                      <span className="ml-1 text-[10.5px] text-[#5A6672]">
                        / {formatInteger(item.total_frame_detections)}
                      </span>
                    </td>

                    <td
                      className="py-1.5 pr-4 pl-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1">
                        <a
                          href={getCsvReportUrl(item.id)}
                          title="Download CSV report"
                          aria-label={`Download CSV report for ${item.source_name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/[0.07] bg-[#13181E] text-[#8E9AA6] opacity-60 transition-[color,background-color,border-color,opacity] group-hover:opacity-100 hover:border-white/[0.14] hover:bg-[#192028] hover:text-[#EEF2F6] focus-visible:opacity-100"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={getJsonReportUrl(item.id)}
                          title="Download JSON report"
                          aria-label={`Download JSON report for ${item.source_name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/[0.07] bg-[#13181E] text-[#8E9AA6] opacity-60 transition-[color,background-color,border-color,opacity] group-hover:opacity-100 hover:border-white/[0.14] hover:bg-[#192028] hover:text-[#EEF2F6] focus-visible:opacity-100"
                        >
                          <FileJson className="h-3.5 w-3.5" />
                        </a>
                        {item.annotated_video_available && (
                          <a
                            href={getAnnotatedVideoUrl(item.id)}
                            title="Download annotated MP4"
                            aria-label={`Download annotated MP4 for ${item.source_name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/[0.07] bg-[#13181E] text-[#8E9AA6] opacity-60 transition-[color,background-color,border-color,opacity] group-hover:opacity-100 hover:border-white/[0.14] hover:bg-[#192028] hover:text-[#EEF2F6] focus-visible:opacity-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => onOpenReport(item.id)}
                          className="ml-1 inline-flex h-7 items-center rounded-[4px] border border-white/[0.14] bg-[#192028] px-2.5 text-[11px] font-medium text-[#EEF2F6] transition-colors hover:border-[#C6F135]/70 hover:text-[#C6F135]"
                        >
                          Open report
                        </motion.button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
