import { ArrowLeft, ArrowRight, WifiOff } from 'lucide-react'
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
  localVideoUrl?: string | null
  preferredTracker: string
  onTrackerChange: (tracker: string) => void
  onSelectPreview: (id: string) => void
  onClearSelection?: () => void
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
  localVideoUrl,
  preferredTracker,
  onTrackerChange,
  onSelectPreview,
  onClearSelection,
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

        {/* Service & engine status notices */}
        {apiOffline && (
          <div className="panel-sheet flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-l-[var(--ps-err)] px-4 py-2 text-[12px] text-[var(--ps-err)]">
            <span className="flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span>
                Inspection service is temporarily unavailable — reconnecting automatically. You can
                still browse models and tracking presets below.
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
                The detection engine is currently unavailable. Please try again shortly.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenModelStatus}
              className="btn-outline-editorial h-7 shrink-0 px-2.5 font-mono text-[10px] tracking-[0.06em] uppercase"
            >
              <span>Engine status</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}

        {selectedInspection && (
          <MetricStrip summary={health?.summary ?? null} activeProcessing={activeRun} />
        )}

        {/* Back to landing hero when viewing a selected inspection */}
        {selectedInspection && onClearSelection && !isInspectionActive(selectedInspection.status) && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium tracking-[0.07em] text-[var(--ps-cobalt-ink)] uppercase hover:underline hover:underline-offset-4"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to landing view
            </button>
          </div>
        )}

        {/* Asymmetric Optical Viewport + Damage Log */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8">
            <VideoWorkspace
              selectedInspection={selectedInspection}
              activeInspectionId={health?.active_inspection_id ?? null}
              localVideoUrl={localVideoUrl}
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

      {/* Landing models band — shown on fresh standby view, hidden once a video is loaded/analyzing */}
      {!selectedInspection && (
        <EmergingModelsDeck
          model={model}
          activeTracker={preferredTracker}
          onSelectTracker={onTrackerChange}
          onOpenModelLab={onOpenModelStatus}
          variant="band"
        />
      )}

      {/* Recent inspection history — shown only when inspecting a video (always accessible on Inspections tab) */}
      {selectedInspection && (
        <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6 sm:pt-8">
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
      )}
    </div>
  )
}
