import { useState, type MouseEvent } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion'
import { ArrowUpRight, Check, Copy, Crosshair } from 'lucide-react'
import type { ModelStatusResponse } from '../types'
import { EMERGING_MODELS, type EmergingModelSpec } from '../utils/modelsCatalog'
import { EASE_OUT_EXPO, SPRING_CRISP } from '../utils/motion'

interface EmergingModelsDeckProps {
  model: ModelStatusResponse | null
  activeTracker: string
  onSelectTracker: (tracker: string) => void
  onOpenModelLab?: () => void
  variant?: 'band' | 'sheet'
  initialSelectedId?: EmergingModelSpec['id']
}

function ModelVectorOverlay({ motif }: { motif: EmergingModelSpec['visualMotif'] }) {
  if (motif === 'planes') {
    return (
      <svg
        viewBox="0 0 400 300"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      >
        <rect x="86" y="198" width="90" height="44" fill="rgba(0,0,242,0.08)" stroke="#0000F2" strokeWidth="1.75" />
        <rect x="224" y="182" width="104" height="52" fill="rgba(0,0,242,0.08)" stroke="#0000F2" strokeWidth="1.75" />
        <rect x="132" y="54" width="66" height="32" fill="none" stroke="#0000F2" strokeWidth="1.4" strokeDasharray="4 3" />
        <text x="90" y="192" fill="#0000F2" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
          D00 · 0.91
        </text>
        <text x="228" y="176" fill="#0000F2" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
          D20 · 0.84
        </text>
      </svg>
    )
  }

  if (motif === 'flow') {
    return (
      <svg
        viewBox="0 0 400 300"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      >
        <path d="M52 192 Q196 112 346 168" fill="none" stroke="#0000F2" strokeWidth="2" className="ps-flow-line" />
        <path d="M68 122 Q204 68 336 116" fill="none" stroke="#0000F2" strokeWidth="1.4" className="ps-flow-line" />
        <circle cx="198" cy="145" r="5" fill="#F4F4F8" stroke="#0000F2" strokeWidth="2" />
        <text x="210" y="138" fill="#0000F2" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
          ID #07 · GMC
        </text>
      </svg>
    )
  }

  if (motif === 'trajectory') {
    return (
      <svg
        viewBox="0 0 400 300"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      >
        <polyline
          points="66,222 146,192 200,152 272,118 334,88"
          fill="none"
          stroke="#0000F2"
          strokeWidth="2"
          className="ps-flow-line"
        />
        {[
          [66, 222],
          [146, 192],
          [200, 152],
          [272, 118],
          [334, 88],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="4.5" fill="#0000F2" stroke="#F4F4F8" strokeWidth="1.5" />
        ))}
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 400 300"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
      aria-hidden="true"
    >
      <polygon points="196,118 118,224 274,224" fill="rgba(0,0,242,0.09)" stroke="#0000F2" strokeWidth="1.5" strokeDasharray="4 4" />
      <line x1="118" y1="224" x2="274" y2="224" stroke="#0000F2" strokeWidth="2" />
      <text x="150" y="242" fill="#0000F2" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
        NADIR · 640PX
      </text>
    </svg>
  )
}

