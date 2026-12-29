import { Download, FileJson, FileSpreadsheet, Radio, Upload } from 'lucide-react'
import {
  getAnnotatedVideoUrl,
  getCsvReportUrl,
  getJsonReportUrl,
} from '../api/client'
import type { InspectionSummary } from '../types'
import { formatDuration, formatInteger, formatShortDate } from '../utils/format'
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
      <div className="flex items-center justify-between gap-3 border-b border-[#273038] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[13px] font-semibold text-[#E8EDF2]">{title}</h2>
          <span className="rounded-[3px] border border-[#273038] bg-[#1B2228] px-1.5 py-0.5 font-mono text-[10.5px] text-[#97A3AE] tabular-nums">
            {inspections.length}
          </span>
        </div>
        {onViewAll && inspections.length > 0 && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-[12px] font-medium text-[#4CB5C3] transition-colors hover:text-[#E8EDF2]"
          >
            View all
          </button>
        )}
      </div>

      {inspections.length === 0 ? (
        <div className="px-4 py-10 text-center text-[12.5px] text-[#697682]">{emptyMessage}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#273038] bg-[#0E1114]/45 text-[11px] font-medium text-[#97A3AE]">
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Duration</th>
                <th className="px-4 py-2.5 font-medium text-right">Unique detections</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#273038]">
              {inspections.map((item) => {
                const isSelected = selectedId === item.id
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectPreview?.(item.id)}
                    className={`transition-colors ${
                      onSelectPreview ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-[#1B2228]'
                        : 'hover:bg-[#1B2228]/60'
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[#97A3AE] tabular-nums whitespace-nowrap">
                      {formatShortDate(item.started_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        {item.source_type === 'rtsp' ? (
                          <Radio className="h-3.5 w-3.5 shrink-0 text-[#4CB5C3]" />
                        ) : (
                          <Upload className="h-3.5 w-3.5 shrink-0 text-[#97A3AE]" />
                        )}
                        <div className="min-w-0">
                          <div className="max-w-[260px] truncate font-medium text-[#E8EDF2]">
                            {item.source_name}
                          </div>
                          <div className="font-mono text-[10.5px] text-[#697682]">
                            {item.source_type === 'rtsp' ? 'RTSP stream' : 'Video upload'} ·{' '}
                            {item.id.slice(0, 8)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <InspectionStatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11.5px] text-[#E8EDF2] tabular-nums whitespace-nowrap">
                      {formatDuration(item.duration_seconds)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="text-[12.5px] font-semibold text-[#E8EDF2]">
                        {formatInteger(item.unique_tracked_objects)}
                      </span>
                      <span className="ml-1.5 text-[10.5px] text-[#697682]">
                        ({formatInteger(item.total_frame_detections)} frame)
                      </span>
                    </td>
                    <td
                      className="px-4 py-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <a
                          href={getCsvReportUrl(item.id)}
                          title="Download CSV report"
                          aria-label={`Download CSV report for ${item.source_name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-[#273038] bg-[#151A1F] text-[#97A3AE] transition-colors hover:border-[#37444F] hover:text-[#E8EDF2]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={getJsonReportUrl(item.id)}
                          title="Download JSON report"
                          aria-label={`Download JSON report for ${item.source_name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-[#273038] bg-[#151A1F] text-[#97A3AE] transition-colors hover:border-[#37444F] hover:text-[#E8EDF2]"
                        >
                          <FileJson className="h-3.5 w-3.5" />
                        </a>
                        {item.annotated_video_available && (
                          <a
                            href={getAnnotatedVideoUrl(item.id)}
                            title="Download annotated MP4"
                            aria-label={`Download annotated MP4 for ${item.source_name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-[#273038] bg-[#151A1F] text-[#97A3AE] transition-colors hover:border-[#37444F] hover:text-[#E8EDF2]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenReport(item.id)}
                          className="ml-1 inline-flex h-7 items-center rounded-[4px] border border-[#37444F] bg-[#1B2228] px-2.5 text-[11.5px] font-medium text-[#E8EDF2] transition-colors hover:border-[#C6F135] hover:text-[#C6F135]"
                        >
                          Open report
                        </button>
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
