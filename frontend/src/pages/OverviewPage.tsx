import { AlertTriangle, ArrowRight, WifiOff } from 'lucide-react'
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
    <div className="space-y-4">
      {apiOffline && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#E05252]/35 bg-[#E05252]/10 px-4 py-2.5 text-[12.5px] text-[#E05252]">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Backend API is unreachable. Start the FastAPI server on{' '}
              <span className="font-mono text-[12px]">127.0.0.1:8000</span> and data will resume
              automatically.
            </span>
          </div>
        </div>
      )}

      <MetricStrip summary={health?.summary ?? null} activeProcessing={activeRun} />

      {modelNeedsAttention && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#E5B84B]/30 bg-[#E5B84B]/8 px-4 py-2.5">
          <div className="flex min-w-0 items-start gap-2.5 text-[12.5px]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5B84B]" />
            <div className="min-w-0">
              <span className="font-medium text-[#E5B84B]">
                {getModelStatusLabel(model.status)}
              </span>
              <span className="mx-1.5 text-[#697682]">·</span>
              <span className="text-[#E8EDF2]/90">
                {model.error_message ??
                  'Place trained RDD2022 weights at backend/models/best.pt to enable inference.'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenModelStatus}
            className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[#E5B84B]/35 bg-[#151A1F] px-2.5 py-1 text-[12px] font-medium text-[#E5B84B] transition-colors hover:border-[#E5B84B] hover:text-[#E8EDF2]"
          >
            <span>Configure model</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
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
