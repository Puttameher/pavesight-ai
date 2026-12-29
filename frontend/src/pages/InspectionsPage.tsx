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
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-[#EEF2F6]">
              Inspections
            </h1>
            <span className="inline-flex items-center gap-1 rounded-[4px] border border-white/[0.07] bg-[#13181E] px-2 py-0.5 font-mono text-[11px] text-[#8E9AA6] tabular-nums">
              <AnimatedNumber value={filtered.length} format={formatInteger} />
              <span className="text-[#5A6672]">/</span>
              <AnimatedNumber value={inspections.length} format={formatInteger} />
            </span>
          </div>
          <p className="mt-0.5 text-[12px] text-[#8E9AA6]">
            Browse, filter, and download reports for all recorded road damage inspections.
          </p>
        </div>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.09em] text-[#5A6672]">
          Operational archive
        </span>
      </div>

      {/* Filter toolbar */}
      <div className="panel-frame flex flex-col gap-2 p-2.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5A6672]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, stream, checkpoint, or inspection ID..."
            aria-label="Search inspections"
            className="h-8 w-full rounded-[4px] border border-white/[0.07] bg-[#07090B] pr-3 pl-8 text-[12px] text-[#EEF2F6] placeholder-[#5A6672] transition-colors focus:border-[#C6F135]/70 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | InspectionStatus)}
            aria-label="Filter by status"
            className="h-8 rounded-[4px] border border-white/[0.07] bg-[#07090B] px-2.5 text-[11.5px] text-[#EEF2F6] transition-colors focus:border-[#C6F135]/70 focus:outline-none"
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
            className="h-8 rounded-[4px] border border-white/[0.07] bg-[#07090B] px-2.5 text-[11.5px] text-[#EEF2F6] transition-colors focus:border-[#C6F135]/70 focus:outline-none"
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
              className="inline-flex h-8 items-center gap-1 rounded-[4px] border border-white/[0.14] bg-[#13181E] px-2.5 text-[11.5px] text-[#8E9AA6] transition-colors hover:bg-[#192028] hover:text-[#EEF2F6]"
            >
              <X className="h-3 w-3" />
              Clear
            </motion.button>
          )}
        </div>
      </div>

      {loading && inspections.length === 0 ? (
        <div className="panel-frame px-4 py-12 text-center font-mono text-[11.5px] text-[#5A6672]">
          Loading inspection archive...
        </div>
      ) : (
        <InspectionTable
          inspections={filtered}
          title="Inspection archive"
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
