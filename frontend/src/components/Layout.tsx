import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Moon, Plus, Search, Sun } from 'lucide-react'
import type { AppRoute, HealthResponse, ModelHealthState } from '../types'
import { SPRING_CRISP } from '../utils/motion'

interface LayoutProps {
  route: AppRoute
  health: HealthResponse | null
  apiOffline: boolean
  theme: 'light' | 'dark'
  onNavigate: (route: AppRoute) => void
  onOpenNewInspection: () => void
  onOpenCommandMenu: () => void
  onToggleTheme: () => void
  children: ReactNode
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

function getHeaderStatusMeta(
  health: HealthResponse | null,
  apiOffline: boolean,
): { dot: string; label: string; state: ModelHealthState | 'offline' | 'loading' } {
  if (apiOffline) {
    return {
      dot: 'bg-[var(--ps-err)]',
      label: 'OFFLINE',
      state: 'offline',
    }
  }
  if (!health) {
    return { dot: 'bg-[var(--ps-ink-muted)]', label: 'INIT', state: 'loading' }
  }
  switch (health.model.status) {
    case 'loaded':
      return {
        dot: 'bg-[var(--ps-ok)]',
        label: `READY · ${health.model.device.toUpperCase()}`,
        state: 'loaded',
      }
    case 'not_configured':
      return {
        dot: 'bg-[var(--ps-warn)]',
        label: 'WEIGHTS NEEDED',
        state: 'not_configured',
      }
    case 'unsupported_classes':
      return {
        dot: 'bg-[var(--ps-d20)]',
        label: 'CLASS MISMATCH',
        state: 'unsupported_classes',
      }
    case 'error':
      return {
        dot: 'bg-[var(--ps-err)]',
        label: 'MODEL ERROR',
        state: 'error',
      }
  }
}

const NAV_ITEMS: Array<{ id: 'overview' | 'inspections' | 'model'; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'inspections', label: 'Inspections' },
  { id: 'model', label: 'Models' },
]

