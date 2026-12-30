import { CheckCircle2 } from 'lucide-react'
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
    dot: 'bg-[var(--ps-warn)]',
    text: 'text-[var(--ps-warn)]',
    bg: 'bg-[var(--ps-warn-bg)]',
    border: 'border-[var(--ps-warn)]/40',
    pulse: true,
  },
  processing: {
    dot: 'bg-[var(--ps-cobalt-ink)]',
    text: 'text-[var(--ps-cobalt-ink)]',
    bg: 'bg-[var(--ps-info-bg)]',
    border: 'border-[var(--ps-rule-cobalt)]',
    pulse: true,
  },
  completed: {
    dot: 'bg-[var(--ps-ok)]',
    text: 'text-[var(--ps-ok)]',
    bg: 'bg-[var(--ps-ok-bg)]',
    border: 'border-[var(--ps-ok)]/45',
  },
  stopped: {
    dot: 'bg-[var(--ps-ink-muted)]',
    text: 'text-[var(--ps-ink-secondary)]',
    bg: 'bg-[var(--ps-surface-alt)]',
    border: 'border-[var(--ps-rule-strong)]',
  },
  failed: {
    dot: 'bg-[var(--ps-err)]',
    text: 'text-[var(--ps-err)]',
    bg: 'bg-[var(--ps-err-bg)]',
    border: 'border-[var(--ps-err)]/40',
  },
}

export function InspectionStatusBadge({ status }: InspectionStatusBadgeProps) {
  const style = INSPECTION_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.07em] uppercase whitespace-nowrap ${style.bg} ${style.border} ${style.text}`}
    >
      {status === 'completed' ? (
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-[1px] ${style.dot} ${style.pulse ? 'animate-pulse' : ''}`}
        />
      )}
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
    dot: 'bg-[var(--ps-ok)]',
    text: 'text-[var(--ps-ok)]',
    bg: 'bg-[var(--ps-ok-bg)]',
    border: 'border-[var(--ps-ok)]/35',
  },
  not_configured: {
    dot: 'bg-[var(--ps-warn)]',
    text: 'text-[var(--ps-warn)]',
    bg: 'bg-[var(--ps-warn-bg)]',
    border: 'border-[var(--ps-warn)]/35',
  },
  unsupported_classes: {
    dot: 'bg-[var(--ps-d20)]',
    text: 'text-[var(--ps-d20)]',
    bg: 'bg-[var(--ps-surface-alt)]',
    border: 'border-[var(--ps-d20)]/40',
  },
  error: {
    dot: 'bg-[var(--ps-err)]',
    text: 'text-[var(--ps-err)]',
    bg: 'bg-[var(--ps-err-bg)]',
    border: 'border-[var(--ps-err)]/35',
  },
}

export function ModelStatusBadge({ status, label }: ModelStatusBadgeProps) {
  const style = MODEL_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.07em] uppercase whitespace-nowrap ${style.bg} ${style.border} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-[1px] ${style.dot}`} />
      {label ?? getModelStatusLabel(status)}
    </span>
  )
}
