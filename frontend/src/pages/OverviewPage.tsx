import { ArrowRight, WifiOff } from 'lucide-react'
import { DetectionPanel } from '../components/DetectionPanel'
import { EmergingModelsDeck } from '../components/EmergingModelsDeck'
import { InspectionTable } from '../components/InspectionTable'
import { MetricStrip } from '../components/MetricStrip'
import { VideoWorkspace } from '../components/VideoWorkspace'
import type {
  HealthResponse,
  InspectionDetail,
  InspectionSummary,
  InspectionTuningOptions,
} from '../types'
import { getModelStatusLabel, isInspectionActive } from '../utils/format'

interface OverviewPageProps {
  health: HealthResponse | null
  apiOffline: boolean
  inspections: InspectionSummary[]
  selectedInspection: InspectionDetail | null
  preferredTracker: string
  onTrackerChange: (tracker: string) => void
  onSelectPreview: (id: string) => void
  onOpenReport: (id: string) => void
  onViewAllInspections: () => void
  onOpenModelStatus: () => void
  onOpenModalTab: (tab: 'upload' | 'rtsp') => void
  onUpload: (file: File, options: InspectionTuningOptions) => Promise<void>
  onStartRtsp: (streamUrl: string, options: InspectionTuningOptions) => Promise<void>
  onStop: (id: string) => Promise<void>
}

export function OverviewPage({
  health,
  apiOffline,
  inspections,
  selectedInspection,
  preferredTracker,
  onTrackerChange,
  onSelectPreview,
  onOpenReport,
  onViewAllInspections,
  onOpenModelStatus,
  onOpenModalTab,
  onUpload,
  onStartRtsp,
  onStop,
}: OverviewPageProps) {
  const model = health?.model ?? null
  const modelNeedsAttention = model !== null && model.status !== 'loaded'
  const activeRun =
    health?.active_inspection_id !== null && health?.active_inspection_id !== undefined
      ? true
      : inspections.some((item) => isInspectionActive(item.status))

  return (
    <div>
      {/* Editorial Paper Masthead + Optical Stage + Telemetry */}
      <div className="mx-auto max-w-[1380px] space-y-3.5 px-4 pt-4 pb-8 sm:px-6 sm:pt-5 sm:pb-10">
        {/* Minimalist Swiss Poster Masthead */}
        <section className="flex flex-col gap-2.5 border-b border-[var(--ps-rule)] pb-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-[var(--ps-cobalt-ink)] uppercase">
              // Aerial Road Telemetry · RDD2022
            </p>
            <h1 className="display-title mt-1 text-[38px] text-[var(--ps-ink)] sm:text-[50px]">
              Surface Damage Inspection
            </h1>
          </div>
          <p className="max-w-sm text-[12.5px] leading-relaxed text-[var(--ps-ink-secondary)] md:text-right">
            Precision crack detection and camera-motion-compensated tracking for drone corridors
            and live RTSP cameras.
          </p>
        </section>

        {/* Honest backend/model state notices */}
        {apiOffline && (
          <div className="panel-sheet flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-l-[var(--ps-err)] px-4 py-2 text-[12px] text-[var(--ps-err)]">
            <span className="flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span>
                Backend API unreachable — start FastAPI on{' '}
                <code className="font-mono text-[11px]">127.0.0.1:8000</code> to stream live
                inference. Model Lab &amp; controls remain ready to explore.
              </span>
            </span>
          </div>
        )}

        {modelNeedsAttention && (
          <div className="panel-sheet flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-l-[var(--ps-warn)] px-4 py-2">
            <div className="flex min-w-0 items-center gap-2 text-[11.5px]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[var(--ps-warn)]" />
              <span className="shrink-0 font-mono text-[10px] font-semibold tracking-[0.07em] text-[var(--ps-warn)] uppercase">
                {getModelStatusLabel(model.status)}
              </span>
              <span className="text-[var(--ps-rule-strong)]">·</span>
              <span className="truncate text-[var(--ps-ink-secondary)]">
                {model.error_message ??
                  'Place trained RDD2022 weights at backend/models/best.pt to enable inference.'}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenModelStatus}
              className="btn-outline-editorial h-7 shrink-0 px-2.5 font-mono text-[10px] tracking-[0.06em] uppercase"
            >
              <span>Configure</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}

        <MetricStrip summary={health?.summary ?? null} activeProcessing={activeRun} />

        {/* Asymmetric Optical Viewport + Damage Log */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8">
            <VideoWorkspace
              selectedInspection={selectedInspection}
              activeInspectionId={health?.active_inspection_id ?? null}
              model={model}
              storage={health?.storage ?? null}
              hasAnyInspections={inspections.length > 0}
              preferredTracker={preferredTracker}
              onTrackerChange={onTrackerChange}
              onUpload={onUpload}
              onStartRtsp={onStartRtsp}
              onStop={onStop}
              onOpenReport={onOpenReport}
              onOpenModelStatus={onOpenModelStatus}
              onOpenModalTab={onOpenModalTab}
            />
          </div>
          <div className="lg:col-span-4">
            <DetectionPanel
              inspection={selectedInspection}
              expectedClasses={model?.expected_classes}
            />
          </div>
        </div>
      </div>

      {/* Full-bleed Electric Cobalt Emerging Models Band (Hermes / Nous signature contrast) */}
      <EmergingModelsDeck
        model={model}
        activeTracker={preferredTracker}
        onSelectTracker={onTrackerChange}
        onOpenModelLab={onOpenModelStatus}
        variant="band"
      />

      {/* Inspection History Archive on Paper */}
      <div className="mx-auto max-w-[1380px] px-4 pt-8 sm:px-6 sm:pt-10">
        <InspectionTable
          inspections={inspections.slice(0, 8)}
          selectedId={selectedInspection?.id ?? null}
          title="Recent Inspection History"
          emptyMessage="No inspections recorded yet. Upload drone footage or connect an RTSP stream to begin."
          onOpenReport={onOpenReport}
          onSelectPreview={onSelectPreview}
          onViewAll={inspections.length > 8 ? onViewAllInspections : undefined}
        />
      </div>
    </div>
  )
}
