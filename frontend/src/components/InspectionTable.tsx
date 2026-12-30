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
    <section className="panel-sheet overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--ps-rule)] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[10px] font-medium tracking-[0.1em] text-[var(--ps-cobalt-ink)] uppercase">
            // Archive
          </span>
          <h2 className="font-display text-[17px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
            {title}
          </h2>
          <span className="tag-boxed py-px px-1.5 tabular-nums text-[var(--ps-ink-secondary)]">
            <AnimatedNumber value={inspections.length} format={formatInteger} />
          </span>
        </div>
        {onViewAll && inspections.length > 0 && (
          <button
            type="button"
            onClick={onViewAll}
            className="font-mono text-[10.5px] font-medium tracking-[0.07em] text-[var(--ps-cobalt-ink)] uppercase hover:underline hover:underline-offset-4"
          >
            View all →
          </button>
        )}
      </div>

      {inspections.length === 0 ? (
        <div className="px-4 py-12 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
          {emptyMessage}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] font-mono text-[9.5px] font-medium tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                <th className="py-2 pr-3 pl-4 font-medium">Timestamp</th>
                <th className="px-3 py-2 font-medium">Source</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Duration</th>
                <th className="px-3 py-2 text-right font-medium">Issues Found</th>
                <th className="py-2 pr-4 pl-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {inspections.map((item) => {
                const isSelected = selectedId === item.id
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectPreview?.(item.id)}
                    className={`rule-dotted h-11 transition-colors last:border-b-0 ${
                      onSelectPreview ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-[var(--ps-cobalt-wash)]'
                        : 'hover:bg-[var(--ps-cobalt-wash)]'
                    }`}
                  >
                    <td className="relative py-2 pr-3 pl-4 font-mono text-[11px] whitespace-nowrap text-[var(--ps-ink-secondary)] tabular-nums">
                      {isSelected && (
                        <motion.span
                          layoutId="archive-selected-bar"
                          transition={SPRING_CRISP}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bottom-0 left-0 w-[3px] bg-[var(--ps-cobalt)]"
                        />
                      )}
                      {formatShortDate(item.started_at)}
                    </td>

                    <td className="px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {item.source_type === 'rtsp' ? (
                          <Radio className="h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
                        ) : (
                          <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--ps-ink-muted)]" />
                        )}
                        <span className="max-w-[260px] truncate text-[12.5px] font-medium text-[var(--ps-ink)]">
                          {item.source_name}
                        </span>
                        <span className="hidden shrink-0 rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-1.5 py-px font-mono text-[9.5px] text-[var(--ps-ink-muted)] sm:inline">
                          {item.source_type === 'rtsp' ? 'RTSP' : 'VIDEO'}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      <InspectionStatusBadge status={item.status} />
                    </td>

                    <td className="px-3 py-2 text-right font-mono text-[11px] whitespace-nowrap text-[var(--ps-ink-secondary)] tabular-nums">
                      {formatDuration(item.duration_seconds)}
                    </td>

                    <td
                      className="px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums"
                      title={`${formatInteger(item.unique_tracked_objects)} unique tracked objects (${formatInteger(item.total_frame_detections)} total detections across frames)`}
                    >
                      <span className="text-[12.5px] font-semibold text-[var(--ps-cobalt-ink)]">
                        {item.unique_tracked_objects > 0
                          ? formatInteger(item.unique_tracked_objects)
                          : formatInteger(item.total_frame_detections)}
                      </span>
                      <span className="ml-1 text-[10px] text-[var(--ps-ink-muted)]">
                        {item.unique_tracked_objects > 0 ? 'tracked' : 'boxes'}
                      </span>
                    </td>

                    <td
                      className="py-2 pr-4 pl-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1">
                        <a
                          href={getCsvReportUrl(item.id)}
                          title="Download CSV report"
                          aria-label={`Download CSV report for ${item.source_name}`}
                          className="ps-row-action inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] text-[var(--ps-ink-secondary)] hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={getJsonReportUrl(item.id)}
                          title="Download JSON report"
                          aria-label={`Download JSON report for ${item.source_name}`}
                          className="ps-row-action inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] text-[var(--ps-ink-secondary)] hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]"
                        >
                          <FileJson className="h-3.5 w-3.5" />
                        </a>
                        {item.annotated_video_available && (
                          <a
                            href={getAnnotatedVideoUrl(item.id, true)}
                            title="Download annotated MP4"
                            aria-label={`Download annotated MP4 for ${item.source_name}`}
                            className="ps-row-action inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] text-[var(--ps-ink-secondary)] hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => onOpenReport(item.id)}
                          className="btn-outline-editorial ml-1 h-7 px-2.5 font-mono text-[10px] tracking-[0.06em] uppercase"
                        >
                          Report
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