function InteractiveSpecimenPlate({ spec }: { spec: EmergingModelSpec }) {
  const shouldReduceMotion = useReducedMotion()
  const rxRaw = useMotionValue(0)
  const ryRaw = useMotionValue(0)
  const rx = useSpring(rxRaw, { stiffness: 220, damping: 24 })
  const ry = useSpring(ryRaw, { stiffness: 220, damping: 24 })

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (shouldReduceMotion) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    ryRaw.set(px * 10)
    rxRaw.set(-py * 8)
  }

  const handleLeave = () => {
    rxRaw.set(0)
    ryRaw.set(0)
  }

  return (
    <div
      className="relative [perspective:1100px]"
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      <motion.div
        style={{ rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }}
        className="ps-band-plate group relative aspect-[4/3] w-full rounded-[2px] border border-[#0b0d26]/20"
      >
        <img
          src={spec.artwork}
          alt={spec.artworkAlt}
          className="ps-band-plate-img h-full w-full object-cover"
        />
        <ModelVectorOverlay motif={spec.visualMotif} />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 left-2.5 h-3 w-3 border-t-2 border-l-2 border-[#0000F2]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 bottom-2.5 h-3 w-3 border-r-2 border-b-2 border-[#0000F2]"
        />
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-[2px] border border-[#0000F2]/30 bg-[#f4f4f8]/92 px-2 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.07em] text-[#0000F2] uppercase">
          {spec.indexLabel} // {spec.category}
        </div>
      </motion.div>
    </div>
  )
}

export function EmergingModelsDeck({
  model,
  activeTracker,
  onSelectTracker,
  onOpenModelLab,
  variant = 'band',
  initialSelectedId = 'yolo11n-rdd2022',
}: EmergingModelsDeckProps) {
  const [selectedId, setSelectedId] = useState<EmergingModelSpec['id']>(initialSelectedId)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const selected =
    EMERGING_MODELS.find((entry) => entry.id === selectedId) ?? EMERGING_MODELS[0]

  const isBand = variant === 'band'

  const getRuntimeTag = (entry: EmergingModelSpec): { label: string; active: boolean } => {
    if (entry.id === 'yolo11n-rdd2022') {
      if (model?.status === 'loaded') {
        return { label: `LOADED · ${model.device.toUpperCase()}`, active: true }
      }
      if (model?.status === 'unsupported_classes') {
        return { label: 'CLASS MISMATCH', active: false }
      }
      return { label: 'AWAITING WEIGHTS', active: false }
    }
    if (entry.trackerValue) {
      return activeTracker === entry.trackerValue
        ? { label: 'ACTIVE TRACKER', active: true }
        : { label: 'SELECTABLE PRESET', active: false }
    }
    return { label: 'PIPELINE SCRIPT', active: false }
  }

  const handleCopy = (id: string, text: string) => {
    if (!navigator.clipboard) return
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedId(id)
        window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800)
      })
      .catch(() => {})
  }

  const selectedRuntime = getRuntimeTag(selected)

  return (
    <section
      aria-label="Emerging vision models and trackers"
      className={isBand ? 'ps-cobalt-band ps-reveal py-10 sm:py-12' : 'panel-sheet p-4 sm:p-6'}
    >
      <div className={isBand ? 'mx-auto max-w-[1380px] px-4 sm:px-6' : ''}>
        {/* Section header */}
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
          <div>
            <p
              className={`font-mono text-[10.5px] font-medium tracking-[0.12em] uppercase ${
                isBand ? 'text-white/75' : 'text-[var(--ps-cobalt-ink)]'
              }`}
            >
              // Emerging Stack · RDD2022 &amp; Tracking
            </p>
            <h2
              className={`display-title mt-1.5 text-[34px] sm:text-[44px] ${
                isBand ? 'text-white' : 'text-[var(--ps-ink)]'
              }`}
            >
              Models Built For The Road
            </h2>
            <p
              className={`mt-2 max-w-2xl text-[13px] leading-relaxed ${
                isBand ? 'text-white/80' : 'text-[var(--ps-ink-secondary)]'
              }`}
            >
              Every detector, tracker preset, and aerial fine-tuning pipeline in this repository.
              Select a plate to inspect its specs or activate a tracker inside the live viewport.
            </p>
          </div>

          {onOpenModelLab && (
            <button
              type="button"
              onClick={onOpenModelLab}
              className={
                isBand
                  ? 'inline-flex h-8.5 items-center gap-1.5 rounded-[2px] border border-white/40 bg-white/10 px-3.5 font-mono text-[10.5px] font-medium tracking-[0.08em] text-white uppercase transition-colors hover:bg-white hover:text-[#0000e0]'
                  : 'btn-outline-editorial h-8.5 px-3.5 font-mono text-[10.5px] tracking-[0.08em] uppercase'
              }
            >
              <span>Open Model Lab</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* 4-card engraved specimen selector grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {EMERGING_MODELS.map((entry) => {
            const isSelected = entry.id === selected.id
            const runtime = getRuntimeTag(entry)
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setSelectedId(entry.id)}
                aria-pressed={isSelected}
                className={`group relative flex flex-col overflow-hidden rounded-[2px] border text-left transition-all duration-200 ${
                  isBand
                    ? isSelected
                      ? 'border-white bg-[#f4f4f8] text-[#0b0d26]'
                      : 'border-white/28 bg-[#f4f4f8]/95 text-[#0b0d26] hover:border-white hover:bg-[#f4f4f8]'
                    : isSelected
                      ? 'border-[var(--ps-cobalt)] bg-[var(--ps-surface-alt)] text-[var(--ps-ink)]'
                      : 'border-[var(--ps-rule)] bg-[var(--ps-surface)] text-[var(--ps-ink)] hover:border-[var(--ps-cobalt)]'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId={`emerging-active-bar-${variant}`}
                    transition={SPRING_CRISP}
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 z-20 h-[3px] ${
                      isBand ? 'bg-[#0b0d26]' : 'bg-[var(--ps-cobalt)]'
                    }`}
                  />
                )}

                <div className="ps-band-plate relative aspect-[4/3] w-full border-b border-[#0b0d26]/12">
                  <img
                    src={entry.artwork}
                    alt={entry.artworkAlt}
                    loading="lazy"
                    className="ps-band-plate-img h-full w-full object-cover group-hover:scale-[1.04]"
                  />
                  <ModelVectorOverlay motif={entry.visualMotif} />
                  <span className="absolute top-2 left-2 rounded-[2px] border border-[#0000F2]/35 bg-[#f4f4f8]/92 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.06em] text-[#0000F2]">
                    {entry.indexLabel} {entry.category}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-[20px] leading-tight font-medium tracking-[-0.015em] uppercase">
                        {entry.title}
                      </h3>
                    </div>
                    <p
                      className={`mt-1 font-mono text-[10px] tracking-[0.05em] uppercase ${
                        isBand ? 'text-[#373c68]' : 'text-[var(--ps-ink-muted)]'
                      }`}
                    >
                      {entry.shortTag}
                    </p>
                  </div>

                  <div
                    className={`mt-3 flex items-center justify-between border-t border-dotted pt-2 font-mono text-[9.5px] font-medium tracking-[0.07em] uppercase ${
                      isBand
                        ? 'border-[#0b0d26]/20 text-[#373c68]'
                        : 'border-[var(--ps-rule-dot)] text-[var(--ps-ink-muted)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-[1px] ${
                          runtime.active
                            ? isBand
                              ? 'bg-[#0000f2]'
                              : 'bg-[var(--ps-cobalt)]'
                            : isBand
                              ? 'bg-[#616191]'
                              : 'bg-[var(--ps-ink-muted)]'
                        }`}
                      />
                      {runtime.label}
                    </span>
                    <span aria-hidden="true">{isSelected ? 'OPEN' : 'VIEW'}</span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Expanded interactive specimen stage */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selected.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className={`mt-4 grid gap-6 rounded-[2px] border p-4 sm:p-6 lg:grid-cols-12 lg:items-center ${
              isBand
                ? 'border-white/28 bg-[#f4f4f8] text-[#0b0d26]'
                : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] text-[var(--ps-ink)]'
            }`}
          >
            <div className="lg:col-span-5">
              <InteractiveSpecimenPlate spec={selected} />
              <p
                className={`mt-2 flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.07em] uppercase ${
                  isBand ? 'text-[#535882]' : 'text-[var(--ps-ink-muted)]'
                }`}
              >
                <Crosshair className="h-3 w-3" />
                Move pointer across plate to tilt specimen
              </p>
            </div>

            <div className="flex flex-col justify-between gap-4 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.08em] uppercase ${
                      isBand
                        ? 'border-[#0000f2]/35 bg-[#0000f2]/8 text-[#0000e0]'
                        : 'border-[var(--ps-rule-cobalt)] bg-[var(--ps-cobalt-wash)] text-[var(--ps-cobalt-ink)]'
                    }`}
                  >
                    {selected.indexLabel} · {selected.category}
                  </span>
                  <span
                    className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[9.5px] font-medium tracking-[0.08em] uppercase ${
                      selectedRuntime.active
                        ? isBand
                          ? 'border-[#0d724e]/40 bg-[#0d724e]/10 text-[#0d724e]'
                          : 'border-[var(--ps-ok)]/40 bg-[var(--ps-ok-bg)] text-[var(--ps-ok)]'
                        : isBand
                          ? 'border-[#0b0d26]/20 bg-[#0b0d26]/5 text-[#373c68]'
                          : 'border-[var(--ps-rule)] bg-[var(--ps-surface)] text-[var(--ps-ink-secondary)]'
                    }`}
                  >
                    {selectedRuntime.label}
                  </span>
                </div>

                <h3 className="mt-2 font-display text-[30px] leading-none font-normal tracking-[-0.02em] uppercase sm:text-[34px]">
                  {selected.title}
                </h3>
                <p
                  className={`mt-2 max-w-2xl text-[13px] leading-relaxed ${
                    isBand ? 'text-[#373c68]' : 'text-[var(--ps-ink-secondary)]'
                  }`}
                >
                  {selected.summary}
                </p>

                {/* Specs row */}
                <dl
                  className={`mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-y border-dotted py-3 sm:grid-cols-4 ${
                    isBand ? 'border-[#0b0d26]/22' : 'border-[var(--ps-rule-dot)]'
                  }`}
                >
                  {selected.specs.map((spec) => (
                    <div key={spec.label}>
                      <dt
                        className={`font-mono text-[9.5px] tracking-[0.07em] uppercase ${
                          isBand ? 'text-[#535882]' : 'text-[var(--ps-ink-muted)]'
                        }`}
                      >
                        {spec.label}
                      </dt>
                      <dd className="mt-0.5 font-mono text-[11.5px] font-semibold tabular-nums">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {/* Architecture bullets */}
                <ul className="mt-3 space-y-1.5 text-[12px]">
                  {selected.highlights.map((line, i) => (
                    <li
                      key={i}
                      className={`flex items-start gap-2 ${
                        isBand ? 'text-[#242852]' : 'text-[var(--ps-ink-secondary)]'
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-1 w-1 shrink-0 ${
                          isBand ? 'bg-[#0000f2]' : 'bg-[var(--ps-cobalt)]'
                        }`}
                      />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Action / copyable CLI */}
              <div className="space-y-2">
                <div
                  className={`flex items-center gap-2 rounded-[2px] border px-3 py-2 ${
                    isBand
                      ? 'border-[#0b0d26]/18 bg-[#eaeaf2] text-[#0b0d26]'
                      : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] text-[var(--ps-ink)]'
                  }`}
                >
                  <code className="min-w-0 flex-1 overflow-x-auto font-mono text-[10.5px] whitespace-nowrap">
                    {selected.command}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(selected.id, selected.command)}
                    aria-label={`Copy ${selected.commandLabel}`}
                    className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-[2px] border px-2 font-mono text-[9.5px] font-medium tracking-[0.06em] uppercase transition-colors ${
                      isBand
                        ? 'border-[#0b0d26]/20 bg-white text-[#0b0d26] hover:border-[#0000f2] hover:text-[#0000e0]'
                        : 'border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] text-[var(--ps-ink)] hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]'
                    }`}
                  >
                    {copiedId === selected.id ? (
                      <>
                        <Check className="h-3 w-3 text-[#0d724e]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={`font-mono text-[9.5px] break-all ${
                      isBand ? 'text-[#535882]' : 'text-[var(--ps-ink-muted)]'
                    }`}
                  >
                    {selected.commandNote}
                  </p>

                  {selected.trackerValue && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      transition={SPRING_CRISP}
                      onClick={() => onSelectTracker(selected.trackerValue!)}
                      className={
                        activeTracker === selected.trackerValue
                          ? 'inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[#0d724e]/40 bg-[#0d724e]/10 px-3 font-mono text-[10px] font-semibold tracking-[0.07em] text-[#0d724e] uppercase'
                          : 'inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-[#0000f2] px-3 font-mono text-[10px] font-medium tracking-[0.07em] text-white uppercase transition-colors hover:bg-[#00009e]'
                      }
                    >
                      {activeTracker === selected.trackerValue ? (
                        <>
                          <Check className="h-3 w-3" />
                          Active in workspace
                        </>
                      ) : (
                        <>Use tracker preset</>
                      )}
                    </motion.button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  )
}
