import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  ApiError,
  getHealth,
  getInspectionDetail,
  listInspections,
  startRtspInspection,
  stopInspection,
  uploadInspection,
} from './api/client'
import { CommandPalette } from './components/CommandPalette'
import { GuestEntryScreen } from './components/GuestEntryScreen'
import { Layout } from './components/Layout'
import { NewInspectionModal } from './components/NewInspectionModal'
import { InspectionDetailPage } from './pages/InspectionDetailPage'
import { InspectionsPage } from './pages/InspectionsPage'
import { ModelStatusPage } from './pages/ModelStatusPage'
import { OverviewPage } from './pages/OverviewPage'
import type {
  AppRoute,
  HealthResponse,
  InspectionDetail,
  InspectionSummary,
  InspectionTuningOptions,
} from './types'
import { isInspectionActive } from './utils/format'
import { EASE_OUT_EXPO } from './utils/motion'

function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim()
  if (!cleaned || cleaned === 'overview') {
    return { page: 'overview' }
  }
  if (cleaned === 'inspections') {
    return { page: 'inspections' }
  }
  if (cleaned.startsWith('inspections/')) {
    try {
      const id = decodeURIComponent(cleaned.slice('inspections/'.length)).trim()
      if (id) {
        return { page: 'inspection-detail', id }
      }
    } catch {
      return { page: 'inspections' }
    }
    return { page: 'inspections' }
  }
  if (cleaned === 'model') {
    return { page: 'model' }
  }
  return { page: 'overview' }
}

function routeToHash(route: AppRoute): string {
  switch (route.page) {
    case 'overview':
      return '#overview'
    case 'inspections':
      return '#inspections'
    case 'inspection-detail':
      return `#inspections/${encodeURIComponent(route.id)}`
    case 'model':
      return '#model'
  }
}

const GUEST_SESSION_KEY = 'pavesight-guest-session'

interface GuestSession {
  name: string
  enteredAt: string
}

