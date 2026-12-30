import { CheckCircle2, Cpu, Gauge, ShieldCheck } from 'lucide-react'
import { EmergingModelsDeck } from '../components/EmergingModelsDeck'
import { ModelStatusBadge } from '../components/StatusBadge'
import type { HealthResponse } from '../types'
import { getClassColor } from '../utils/format'
import { DAMAGE_TAXONOMY_INFO } from '../utils/modelsCatalog'

interface ModelStatusPageProps {
  health: HealthResponse | null
  apiOffline: boolean
  preferredTracker: string
  onTrackerChange: (tracker: string) => void
  onReloadModel?: () => Promise<void>
}

export function ModelStatusPage({
  health,
  apiOffline,
  preferredTracker,
  onTrackerChange,
}: ModelStatusPageProps) {
  const model = health?.model ?? null

  const computeTier = model
    ? model.cuda_available
      ? 'GPU Accelerated'
      : 'Standard CPU'
    : '—'

  const trackerLabel =
    preferredTracker === 'botsort_drone.yaml'
      ? 'BoT-SORT Drone'
      : preferredTracker === 'bytetrack.yaml'
        ? 'ByteTrack'
        : 'BoT-SORT (Standard)'

  return (
    <div>
      {/* Full-bleed Cobalt Header */}
      <section className="ps-cobalt-band">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-end justify-between gap-4 px-4 py-8 sm:px-6 sm:py-10">
          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-white/75 uppercase">
              // Vision Engine &amp; Modes
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <h1 className="display-title text-[40px] text-white sm:text-[52px]">
                Models &amp; Capabilities
              </h1>
              {model && (
                <span className="rounded-[2px] border border-white/40 bg-white/12 px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.07em] text-white uppercase">
                  {model.status === 'loaded'
                    ? 'Engine Ready'
                    : apiOffline
                      ? 'Offline'
                      : 'Unavailable'}
                </span>
              )}
            </div>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/80">
              Compare detection and tracking modes, review supported pavement defect classes, and
              choose the best tracker for your video footage.
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        {/* Interactive Emerging Stack Specimen Lab */}
        <EmergingModelsDeck
          model={model}
          activeTracker={preferredTracker}
          onSelectTracker={onTrackerChange}
          variant="sheet"
        />

        {/* Public Engine Summary (zero internal file paths, server versions, or setup scripts) */}
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="panel-sheet overflow-hidden lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-[var(--ps-cobalt-ink)]" />
                <h2 className="font-display text-[18px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                  Engine Availability
                </h2>
              </div>
              {model && <ModelStatusBadge status={model.status} />}
            </div>

            {apiOffline ? (
              <div className="px-4 py-10 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                Analysis service is temporarily unavailable. Check back shortly.
              </div>
            ) : !model ? (
              <div className="px-4 py-10 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                Checking engine availability...
              </div>
            ) : (
              <dl className="text-[12px]">
                {[
                  {
                    label: 'Status',
                    value: model.status === 'loaded' ? 'Ready for inspections' : 'Unavailable',
                  },
                  { label: 'Compute mode', value: computeTier },
                  { label: 'Active tracker', value: trackerLabel },
                  {
                    label: 'Default confidence',
                    value: `${Math.round(model.confidence_threshold * 100)}% threshold`,
                  },
                  {
                    label: 'Sample rate',
                    value: `${model.frame_sample_fps} fps`,
                  },
                  {
                    label: 'Upload limit',
                    value: health ? `${health.storage.max_upload_mb} MB` : '—',
                  },
                  {
                    label: 'Accepted formats',
                    value: health
                      ? health.storage.allowed_extensions.map((e) => e.replace('.', '').toUpperCase()).join(', ')
                      : 'MP4, MOV, AVI',
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="rule-dotted flex items-center justify-between gap-4 px-4 py-2.5 last:border-b-0"
                  >
                    <dt className="font-mono text-[10px] tracking-[0.07em] text-[var(--ps-ink-muted)] uppercase">
                      {row.label}
                    </dt>
                    <dd className="font-mono text-[11.5px] font-medium text-[var(--ps-ink)] tabular-nums">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          {/* User-friendly Supported Damage Classes guide */}
          <section className="panel-sheet overflow-hidden lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--ps-rule)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--ps-cobalt-ink)]" />
                <h2 className="font-display text-[18px] font-medium tracking-[-0.01em] text-[var(--ps-ink)] uppercase">
                  Detectable Road Defects
                </h2>
              </div>
              <span className="font-mono text-[9.5px] tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                RDD2022 Taxonomy
              </span>
            </div>

            <div className="grid gap-px bg-[var(--ps-rule)] sm:grid-cols-2">
              {DAMAGE_TAXONOMY_INFO.map((item) => (
                <div key={item.code} className="bg-[var(--ps-surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-[1px]"
                        style={{ backgroundColor: getClassColor(item.code) }}
                      />
                      <span className="font-mono text-[11px] font-semibold text-[var(--ps-cobalt-ink)]">
                        {item.code}
                      </span>
                    </div>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ps-ok)]" />
                  </div>
                  <h3 className="mt-2 text-[13.5px] font-semibold text-[var(--ps-ink)]">
                    {item.name}
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-[var(--ps-ink-secondary)]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2.5 border-t border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-4 py-3 text-[11.5px] text-[var(--ps-ink-secondary)]">
              <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
              <p className="leading-relaxed">
                For moving drone footage, select <strong className="text-[var(--ps-ink)]">BoT-SORT Drone</strong> to reduce duplicate defect counts during camera pans. For fixed or smooth dashcam recordings, <strong className="text-[var(--ps-ink)]">ByteTrack</strong> maximizes processing speed.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