export function Layout({
  route,
  health,
  apiOffline,
  theme,
  onNavigate,
  onOpenNewInspection,
  onOpenCommandMenu,
  onToggleTheme,
  children,
}: LayoutProps) {
  const statusMeta = getHeaderStatusMeta(health, apiOffline)

  const isNavActive = (id: 'overview' | 'inspections' | 'model'): boolean => {
    if (id === 'inspections') {
      return route.page === 'inspections' || route.page === 'inspection-detail'
    }
    return route.page === id
  }

  return (
    <div className="ps-shell-frame">
      <div className="ps-stage ps-paper-texture flex flex-col">
        {/* Top editorial utility masthead */}
        <header className="sticky top-0 z-30 border-b border-[var(--ps-rule)] bg-[var(--ps-header)] backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-3 px-4 sm:px-6">
            {/* Brand + Navigation */}
            <div className="flex min-w-0 items-center gap-6 lg:gap-8">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'overview' })}
                className="flex shrink-0 items-center gap-2.5 text-left transition-opacity hover:opacity-80"
              >
                <ReticleMark />
                <span className="flex items-baseline gap-1.5 leading-none">
                  <span className="font-display text-[19px] font-medium tracking-[-0.02em] text-[var(--ps-ink)] uppercase">
                    PaveSight
                  </span>
                  <span className="tag-boxed tag-boxed-cobalt py-px px-1 text-[9px]">AI</span>
                </span>
              </button>

              <nav
                aria-label="Primary navigation"
                className="hidden h-14 shrink-0 items-center gap-1 md:flex"
              >
                {NAV_ITEMS.map((item) => {
                  const active = isNavActive(item.id)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate({ page: item.id })}
                      className={`relative flex h-14 shrink-0 items-center whitespace-nowrap px-3 font-mono text-[11px] font-medium tracking-[0.08em] uppercase transition-colors ${
                        active
                          ? 'text-[var(--ps-cobalt-ink)]'
                          : 'text-[var(--ps-ink-secondary)] hover:text-[var(--ps-ink)]'
                      }`}
                    >
                      {item.label}
                      {active && (
                        <motion.span
                          layoutId="nav-active-rail"
                          transition={SPRING_CRISP}
                          className="absolute right-2 bottom-0 left-2 h-[2px] bg-[var(--ps-cobalt)]"
                        />
                      )}
                    </button>
                  )
                })}
              </nav>
            </div>

            {/* Right control bar: Cmd+K, honest status, theme toggle, New inspection */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onOpenCommandMenu}
                aria-label="Open command menu"
                className="hidden h-8 items-center gap-2 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] px-2.5 text-[11.5px] text-[var(--ps-ink-muted)] transition-colors hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-ink)] xl:inline-flex"
              >
                <Search className="h-3.5 w-3.5 text-[var(--ps-cobalt-ink)]" />
                <span className="font-mono text-[10.5px] tracking-[0.02em]">
                  Jump to model or run
                </span>
                <span className="ml-1 flex items-center gap-0.5">
                  <kbd className="ps-kbd h-4 min-w-4 text-[9px]">⌘</kbd>
                  <kbd className="ps-kbd h-4 min-w-4 text-[9px]">K</kbd>
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenCommandMenu}
                aria-label="Open command menu"
                title="Command menu (⌘K)"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] text-[var(--ps-ink-secondary)] transition-colors hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)] xl:hidden"
              >
                <Search className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ page: 'model' })}
                title="Open Model Lab diagnostics"
                className="hidden h-8 items-center gap-2 whitespace-nowrap rounded-[2px] border border-[var(--ps-rule)] bg-[var(--ps-surface)] px-2.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[var(--ps-ink-secondary)] uppercase transition-colors hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-ink)] lg:inline-flex"
              >
                <span className={`h-2 w-2 shrink-0 rounded-[1px] ${statusMeta.dot}`} />
                <span className="tabular-nums">{statusMeta.label}</span>
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                title={theme === 'light' ? 'Nocturne mode' : 'Paper mode'}
                className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[var(--ps-rule-strong)] bg-[var(--ps-surface)] px-2 font-mono text-[10px] font-medium tracking-[0.07em] text-[var(--ps-ink-secondary)] uppercase transition-colors hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]"
              >
                {theme === 'light' ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Sun className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{theme === 'light' ? 'Dark' : 'Paper'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenNewInspection}
                className="btn-cobalt h-8 shrink-0 px-3 font-mono text-[10.5px] font-medium tracking-[0.07em] uppercase whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
                <span className="hidden sm:inline">New inspection</span>
                <span className="sm:hidden">New</span>
              </button>
            </div>
          </div>

          {/* Mobile navigation row */}
          <div className="flex items-center justify-between border-t border-[var(--ps-rule)] px-4 md:hidden">
            <nav aria-label="Mobile navigation" className="flex items-center gap-4">
              {NAV_ITEMS.map((item) => {
                const active = isNavActive(item.id)
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate({ page: item.id })}
                    className={`relative py-2.5 font-mono text-[10.5px] font-medium tracking-[0.08em] uppercase whitespace-nowrap transition-colors ${
                      active ? 'text-[var(--ps-cobalt-ink)]' : 'text-[var(--ps-ink-secondary)]'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <motion.span
                        layoutId="nav-active-rail-mobile"
                        transition={SPRING_CRISP}
                        className="absolute right-0 bottom-0 left-0 h-[2px] bg-[var(--ps-cobalt)]"
                      />
                    )}
                  </button>
                )
              })}
            </nav>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'model' })}
              title={statusMeta.label}
              aria-label={statusMeta.label}
              className="inline-flex h-7 items-center gap-1.5 font-mono text-[9.5px] tracking-[0.06em] text-[var(--ps-ink-secondary)] uppercase"
            >
              <span className={`h-2 w-2 rounded-[1px] ${statusMeta.dot}`} />
              <span>{apiOffline ? 'OFFLINE' : 'API'}</span>
            </button>
          </div>
        </header>

        <main className="relative z-10 flex-1">{children}</main>

        {/* Hermes-inspired minimalist electric-cobalt footer */}
        <footer className="ps-cobalt-band relative mt-10 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-5 bottom-[-6%] select-none font-display text-[clamp(3.8rem,11vw,8.75rem)] leading-[0.84] font-light tracking-[-0.03em] text-white/[0.085] uppercase whitespace-nowrap"
          >
            PaveSight AI
          </div>

          <div className="relative mx-auto max-w-[1380px] px-4 py-8 sm:px-6 sm:py-10">
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.12em] text-white/70 uppercase">
                  // Aerial Road Inspection
                </p>
                <p className="mt-2 font-display text-[26px] font-light tracking-[-0.02em] text-white uppercase">
                  PaveSight AI
                </p>
                <p className="mt-2 max-w-[260px] text-[12px] leading-relaxed text-white/78">
                  Local-first road-damage detection &amp; multi-object tracking built on OpenCV,
                  Ultralytics YOLO, BoT-SORT, and FastAPI.
                </p>
              </div>

              <div>
                <h3 className="font-mono text-[10px] font-medium tracking-[0.12em] text-white/70 uppercase">
                  Workbench
                </h3>
                <ul className="mt-3 space-y-2 text-[12.5px]">
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'overview' })}
                      className="text-white/90 transition-opacity hover:underline hover:underline-offset-4"
                    >
                      Overview viewport
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'inspections' })}
                      className="text-white/90 transition-opacity hover:underline hover:underline-offset-4"
                    >
                      Inspection archive
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'model' })}
                      className="text-white/90 transition-opacity hover:underline hover:underline-offset-4"
                    >
                      Model lab &amp; weights
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="font-mono text-[10px] font-medium tracking-[0.12em] text-white/70 uppercase">
                  Vision Stack
                </h3>
                <ul className="mt-3 space-y-2 font-mono text-[11.5px] text-white/85">
                  <li>YOLO11n · RDD2022 (640px)</li>
                  <li>BoT-SORT · sparseOptFlow GMC</li>
                  <li>ByteTrack · Two-stage IoU</li>
                  <li>China Drone · VOC → YOLO FT</li>
                </ul>
              </div>

              <div>
                <h3 className="font-mono text-[10px] font-medium tracking-[0.12em] text-white/70 uppercase">
                  Licensing &amp; Provenance
                </h3>
                <ul className="mt-3 space-y-2 font-mono text-[11px] text-white/80">
                  <li>Weights: AGPL-3.0 (Solenvo/Ultralytics)</li>
                  <li>Dataset: RDD2022 (CC BY-SA 4.0)</li>
                  <li>Exports: CSV · JSON · H.264 MP4</li>
                  <li className="pt-1 text-white/60">
                    {health ? `API v${health.version} · ${health.system.database_backend ?? 'sqlite'}` : 'Standalone UI preview'}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}
