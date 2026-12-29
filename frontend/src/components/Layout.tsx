import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { AppRoute, HealthResponse, ModelHealthState } from '../types'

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
      <path d="M3 8V4.5C3 3.67157 3.67157 3 4.5 3H8" stroke="#C6F135" strokeWidth="1.75" />
      <path d="M16 3H19.5C20.3284 3 21 3.67157 21 4.5V8" stroke="#C6F135" strokeWidth="1.75" />
      <path d="M21 16V19.5C21 20.3284 20.3284 21 19.5 21H16" stroke="#C6F135" strokeWidth="1.75" />
      <path d="M8 21H4.5C3.67157 21 3 20.3284 3 19.5V16" stroke="#C6F135" strokeWidth="1.75" />
      <path d="M7.5 17L10.5 7H13.5L16.5 17" stroke="#4CB5C3" strokeWidth="1.5" strokeLinejoin="round" />
      <line x1="12" y1="8.5" x2="12" y2="11" stroke="#C6F135" strokeWidth="1.5" />
      <line x1="12" y1="13" x2="12" y2="15.5" stroke="#C6F135" strokeWidth="1.5" />
    </svg>
  )
}

function getHeaderStatusMeta(
  health: HealthResponse | null,
  apiOffline: boolean,
): { dot: string; label: string; state: ModelHealthState | 'offline' | 'loading' } {
  if (apiOffline) {
    return { dot: 'bg-[#E05252]', label: 'Backend offline', state: 'offline' }
  }
  if (!health) {
    return { dot: 'bg-[#697682]', label: 'Checking system', state: 'loading' }
  }
  switch (health.model.status) {
    case 'loaded':
      return {
        dot: 'bg-[#6BD484]',
        label: `Model ready · ${health.model.device.toUpperCase()}`,
        state: 'loaded',
      }
    case 'not_configured':
      return { dot: 'bg-[#E5B84B]', label: 'Model not configured', state: 'not_configured' }
    case 'unsupported_classes':
      return { dot: 'bg-[#E6834D]', label: 'Model classes mismatch', state: 'unsupported_classes' }
    case 'error':
      return { dot: 'bg-[#E05252]', label: 'Model error', state: 'error' }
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
    <div className="flex min-h-screen flex-col bg-[#0E1114] text-[#E8EDF2]">
      <header className="sticky top-0 z-30 border-b border-[#273038] bg-[#151A1F]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'overview' })}
              className="flex shrink-0 items-center gap-2.5 rounded-[4px] py-1 pr-1 text-left transition-opacity hover:opacity-90"
            >
              <ReticleLogo />
              <span className="flex flex-col leading-none">
                <span className="text-[14px] font-semibold tracking-[-0.01em] text-[#E8EDF2]">
                  PaveSight AI
                </span>
                <span className="mt-0.5 hidden font-mono text-[10px] text-[#697682] sm:block">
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
                        ? 'text-[#E8EDF2]'
                        : 'text-[#97A3AE] hover:text-[#E8EDF2]'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute right-2 bottom-0 left-2 h-[2px] bg-[#C6F135]" />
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
              className="hidden items-center gap-2 whitespace-nowrap rounded-[4px] border border-[#273038] bg-[#1B2228] px-2.5 py-1.5 text-[12px] text-[#E8EDF2] transition-colors hover:border-[#37444F] lg:inline-flex"
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dot}`} />
              <span className="font-mono text-[11px] tabular-nums">{statusMeta.label}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ page: 'model' })}
              title={statusMeta.label}
              aria-label={statusMeta.label}
              className="hidden h-8 w-8 items-center justify-center rounded-[4px] border border-[#273038] bg-[#1B2228] transition-colors hover:border-[#37444F] md:inline-flex lg:hidden"
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
            </button>

            <button
              type="button"
              onClick={onOpenNewInspection}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] bg-[#C6F135] px-3 text-[12.5px] font-semibold text-[#0E1114] transition-colors hover:bg-[#9DC124]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>New inspection</span>
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="flex items-center justify-between border-t border-[#273038] px-4 md:hidden">
          <nav aria-label="Mobile navigation" className="flex items-center gap-4">
            {NAV_ITEMS.map((item) => {
              const active = isNavActive(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate({ page: item.id })}
                  className={`relative py-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                    active ? 'text-[#E8EDF2]' : 'text-[#97A3AE]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#C6F135]" />
                  )}
                </button>
              )
            })}
          </nav>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'model' })}
            className="inline-flex items-center gap-1.5 py-2 text-[11px] text-[#97A3AE] sm:hidden"
            aria-label={statusMeta.label}
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6">
        {children}
      </main>
    </div>
  )
}
