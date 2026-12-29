import type { InspectionStatus, ModelHealthState } from '../types'
import { getInspectionStatusLabel, getModelStatusLabel } from '../utils/format'

interface InspectionStatusBadgeProps {
  status: InspectionStatus
}

const INSPECTION_STYLES: Record<
  InspectionStatus,
  { dot: string; text: string; bg: string; border: string; pulse?: boolean }
> = {
  queued: {
    dot: 'bg-[#E5B84B]',
    text: 'text-[#E5B84B]',
    bg: 'bg-[#E5B84B]/10',
    border: 'border-[#E5B84B]/25',
    pulse: true,
  },
  processing: {
    dot: 'bg-[#C6F135]',
    text: 'text-[#C6F135]',
    bg: 'bg-[#C6F135]/10',
    border: 'border-[#C6F135]/30',
    pulse: true,
  },
  completed: {
    dot: 'bg-[#6BD484]',
    text: 'text-[#6BD484]',
    bg: 'bg-[#6BD484]/10',
    border: 'border-[#6BD484]/25',
  },
  stopped: {
    dot: 'bg-[#97A3AE]',
    text: 'text-[#97A3AE]',
    bg: 'bg-[#97A3AE]/10',
    border: 'border-[#37444F]',
  },
  failed: {
    dot: 'bg-[#E05252]',
    text: 'text-[#E05252]',
    bg: 'bg-[#E05252]/10',
    border: 'border-[#E05252]/30',
  },
}

export function InspectionStatusBadge({ status }: InspectionStatusBadgeProps) {
  const style = INSPECTION_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${style.bg} ${style.border} ${style.text}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dot} ${style.pulse ? 'animate-pulse' : ''}`}
      />
      {getInspectionStatusLabel(status)}
    </span>
  )
}

interface ModelStatusBadgeProps {
  status: ModelHealthState
  label?: string
}

const MODEL_STYLES: Record<
  ModelHealthState,
  { dot: string; text: string; bg: string; border: string }
> = {
  loaded: {
    dot: 'bg-[#6BD484]',
    text: 'text-[#6BD484]',
    bg: 'bg-[#6BD484]/10',
    border: 'border-[#6BD484]/25',
  },
  not_configured: {
    dot: 'bg-[#E5B84B]',
    text: 'text-[#E5B84B]',
    bg: 'bg-[#E5B84B]/10',
    border: 'border-[#E5B84B]/25',
  },
  unsupported_classes: {
    dot: 'bg-[#E6834D]',
    text: 'text-[#E6834D]',
    bg: 'bg-[#E6834D]/10',
    border: 'border-[#E6834D]/30',
  },
  error: {
    dot: 'bg-[#E05252]',
    text: 'text-[#E05252]',
    bg: 'bg-[#E05252]/10',
    border: 'border-[#E05252]/30',
  },
}

export function ModelStatusBadge({ status, label }: ModelStatusBadgeProps) {
  const style = MODEL_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${style.bg} ${style.border} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {label ?? getModelStatusLabel(status)}
    </span>
  )
}
