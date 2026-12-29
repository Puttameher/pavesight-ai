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
    dot: 'bg-[#E5B84B] shadow-[0_0_6px_rgba(229,184,75,0.65)]',
    text: 'text-[#E5B84B]',
    bg: 'bg-[#E5B84B]/10',
    border: 'border-[#E5B84B]/25',
    pulse: true,
  },
  processing: {
    dot: 'bg-[#C6F135] shadow-[0_0_6px_rgba(198,241,53,0.75)]',
    text: 'text-[#C6F135]',
    bg: 'bg-[#C6F135]/10',
    border: 'border-[#C6F135]/30',
    pulse: true,
  },
  completed: {
    dot: 'bg-[#5DD389]',
    text: 'text-[#5DD389]',
    bg: 'bg-[#5DD389]/10',
    border: 'border-[#5DD389]/25',
  },
  stopped: {
    dot: 'bg-[#8E9AA6]',
    text: 'text-[#8E9AA6]',
    bg: 'bg-white/[0.04]',
    border: 'border-white/[0.12]',
  },
  failed: {
    dot: 'bg-[#EB5757]',
    text: 'text-[#EB5757]',
    bg: 'bg-[#EB5757]/10',
    border: 'border-[#EB5757]/30',
  },
}

export function InspectionStatusBadge({ status }: InspectionStatusBadgeProps) {
  const style = INSPECTION_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.04em] uppercase whitespace-nowrap ${style.bg} ${style.border} ${style.text}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot} ${style.pulse ? 'animate-pulse' : ''}`}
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
    dot: 'bg-[#5DD389] shadow-[0_0_6px_rgba(93,211,137,0.55)]',
    text: 'text-[#5DD389]',
    bg: 'bg-[#5DD389]/10',
    border: 'border-[#5DD389]/25',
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
    dot: 'bg-[#EB5757]',
    text: 'text-[#EB5757]',
    bg: 'bg-[#EB5757]/10',
    border: 'border-[#EB5757]/30',
  },
}

export function ModelStatusBadge({ status, label }: ModelStatusBadgeProps) {
  const style = MODEL_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.04em] uppercase whitespace-nowrap ${style.bg} ${style.border} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
      {label ?? getModelStatusLabel(status)}
    </span>
  )
}
