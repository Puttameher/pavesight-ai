import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  ApiError,
  getHealth,
  getInspectionDetail,
  listInspections,
  reloadModel,
  startRtspInspection,
  stopInspection,
  uploadInspection,
} from './api/client'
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
    const id = decodeURIComponent(cleaned.slice('inspections/'.length)).trim()
    if (id) {
      return { page: 'inspection-detail', id }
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

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash))
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [inspections, setInspections] = useState<InspectionSummary[]>([])
  const [inspectionsLoaded, setInspectionsLoaded] = useState(false)
  const [apiOffline, setApiOffline] = useState(false)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<InspectionDetail | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [modalInitialTab, setModalInitialTab] = useState<'upload' | 'rtsp'>('upload')

  const userPinnedSelectionRef = useRef(false)

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next)
    const targetHash = routeToHash(next)
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(parseHashRoute(window.location.hash))
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const fetchCoreState = useCallback(async () => {
    try {
      const [healthRes, listRes] = await Promise.all([
        getHealth(),
        listInspections({ limit: 100 }),
      ])
      setHealth(healthRes)
      setInspections(listRes.items)
      setInspectionsLoaded(true)
      setApiOffline(false)

      // Keep preview synced to the active inspection unless user manually chose another run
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
        return listRes.items[0]?.id ?? null
      })
    } catch {
      setApiOffline(true)
      setInspectionsLoaded(true)
    }
  }, [])

  const hasActiveRun = useMemo(
    () =>
      Boolean(health?.active_inspection_id) ||
      inspections.some((item) => isInspectionActive(item.status)),
    [health?.active_inspection_id, inspections],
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

  const fetchDetail = useCallback(async (id: string) => {
    try {
      const detail = await getInspectionDetail(id)
      setSelectedDetail((prev) => {
        // Avoid overwriting if target changed mid-flight (handled by effect check too)
        return detail.id === id ? detail : prev
      })
      setDetailError(null)
    } catch (err) {
      setDetailError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load inspection details.',
      )
    }
  }, [])

  useEffect(() => {
    if (!detailTargetId) {
      setSelectedDetail(null)
      setDetailError(null)
      return
    }

    let cancelled = false
    setDetailError(null)

    const load = async () => {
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
      userPinnedSelectionRef.current = false
      setSelectedId(summary.id)
      setInspections((prev) => [summary, ...prev.filter((item) => item.id !== summary.id)])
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

  const handleReloadModel = useCallback(async () => {
    const modelStatus = await reloadModel()
    setHealth((prev) => (prev ? { ...prev, model: modelStatus } : prev))
    await fetchCoreState()
  }, [fetchCoreState])

  const handleSelectPreview = useCallback((id: string) => {
    userPinnedSelectionRef.current = true
    setSelectedId(id)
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

  return (
    <MotionConfig reducedMotion="user">
      <Layout
        route={route}
        health={health}
        apiOffline={apiOffline}
        onNavigate={navigate}
        onOpenNewInspection={() => openModalTab('upload')}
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
                onSelectPreview={handleSelectPreview}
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
                error={detailError}
                onBack={() => navigate({ page: 'inspections' })}
                onStop={handleStop}
              />
            )}

            {route.page === 'model' && (
              <ModelStatusPage
                health={health}
                apiOffline={apiOffline}
                onReloadModel={handleReloadModel}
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
          onClose={() => setModalOpen(false)}
          onUpload={handleUpload}
          onStartRtsp={handleStartRtsp}
          onOpenModelStatus={() => navigate({ page: 'model' })}
        />
      </Layout>
    </MotionConfig>
  )
}
