import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import type { AppRoute, HealthResponse, ModelHealthState } from '../types'
import { SPRING_CRISP } from '../utils/motion'

interface LayoutProps {
  route: AppRoute
  health: HealthResponse | null
  apiOffline: boolean
  onNavigate: (route: AppRoute) => void
  onOpenNewInspection: () => void
  children: ReactNode
}

function ReticleLogo() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Outer optical corner brackets */}
      <path d="M2.5 7.5V4C2.5 3.17157 3.17157 2.5 4 2.5H7.5" stroke="#C6F135" strokeWidth="1.5" />
      <path d="M16.5 2.5H20C20.8284 2.5 21.5 3.17157 21.5 4V7.5" stroke="#C6F135" strokeWidth="1.5" />
      <path d="M21.5 16.5V20C21.5 20.8284 20.8284 21.5 20 21.5H16.5" stroke="#C6F135" strokeWidth="1.5" />
      <path d="M7.5 21.5H4C3.17157 21.5 2.5 20.8284 2.5 20V16.5" stroke="#C6F135" strokeWidth="1.5" />
      {/* Precision mid-edge calibration ticks */}
      <line x1="12" y1="1.5" x2="12" y2="3.5" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      <line x1="12" y1="20.5" x2="12" y2="22.5" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      <line x1="1.5" y1="12" x2="3.5" y2="12" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      <line x1="20.5" y1="12" x2="22.5" y2="12" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      {/* Perspective road lane geometry */}
      <path d="M7.5 17.5L10.35 6.5H13.65L16.5 17.5" stroke="#5EC8D8" strokeWidth="1.4" strokeLinejoin="round" />
      <line x1="12" y1="8.25" x2="12" y2="10.75" stroke="#C6F135" strokeWidth="1.5" />
      <line x1="12" y1="13" x2="12" y2="15.5" stroke="#C6F135" strokeWidth="1.5" />
    </svg>
  )
}

function getHeaderStatusMeta(
  health: HealthResponse | null,
  apiOffline: boolean,
): { dot: string; label: string; state: ModelHealthState | 'offline' | 'loading' } {
  if (apiOffline) {
    return {
      dot: 'bg-[#EB5757] shadow-[0_0_6px_rgba(235,87,87,0.65)]',
      label: 'Backend offline',
      state: 'offline',
    }
  }
  if (!health) {
    return { dot: 'bg-[#5A6672]', label: 'Checking system', state: 'loading' }
  }
  switch (health.model.status) {
    case 'loaded':
      return {
        dot: 'bg-[#5DD389] shadow-[0_0_6px_rgba(93,211,137,0.6)]',
        label: `Model ready · ${health.model.device.toUpperCase()}`,
        state: 'loaded',
      }
    case 'not_configured':
      return {
        dot: 'bg-[#E5B84B] shadow-[0_0_6px_rgba(229,184,75,0.55)]',
        label: 'Model not configured',
        state: 'not_configured',
      }
    case 'unsupported_classes':
      return {
        dot: 'bg-[#E6834D] shadow-[0_0_6px_rgba(230,131,77,0.55)]',
        label: 'Model classes mismatch',
        state: 'unsupported_classes',
      }
    case 'error':
      return {
        dot: 'bg-[#EB5757] shadow-[0_0_6px_rgba(235,87,87,0.65)]',
        label: 'Model error',
        state: 'error',
      }
  }
}

const NAV_ITEMS: Array<{ id: 'overview' | 'inspections' | 'model'; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'inspections', label: 'Inspections' },
  { id: 'model', label: 'Model Status' },
]

export function Layout({
  route,
  health,
  apiOffline,
  onNavigate,
  onOpenNewInspection,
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
    <div className="flex min-h-screen flex-col text-[#EEF2F6]">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#07090B]/75 backdrop-blur-xl saturate-[160%] shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'overview' })}
              className="flex shrink-0 items-center gap-2.5 rounded-[4px] py-1 pr-1 text-left transition-opacity hover:opacity-90"
            >
              <ReticleLogo />
              <span className="flex flex-col leading-none">
                <span className="text-[14px] font-semibold tracking-[-0.02em] text-[#EEF2F6]">
                  PaveSight AI
                </span>
                <span className="mt-0.5 hidden font-mono text-[9.5px] tracking-[0.06em] text-[#5A6672] uppercase sm:block">
                  Aerial road inspection
                </span>
              </span>
            </button>

            <nav aria-label="Primary navigation" className="hidden h-14 shrink-0 items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => {
                const active = isNavActive(item.id)
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate({ page: item.id })}
                    className={`relative flex h-14 shrink-0 items-center whitespace-nowrap px-3 text-[13px] font-medium transition-colors ${
                      active
                        ? 'text-[#EEF2F6]'
                        : 'text-[#8E9AA6] hover:text-[#EEF2F6]'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <motion.span
                        layoutId="nav-active-rail"
                        transition={SPRING_CRISP}
                        className="absolute right-2 bottom-0 left-2 h-[2px] rounded-t-[1px] bg-[#C6F135] shadow-[0_0_10px_rgba(198,241,53,0.45)]"
                      />
                    )}
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'model' })}
              title="Open Model Status diagnostics"
              className="hidden items-center gap-2 whitespace-nowrap rounded-[4px] border border-white/[0.08] bg-[#13181E]/80 px-2.5 py-1.5 text-[12px] text-[#EEF2F6] transition-colors hover:border-white/[0.16] hover:bg-[#192028] lg:inline-flex"
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dot}`} />
              <span className="font-mono text-[11px] tabular-nums">{statusMeta.label}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ page: 'model' })}
              title={statusMeta.label}
              aria-label={statusMeta.label}
              className="hidden h-8 w-8 items-center justify-center rounded-[4px] border border-white/[0.08] bg-[#13181E]/80 transition-colors hover:border-white/[0.16] hover:bg-[#192028] md:inline-flex lg:hidden"
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
            </button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={SPRING_CRISP}
              onClick={onOpenNewInspection}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] bg-[#C6F135] px-3 text-[12.5px] font-semibold text-[#07090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_2px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#D2F554]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>New inspection</span>
            </motion.button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#07090B]/50 px-4 md:hidden">
          <nav aria-label="Mobile navigation" className="flex items-center gap-4">
            {NAV_ITEMS.map((item) => {
              const active = isNavActive(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate({ page: item.id })}
                  className={`relative py-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                    active ? 'text-[#EEF2F6]' : 'text-[#8E9AA6] hover:text-[#EEF2F6]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="nav-active-rail-mobile"
                      transition={SPRING_CRISP}
                      className="absolute right-0 bottom-0 left-0 h-[2px] rounded-t-[1px] bg-[#C6F135] shadow-[0_0_10px_rgba(198,241,53,0.45)]"
                    />
                  )}
                </button>
              )
            })}
          </nav>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'model' })}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/[0.08] bg-[#13181E]/70 transition-colors hover:border-white/[0.16] md:hidden"
            title={statusMeta.label}
            aria-label={statusMeta.label}
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-5">
        {children}
      </main>
    </div>
  )
}