function getInitialGuestSession(): GuestSession | null {
  try {
    const raw = sessionStorage.getItem(GUEST_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<GuestSession>
    if (typeof parsed.name === 'string' && parsed.name.trim()) {
      return {
        name: parsed.name.trim().slice(0, 40),
        enteredAt: typeof parsed.enteredAt === 'string' ? parsed.enteredAt : new Date().toISOString(),
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return null
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const attr = document.documentElement.getAttribute('data-theme')
    if (attr === 'dark' || attr === 'light') return attr
    const saved = localStorage.getItem('pavesight-theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // Ignore storage access errors
  }
  return 'light'
}

function getInitialTracker(): { tracker: string; pinned: boolean } {
  try {
    const saved = localStorage.getItem('pavesight-tracker')
    if (
      saved === 'botsort.yaml' ||
      saved === 'botsort_drone.yaml' ||
      saved === 'bytetrack.yaml'
    ) {
      return { tracker: saved, pinned: true }
    }
  } catch {
    // Ignore storage errors
  }
  return { tracker: 'botsort.yaml', pinned: false }
}

export default function App() {
  const initialTracker = useMemo(() => getInitialTracker(), [])
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash))
  const [guestSession, setGuestSession] = useState<GuestSession | null>(() => getInitialGuestSession())
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [inspections, setInspections] = useState<InspectionSummary[]>([])
  const [inspectionsLoaded, setInspectionsLoaded] = useState(false)
  const [apiOffline, setApiOffline] = useState(false)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<InspectionDetail | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [localVideoUrls, setLocalVideoUrls] = useState<Record<string, string>>({})
  const localVideoUrlsRef = useRef<Record<string, string>>({})

  useEffect(() => {
    localVideoUrlsRef.current = localVideoUrls
  }, [localVideoUrls])

  useEffect(() => {
    return () => {
      Object.values(localVideoUrlsRef.current).forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  const [preferredTracker, setPreferredTracker] = useState<string>(initialTracker.tracker)
  const trackerUserPinnedRef = useRef(initialTracker.pinned)

  const [modalOpen, setModalOpen] = useState(false)
  const [modalInitialTab, setModalInitialTab] = useState<'upload' | 'rtsp'>('upload')
  const [commandOpen, setCommandOpen] = useState(false)

  const userPinnedSelectionRef = useRef(false)
  const corePollInFlightRef = useRef(false)
  const detailTargetIdRef = useRef<string | null>(null)

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light'
      document.documentElement.setAttribute('data-theme', next)
      document.documentElement.classList.toggle('dark', next === 'dark')
      try {
        localStorage.setItem('pavesight-theme', next)
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleGlobalKeys)
    return () => window.removeEventListener('keydown', handleGlobalKeys)
  }, [])

  const handleTrackerChange = useCallback((tracker: string) => {
    trackerUserPinnedRef.current = true
    setPreferredTracker(tracker)
    try {
      localStorage.setItem('pavesight-tracker', tracker)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next)
    if (next.page === 'overview') {
      userPinnedSelectionRef.current = false
      setSelectedId((prev) => (health?.active_inspection_id ? health.active_inspection_id : prev ? null : prev))
    }
    const targetHash = routeToHash(next)
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [health?.active_inspection_id])

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(parseHashRoute(window.location.hash))
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const fetchCoreState = useCallback(async () => {
    if (corePollInFlightRef.current) return
    corePollInFlightRef.current = true
    try {
      const [healthRes, listRes] = await Promise.all([
        getHealth(),
        listInspections({ limit: 100 }),
      ])
      setHealth(healthRes)
      setInspections(listRes.items)
      setInspectionsLoaded(true)
      setApiOffline(false)

      if (!trackerUserPinnedRef.current && healthRes.model.tracker) {
        setPreferredTracker(healthRes.model.tracker)
      }

      setSelectedId((prev) => {
        if (healthRes.active_inspection_id && !userPinnedSelectionRef.current) {
          return healthRes.active_inspection_id
        }
        if (prev && listRes.items.some((item) => item.id === prev)) {
          return prev
        }
        if (healthRes.active_inspection_id) {
          return healthRes.active_inspection_id
        }
        return null
      })
    } catch {
      setApiOffline(true)
      setInspectionsLoaded(true)
    } finally {
      corePollInFlightRef.current = false
    }
  }, [])

  const hasActiveRun = useMemo(
    () =>
      Boolean(health?.active_inspection_id) ||
      Boolean(health?.busy) ||
      inspections.some((item) => isInspectionActive(item.status)),
    [health?.active_inspection_id, health?.busy, inspections],
  )

  useEffect(() => {
    void fetchCoreState()
    const intervalMs = hasActiveRun ? 1500 : 5000
    const timer = window.setInterval(() => {
      void fetchCoreState()
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [fetchCoreState, hasActiveRun])

  const detailTargetId =
    route.page === 'inspection-detail' ? route.id : route.page === 'overview' ? selectedId : null
  detailTargetIdRef.current = detailTargetId

  const fetchDetail = useCallback(async (id: string) => {
    try {
      const detail = await getInspectionDetail(id)
      if (detailTargetIdRef.current === id) {
        setSelectedDetail(detail)
        setDetailError(null)
      }
    } catch (err) {
      if (detailTargetIdRef.current === id) {
        setDetailError(
          err instanceof ApiError ? err.message : 'Failed to load inspection details.',
        )
      }
    }
  }, [])

  useEffect(() => {
    if (!detailTargetId) {
      setSelectedDetail(null)
      setDetailError(null)
      return
    }

    let cancelled = false
    let inFlight = false
    setDetailError(null)

    const load = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const detail = await getInspectionDetail(detailTargetId)
        if (!cancelled) {
          setSelectedDetail(detail)
          setDetailError(null)
        }
      } catch (err) {
        if (!cancelled) {
          setDetailError(
            err instanceof ApiError ? err.message : 'Failed to load inspection details.',
          )
        }
      } finally {
        inFlight = false
      }
    }

    void load()

    const intervalMs = hasActiveRun ? 1500 : 5000
    const timer = window.setInterval(() => {
      void load()
    }, intervalMs)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [detailTargetId, hasActiveRun])

  const handleUpload = useCallback(
    async (file: File, options: InspectionTuningOptions) => {
      const summary = await uploadInspection(file, options)
      const blobUrl = URL.createObjectURL(file)
      setLocalVideoUrls((prev) => {
        const next: Record<string, string> = { ...prev, [summary.id]: blobUrl }
        const keys = Object.keys(next)
        if (keys.length > 3) {
          const toDrop = keys.filter((k) => k !== summary.id).slice(0, keys.length - 3)
          for (const key of toDrop) {
            URL.revokeObjectURL(next[key])
            delete next[key]
          }
        }
        return next
      })
      userPinnedSelectionRef.current = false
      setSelectedId(summary.id)
      setInspections((prev) => [summary, ...prev.filter((item) => item.id !== summary.id)])
      window.scrollTo({ top: 0, behavior: 'smooth' })
      await Promise.all([fetchCoreState(), fetchDetail(summary.id)])
    },
    [fetchCoreState, fetchDetail],
  )

  const handleStartRtsp = useCallback(
    async (streamUrl: string, options: InspectionTuningOptions) => {
      const summary = await startRtspInspection({
        stream_url: streamUrl,
        ...options,
      })
      userPinnedSelectionRef.current = false
      setSelectedId(summary.id)
      setInspections((prev) => [summary, ...prev.filter((item) => item.id !== summary.id)])
      window.scrollTo({ top: 0, behavior: 'smooth' })
      await Promise.all([fetchCoreState(), fetchDetail(summary.id)])
    },
    [fetchCoreState, fetchDetail],
  )

  const handleStop = useCallback(
    async (id: string) => {
      await stopInspection(id)
      await Promise.all([fetchCoreState(), fetchDetail(id)])
    },
    [fetchCoreState, fetchDetail],
  )

  const handleSelectPreview = useCallback((id: string) => {
    userPinnedSelectionRef.current = true
    setSelectedId(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleClearSelection = useCallback(() => {
    userPinnedSelectionRef.current = false
    setSelectedId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleEnterGuest = useCallback((displayName: string) => {
    const nextSession: GuestSession = {
      name: displayName.trim().slice(0, 40) || 'Guest Operator',
      enteredAt: new Date().toISOString(),
    }
    setGuestSession(nextSession)
    try {
      sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(nextSession))
    } catch {
      // Ignore storage access errors
    }
    userPinnedSelectionRef.current = false
    setSelectedId(health?.active_inspection_id ?? null)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [health?.active_inspection_id])

  const handleExitGuest = useCallback(() => {
    setGuestSession(null)
    try {
      sessionStorage.removeItem(GUEST_SESSION_KEY)
    } catch {
      // Ignore storage access errors
    }
    userPinnedSelectionRef.current = false
    setSelectedId(null)
    setRoute({ page: 'overview' })
    if (window.location.hash !== '#overview') {
      window.location.hash = '#overview'
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  const openModalTab = useCallback((tab: 'upload' | 'rtsp') => {
    setModalInitialTab(tab)
    setModalOpen(true)
  }, [])

  const activeDetailForOverview =
    selectedDetail && selectedDetail.id === selectedId ? selectedDetail : null
  const activeDetailForReport =
    route.page === 'inspection-detail' && selectedDetail?.id === route.id
      ? selectedDetail
      : null

  const routeKey =
    route.page === 'inspection-detail' ? `inspection-detail-${route.id}` : route.page
  const showGuestEntry = !guestSession && route.page === 'overview'

  if (showGuestEntry) {
    return (
      <MotionConfig reducedMotion="user">
        <GuestEntryScreen
          health={health}
          apiOffline={apiOffline}
          theme={theme}
          onToggleTheme={toggleTheme}
          onEnterGuest={handleEnterGuest}
        />
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <Layout
        route={route}
        health={health}
        apiOffline={apiOffline}
        theme={theme}
        guestName={guestSession?.name ?? 'Guest Operator'}
        onNavigate={navigate}
        onOpenNewInspection={() => openModalTab('upload')}
        onOpenCommandMenu={() => setCommandOpen(true)}
        onToggleTheme={toggleTheme}
        onExitGuest={handleExitGuest}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={routeKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          >
            {route.page === 'overview' && (
              <OverviewPage
                health={health}
                apiOffline={apiOffline}
                inspections={inspections}
                selectedInspection={activeDetailForOverview}
                localVideoUrl={
                  activeDetailForOverview ? (localVideoUrls[activeDetailForOverview.id] ?? null) : null
                }
                preferredTracker={preferredTracker}
                onTrackerChange={handleTrackerChange}
                onSelectPreview={handleSelectPreview}
                onClearSelection={handleClearSelection}
                onOpenReport={(id) => navigate({ page: 'inspection-detail', id })}
                onViewAllInspections={() => navigate({ page: 'inspections' })}
                onOpenModelStatus={() => navigate({ page: 'model' })}
                onOpenModalTab={openModalTab}
                onUpload={handleUpload}
                onStartRtsp={handleStartRtsp}
                onStop={handleStop}
              />
            )}

            {route.page === 'inspections' && (
              <InspectionsPage
                inspections={inspections}
                loading={!inspectionsLoaded}
                onOpenReport={(id) => navigate({ page: 'inspection-detail', id })}
              />
            )}

            {route.page === 'inspection-detail' && (
              <InspectionDetailPage
                inspectionId={route.id}
                inspection={activeDetailForReport}
                localVideoUrl={localVideoUrls[route.id] ?? null}
                error={detailError}
                onBack={() => navigate({ page: 'inspections' })}
                onStop={handleStop}
              />
            )}

            {route.page === 'model' && (
              <ModelStatusPage
                health={health}
                apiOffline={apiOffline}
                preferredTracker={preferredTracker}
                onTrackerChange={handleTrackerChange}
              />
            )}
          </motion.div>
        </AnimatePresence>

        <NewInspectionModal
          open={modalOpen}
          initialTab={modalInitialTab}
          model={health?.model ?? null}
          storage={health?.storage ?? null}
          hasActiveInspection={hasActiveRun}
          preferredTracker={preferredTracker}
          onTrackerChange={handleTrackerChange}
          onClose={() => setModalOpen(false)}
          onUpload={handleUpload}
          onStartRtsp={handleStartRtsp}
          onOpenModelStatus={() => navigate({ page: 'model' })}
        />

        <CommandPalette
          open={commandOpen}
          theme={theme}
          inspections={inspections}
          onClose={() => setCommandOpen(false)}
          onNavigate={navigate}
          onOpenUpload={() => openModalTab('upload')}
          onOpenRtsp={() => openModalTab('rtsp')}
          onToggleTheme={toggleTheme}
          onSelectTracker={handleTrackerChange}
        />
      </Layout>
    </MotionConfig>
  )
}
