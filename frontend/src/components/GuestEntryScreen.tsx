import { useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Check, Moon, Sun } from 'lucide-react'
import type { HealthResponse, ModelHealthState } from '../types'
import { EASE_OUT_EXPO, SPRING_CRISP } from '../utils/motion'

interface GuestEntryScreenProps {
  health: HealthResponse | null
  apiOffline: boolean
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onEnterGuest: (displayName: string) => void
}

function ReticleMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 text-[var(--ps-cobalt-ink)]"
    >
      <path d="M2 7V2H7" stroke="currentColor" strokeWidth="1.8" />
      <path d="M17 2H22V7" stroke="currentColor" strokeWidth="1.8" />
      <path d="M22 17V22H17" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7 22H2V17" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 17.5L10.6 6.5H13.4L16 17.5" stroke="currentColor" strokeWidth="1.5" />
      <line x1="12" y1="8" x2="12" y2="11" stroke="currentColor" strokeWidth="1.5" />
      <line x1="12" y1="13" x2="12" y2="16" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function getEntryStatusMeta(
  health: HealthResponse | null,
  apiOffline: boolean,
): { dot: string; label: string; state: ModelHealthState | 'offline' | 'loading' } {
  if (apiOffline) {
    return { dot: 'bg-[var(--ps-err)]', label: 'OFFLINE', state: 'offline' }
  }
  if (!health) {
    return { dot: 'bg-[var(--ps-ink-muted)]', label: 'CONNECTING', state: 'loading' }
  }
  switch (health.model.status) {
    case 'loaded':
      return {
        dot: 'bg-[var(--ps-ok)]',
        label: `READY · ${health.model.cuda_available ? 'GPU' : 'CPU'}`,
        state: 'loaded',
      }
    case 'not_configured':
      return { dot: 'bg-[var(--ps-warn)]', label: 'ENGINE UNAVAILABLE', state: 'not_configured' }
    case 'unsupported_classes':
      return { dot: 'bg-[var(--ps-d20)]', label: 'INCOMPATIBLE', state: 'unsupported_classes' }
    case 'error':
      return { dot: 'bg-[var(--ps-err)]', label: 'ENGINE ERROR', state: 'error' }
  }
}

