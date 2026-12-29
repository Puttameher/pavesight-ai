import { useEffect, useState } from 'react'
import { AlertTriangle, Download, Film } from 'lucide-react'
import { getAnnotatedVideoUrl, getPreviewUrl } from '../api/client'
import type { InspectionSummary } from '../types'

interface AnnotatedVideoPlayerProps {
  inspection: InspectionSummary
}

export function AnnotatedVideoPlayer({ inspection }: AnnotatedVideoPlayerProps) {
  const [videoFailed, setVideoFailed] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)

  useEffect(() => {
    setVideoFailed(false)
    setPreviewFailed(false)
  }, [inspection.id, inspection.annotated_video_available, inspection.completed_at])

  const videoUrl = getAnnotatedVideoUrl(inspection.id)
  const previewUrl = getPreviewUrl(inspection.id, inspection.completed_at ?? inspection.frames_processed)

  if (inspection.annotated_video_available && !videoFailed) {
    return (
      <div className="relative h-full w-full bg-[#0E1114]">
        <video
          key={`${inspection.id}-${inspection.completed_at ?? 'done'}`}
          controls
          playsInline
          preload="metadata"
          poster={previewFailed ? undefined : previewUrl}
          onError={() => setVideoFailed(true)}
          className="h-full w-full object-contain"
        >
          <source src={videoUrl} type="video/mp4" />
          Your browser cannot play this video codec directly.
        </video>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#0E1114]">
      {!previewFailed && (
        <img
          src={previewUrl}
          alt={`Preview frame for ${inspection.source_name}`}
          onError={() => setPreviewFailed(true)}
          className="absolute inset-0 h-full w-full object-contain opacity-35"
        />
      )}

      <div className="relative z-10 mx-4 max-w-md rounded-[6px] border border-[#37444F] bg-[#151A1F]/92 p-4 text-center backdrop-blur-sm">
        <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#273038] bg-[#1B2228] text-[#E5B84B]">
          {inspection.annotated_video_available ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <Film className="h-4 w-4 text-[#97A3AE]" />
          )}
        </div>

        <p className="mt-3 text-[13px] font-medium text-[#E8EDF2]">
          {inspection.annotated_video_available
            ? 'Inline playback is unsupported by this browser'
            : 'No annotated MP4 available'}
        </p>

        <p className="mt-1 text-[12px] leading-relaxed text-[#97A3AE]">
          {inspection.annotated_video_available
            ? `The recorded file uses codec "${inspection.output_codec ?? 'unknown'}" (commonly mp4v), which some Chromium builds cannot decode inline. Download the MP4 to view it locally.`
            : inspection.error_message
              ? inspection.error_message
              : 'This inspection ended before an annotated video file could be finalized.'}
        </p>

        {inspection.annotated_video_available && (
          <a
            href={videoUrl}
            className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3 text-[12px] font-semibold text-[#0E1114] transition-colors hover:bg-[#9DC124]"
          >
            <Download className="h-3.5 w-3.5" />
            Download annotated MP4
          </a>
        )}
      </div>
    </div>
  )
}
