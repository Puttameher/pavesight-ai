import { ArrowRight, WifiOff } from 'lucide-react'
import { DetectionPanel } from '../components/DetectionPanel'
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
    <div className="space-y-3.5">
      {apiOffline && (
        <div className="glass-dock relative flex flex-wrap items-center gap-2 overflow-hidden rounded-[5px] py-2 pr-3.5 pl-4 text-[12px] text-[#EB5757]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#EB5757]"
          />
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Backend API unreachable. Start the FastAPI server on{' '}
            <span className="font-mono text-[11.5px]">127.0.0.1:8000</span> and telemetry will
            resume automatically.
          </span>
        </div>
      )}

      <MetricStrip summary={health?.summary ?? null} activeProcessing={activeRun} />

      {modelNeedsAttention && (
        <div className="glass-dock relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[5px] py-1.5 pr-3 pl-4">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#E5B84B]"
          />
          <div className="flex min-w-0 items-center gap-2 text-[11.5px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E5B84B]" />
            <span className="shrink-0 font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#E5B84B]">
              {getModelStatusLabel(model.status)}
            </span>
            <span className="text-[#5A6672]">·</span>
            <span className="truncate text-[#8E9AA6]">
              {model.error_message ??
                'Place trained RDD2022 weights at backend/models/best.pt to enable inference.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenModelStatus}
            className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-white/[0.07] bg-[#13181E] px-2 py-0.5 text-[11px] font-medium text-[#EEF2F6] transition-colors hover:border-[#E5B84B]/60 hover:text-[#E5B84B]"
          >
            <span>Configure</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="grid gap-3.5 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-8">
          <VideoWorkspace
            selectedInspection={selectedInspection}
            activeInspectionId={health?.active_inspection_id ?? null}
            model={model}
            storage={health?.storage ?? null}
            hasAnyInspections={inspections.length > 0}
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

      <InspectionTable
        inspections={inspections.slice(0, 8)}
        selectedId={selectedInspection?.id ?? null}
        title="Recent inspection history"
        emptyMessage="No inspections recorded yet. Upload drone footage or connect an RTSP stream to begin."
        onOpenReport={onOpenReport}
        onSelectPreview={onSelectPreview}
        onViewAll={inspections.length > 8 ? onViewAllInspections : undefined}
      />
    </div>
  )
}