export function GuestEntryScreen({
  health,
  apiOffline,
  theme,
  onToggleTheme,
  onEnterGuest,
}: GuestEntryScreenProps) {
  const [name, setName] = useState('')
  const statusMeta = getEntryStatusMeta(health, apiOffline)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim().slice(0, 40)
    onEnterGuest(trimmed || 'Guest Operator')
  }

  return (
    <div className="ps-shell-frame">
      <div className="ps-stage ps-paper-texture flex flex-col">
        {/* Minimal top bar */}
        <header className="border-b border-[var(--ps-rule)] bg-[var(--ps-header)] backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5">
              <ReticleMark />
              <span className="flex items-baseline gap-1.5 leading-none">
                <span className="font-display text-[19px] font-medium tracking-[-0.02em] text-[var(--ps-ink)] uppercase">
                  PaveSight
                </span>
                <span className="tag-boxed tag-boxed-cobalt py-px px-1 text-[9px]">AI</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden h-8 items-center gap-2 rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface)] px-2.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[var(--ps-ink-secondary)] uppercase sm:inline-flex">
                <span className={`h-2 w-2 shrink-0 rounded-[1px] ${statusMeta.dot}`} />
                <span className="tabular-nums">{statusMeta.label}</span>
              </span>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                title={theme === 'light' ? 'Nocturne mode' : 'Paper mode'}
                className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] px-2 font-mono text-[10px] font-medium tracking-[0.07em] text-[var(--ps-ink-secondary)] uppercase transition-colors hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]"
              >
                {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{theme === 'light' ? 'Dark' : 'Paper'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Centered editorial guest entry card */}
        <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            aria-labelledby="guest-entry-title"
            className="panel-sheet grid w-full max-w-[980px] overflow-hidden lg:grid-cols-12"
          >
            {/* Visual plate */}
            <div className="ps-engraving-frame relative min-h-[220px] border-b border-[var(--ps-rule)] lg:col-span-6 lg:min-h-[460px] lg:border-r lg:border-b-0">
              <img
                src="/assets/hero-survey-engrave.jpg"
                alt=""
                aria-hidden="true"
                className="ps-engraving-img ps-ken-burns pointer-events-none h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 52%, color-mix(in oklab, var(--ps-surface) 92%, transparent) 100%)',
                }}
              />
              <span className="ps-bracket ps-bracket--tl" aria-hidden="true" />
              <span className="ps-bracket ps-bracket--tr" aria-hidden="true" />
              <div className="absolute inset-x-4 bottom-4 z-20 flex items-center justify-between gap-2">
                <span className="rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)]/92 px-2.5 py-1 font-mono text-[9.5px] font-medium tracking-[0.08em] text-[var(--ps-cobalt-ink)] uppercase">
                  // Aerial Road Telemetry
                </span>
                <span className="rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)]/92 px-2.5 py-1 font-mono text-[9.5px] tracking-[0.08em] text-[var(--ps-ink-secondary)] uppercase">
                  RDD2022 · D00–D40
                </span>
              </div>
            </div>

            {/* Guest access form */}
            <div className="flex flex-col justify-between bg-[var(--ps-surface)] p-6 sm:p-8 lg:col-span-6 lg:p-10">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-[var(--ps-cobalt-ink)] uppercase">
                    // Guest Access
                  </p>
                  <span className="tag-boxed tag-boxed-cobalt">No Sign-In</span>
                </div>

                <h1
                  id="guest-entry-title"
                  className="display-title mt-3 text-[36px] text-[var(--ps-ink)] sm:text-[44px]"
                >
                  Road Damage Inspection
                </h1>

                <p className="mt-3 text-[13px] leading-relaxed text-[var(--ps-ink-secondary)]">
                  Enter directly in guest mode to upload drone or street footage, preview live
                  bounding boxes, and export inspection reports — no account or password required.
                </p>

                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="guest-operator-name"
                      className="flex items-center justify-between font-mono text-[10px] font-medium tracking-[0.08em] text-[var(--ps-ink-secondary)] uppercase"
                    >
                      <span>Operator name</span>
                      <span className="text-[var(--ps-ink-muted)]">Optional</span>
                    </label>
                    <input
                      id="guest-operator-name"
                      type="text"
                      maxLength={40}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Guest Operator"
                      className="mt-1.5 h-10 w-full rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface-alt)] px-3 text-[13px] text-[var(--ps-ink)] placeholder-[var(--ps-ink-muted)] transition-colors focus:border-[var(--ps-cobalt)] focus:outline-none"
                    />
                  </div>

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.98 }}
                    transition={SPRING_CRISP}
                    className="btn-cobalt h-10 w-full px-4 font-mono text-[11px] font-medium tracking-[0.08em] uppercase"
                  >
                    <span>Continue as Guest</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </motion.button>
                </form>
              </div>

              <div className="rule-dotted-t mt-7 pt-5">
                <ul className="space-y-2 text-[12px] text-[var(--ps-ink-secondary)]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
                    <span>Instant workspace access — no signup or credentials</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
                    <span>Upload MP4, MOV, or AVI footage, or connect RTSP</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ps-cobalt-ink)]" />
                    <span>Download annotated H.264 MP4, CSV, and JSON reports</span>
                  </li>
                </ul>
                <p className="mt-4 font-mono text-[10px] tracking-[0.04em] text-[var(--ps-ink-muted)]">
                  Display name is stored locally for this browser tab only.
                </p>
              </div>
            </div>
          </motion.section>
        </main>
      </div>
    </div>
  )
}
