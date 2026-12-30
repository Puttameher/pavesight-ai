import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Cpu,
  FileVideo,
  History,
  LayoutGrid,
  Moon,
  Radio,
  Search,
  Sun,
  Upload,
} from 'lucide-react'
import type { AppRoute, InspectionSummary } from '../types'
import { EMERGING_MODELS } from '../utils/modelsCatalog'
import { EASE_OUT_EXPO, SPRING_PANEL } from '../utils/motion'

interface CommandPaletteProps {
  open: boolean
  theme: 'light' | 'dark'
  inspections: InspectionSummary[]
  onClose: () => void
  onNavigate: (route: AppRoute) => void
  onOpenUpload: () => void
  onOpenRtsp: () => void
  onToggleTheme: () => void
  onSelectTracker: (tracker: string) => void
}

interface CommandItem {
  id: string
  group: string
  label: string
  meta: string
  icon: typeof LayoutGrid
  action: () => void
}

export function CommandPalette({
  open,
  theme,
  inspections,
  onClose,
  onNavigate,
  onOpenUpload,
  onOpenRtsp,
  onToggleTheme,
  onSelectTracker,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveIndex(0)
    const id = window.setTimeout(() => inputRef.current?.focus(), 20)
    return () => window.clearTimeout(id)
  }, [open])

  const allItems = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'nav-overview',
        group: 'Navigate',
        label: 'Overview Workbench',
        meta: '#overview',
        icon: LayoutGrid,
        action: () => onNavigate({ page: 'overview' }),
      },
      {
        id: 'nav-inspections',
        group: 'Navigate',
        label: 'Inspection Archive',
        meta: '#inspections',
        icon: History,
        action: () => onNavigate({ page: 'inspections' }),
      },
      {
        id: 'nav-model',
        group: 'Navigate',
        label: 'Model Lab & Diagnostics',
        meta: '#model',
        icon: Cpu,
        action: () => onNavigate({ page: 'model' }),
      },
      {
        id: 'act-upload',
        group: 'Capture',
        label: 'Upload drone video (.mp4 / .mov / .avi)',
        meta: 'UPLOAD',
        icon: Upload,
        action: onOpenUpload,
      },
      {
        id: 'act-rtsp',
        group: 'Capture',
        label: 'Connect live RTSP stream',
        meta: 'RTSP',
        icon: Radio,
        action: onOpenRtsp,
      },
      {
        id: 'act-theme',
        group: 'Interface',
        label: theme === 'light' ? 'Switch to Nocturne (Dark) theme' : 'Switch to Paper (Light) theme',
        meta: theme === 'light' ? 'DARK' : 'LIGHT',
        icon: theme === 'light' ? Moon : Sun,
        action: onToggleTheme,
      },
    ]

    const modelItems: CommandItem[] = EMERGING_MODELS.map((model) => ({
      id: `model-${model.id}`,
      group: 'Emerging Models',
      label: `${model.indexLabel} ${model.title}`,
      meta: model.trackerValue ? 'USE TRACKER' : model.category,
      icon: Cpu,
      action: () => {
        if (model.trackerValue) {
          onSelectTracker(model.trackerValue)
        }
        onNavigate({ page: 'model' })
      },
    }))

    const runItems: CommandItem[] = inspections.slice(0, 6).map((run) => ({
      id: `run-${run.id}`,
      group: 'Recent Runs',
      label: run.source_name,
      meta: run.status.toUpperCase(),
      icon: FileVideo,
      action: () => onNavigate({ page: 'inspection-detail', id: run.id }),
    }))

    return [...base, ...modelItems, ...runItems]
  }, [theme, inspections, onNavigate, onOpenUpload, onOpenRtsp, onToggleTheme, onSelectTracker])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q),
    )
  }, [allItems, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((prev) =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
        )
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault()
        filtered[activeIndex].action()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, filtered, activeIndex, onClose])

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: CommandItem; flatIdx: number }>>()
    filtered.forEach((item, flatIdx) => {
      const list = map.get(item.group) ?? []
      list.push({ item, flatIdx })
      map.set(item.group, list)
    })
    return Array.from(map.entries())
  }, [filtered])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
          role="dialog"
          aria-modal="true"
          aria-label="Command menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#06071a]/55 px-4 pt-[12vh] backdrop-blur-[3px]"
        >
          <motion.div
            key="cmd-sheet"
            initial={{ opacity: 0, scale: 0.985, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.99, y: -6 }}
            transition={SPRING_PANEL}
            className="panel-dock w-full max-w-[560px] overflow-hidden"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--ps-rule)] px-3.5 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[var(--ps-cobalt-ink)]" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to page, model, tracker, or recent inspection..."
                aria-label="Search commands"
                className="w-full bg-transparent font-sans text-[13px] text-[var(--ps-ink)] placeholder-[var(--ps-ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="ps-kbd shrink-0 hover:border-[var(--ps-cobalt)] hover:text-[var(--ps-cobalt-ink)]"
              >
                ESC
              </button>
            </div>

            <div className="max-h-[340px] overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <div className="px-4 py-10 text-center font-mono text-[11.5px] text-[var(--ps-ink-muted)]">
                  No matches for &ldquo;{query}&rdquo;
                </div>
              ) : (
                grouped.map(([group, entries]) => (
                  <div key={group} className="mb-1.5 last:mb-0">
                    <div className="px-2.5 pt-2 pb-1 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--ps-ink-muted)] uppercase">
                      // {group}
                    </div>
                    {entries.map(({ item, flatIdx }) => {
                      const Icon = item.icon
                      const isActive = flatIdx === activeIndex
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => {
                            item.action()
                            onClose()
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-[2px] px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                            isActive
                              ? 'bg-[var(--ps-cobalt)] text-[#f4f4f8]'
                              : 'text-[var(--ps-ink)] hover:bg-[var(--ps-cobalt-wash)]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isActive ? 'text-[#f4f4f8]' : 'text-[var(--ps-cobalt-ink)]'
                              }`}
                            />
                            <span className="truncate font-medium">{item.label}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span
                              className={`font-mono text-[9.5px] tracking-[0.07em] uppercase ${
                                isActive ? 'text-[#f4f4f8]/80' : 'text-[var(--ps-ink-muted)]'
                              }`}
                            >
                              {item.meta}
                            </span>
                            {isActive && <ArrowRight className="h-3 w-3 text-[#f4f4f8]" />}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--ps-rule)] bg-[var(--ps-surface-alt)] px-3.5 py-1.5 font-mono text-[10px] text-[var(--ps-ink-muted)]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="ps-kbd">↑</kbd>
                  <kbd className="ps-kbd">↓</kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="ps-kbd">↵</kbd>
                  Select
                </span>
              </div>
              <span className="tracking-[0.06em] uppercase">PaveSight Index</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
