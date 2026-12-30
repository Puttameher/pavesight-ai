import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Search, X } from 'lucide-react'
import { InspectionTable } from '../components/InspectionTable'
import type { InspectionStatus, InspectionSummary, SourceType } from '../types'
import { formatInteger } from '../utils/format'
import { AnimatedNumber } from '../utils/motion'

interface InspectionsPageProps {
  inspections: InspectionSummary[]
  loading: boolean
  onOpenReport: (id: string) => void
}

const STATUS_FILTERS: Array<{ value: '' | InspectionStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'processing', label: 'Processing' },
  { value: 'queued', label: 'Queued' },
  { value: 'completed', label: 'Completed' },
  { value: 'stopped', label: 'Stopped' },
  { value: 'failed', label: 'Failed' },
]

const SOURCE_FILTERS: Array<{ value: '' | SourceType; label: string }> = [
  { value: '', label: 'All sources' },
  { value: 'upload', label: 'Video upload' },
  { value: 'rtsp', label: 'RTSP stream' },
]

export function InspectionsPage({
  inspections,
  loading,
  onOpenReport,
}: InspectionsPageProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | InspectionStatus>('')
  const [sourceFilter, setSourceFilter] = useState<'' | SourceType>('')

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return inspections.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false
      if (sourceFilter && item.source_type !== sourceFilter) return false
      if (!query) return true
      return (
        item.source_name.toLowerCase().includes(query) ||
        item.id.toLowerCase().includes(query) ||
        (item.model_checkpoint ?? '').toLowerCase().includes(query)
      )
    })
  }, [inspections, search, statusFilter, sourceFilter])

  const hasFilters = Boolean(search.trim() || statusFilter || sourceFilter)

  return (
    <div className="mx-auto max-w-[1380px] space-y-4 px-4 pt-5 pb-4 sm:px-6 sm:pt-7">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ps-rule)] pb-4">
        <div>
          <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-[var(--ps-cobalt-ink)] uppercase">
            // Operational Archive
          </p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
            <h1 className="display-title text-[38px] text-[var(--ps-ink)] sm:text-[48px]">
              Inspections
            </h1>
            <span className="tag-boxed tabular-nums text-[var(--ps-ink-secondary)]">
              <AnimatedNumber value={filtered.length} format={formatInteger} />
              <span className="opacity-45">/</span>
              <AnimatedNumber value={inspections.length} format={formatInteger} />
            </span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-[var(--ps-ink-secondary)]">
            Browse, filter, and download CSV, JSON, and annotated MP4 reports for recorded runs.
          </p>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="panel-sheet flex flex-col gap-2 p-2.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ps-cobalt-ink)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, stream, checkpoint, or inspection ID..."
            aria-label="Search inspections"
            className="h-8.5 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] pr-3 pl-8 font-mono text-[11.5px] text-[var(--ps-ink)] placeholder-[var(--ps-ink-muted)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | InspectionStatus)}
            aria-label="Filter by status"
            className="h-8.5 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-2.5 font-mono text-[11px] text-[var(--ps-ink)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
          >
            {STATUS_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as '' | SourceType)}
            aria-label="Filter by source type"
            className="h-8.5 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-2.5 font-mono text-[11px] text-[var(--ps-ink)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
          >
            {SOURCE_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {hasFilters && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                setSearch('')
                setStatusFilter('')
                setSourceFilter('')
              }}
              className="btn-outline-editorial h-8.5 px-2.5 font-mono text-[10.5px] tracking-[0.06em] uppercase"
            >
              <X className="h-3 w-3" />
              Clear
            </motion.button>
          )}
        </div>
      </div>

      {loading && inspections.length === 0 ? (
        <div className="panel-sheet px-4 py-14 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
          Loading inspection archive...
        </div>
      ) : (
        <InspectionTable
          inspections={filtered}
          title="Recorded Runs"
          emptyMessage={
            hasFilters
              ? 'No inspections match the active filters.'
              : 'No inspections recorded yet. Use "New inspection" to upload footage or connect an RTSP camera.'
          }
          onOpenReport={onOpenReport}
        />
      )}
    </div>
  )
}
