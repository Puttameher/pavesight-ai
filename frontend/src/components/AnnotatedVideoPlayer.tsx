import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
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
  const previewUrl = getPreviewUrl(
    inspection.id,
    inspection.completed_at ?? inspection.frames_processed,
  )

  if (inspection.annotated_video_available && !videoFailed) {
    return (
      <div className="relative h-full w-full bg-[#07090B]">
        <video
          key={`${inspection.id}-${inspection.completed_at ?? 'done'}`}
          controls
          playsInline
          preload="metadata"
          poster={previewFailed ? undefined : previewUrl}
          onError={() => setVideoFailed(true)}
          className="h-full w-full bg-[#07090B] object-contain"
        >
          <source src={videoUrl} type="video/mp4" />
          Your browser cannot play this video codec directly.
        </video>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#07090B]">
      {!previewFailed && (
        <img
          src={previewUrl}
          alt={`Preview frame for ${inspection.source_name}`}
          onError={() => setPreviewFailed(true)}
          className="absolute inset-0 h-full w-full object-contain opacity-25"
        />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, rgba(7,9,11,0.35) 0%, rgba(7,9,11,0.88) 78%)',
        }}
      />

      <div className="glass-dock relative z-10 mx-4 max-w-md rounded-[6px] border border-white/[0.14] p-5 text-center shadow-2xl">
        <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[4px] border border-white/[0.07] bg-[#13181E]">
          {inspection.annotated_video_available ? (
            <AlertTriangle className="h-4 w-4 text-[#E5B84B]" />
          ) : (
            <Film className="h-4 w-4 text-[#5A6672]" />
          )}
        </div>

        <p className="mt-3 text-[13px] font-medium tracking-[-0.01em] text-[#EEF2F6]">
          {inspection.annotated_video_available
            ? 'Inline playback is unsupported by this browser'
            : 'No annotated MP4 available'}
        </p>

        <p className="mt-1.5 text-[12px] leading-relaxed text-[#8E9AA6]">
          {inspection.annotated_video_available
            ? `The recorded file uses codec "${inspection.output_codec ?? 'unknown'}" (commonly mp4v), which some Chromium builds cannot decode inline. Download the MP4 to view it locally.`
            : inspection.error_message
              ? inspection.error_message
              : 'This inspection ended before an annotated video file could be finalized.'}
        </p>

        {inspection.annotated_video_available && (
          <motion.a
            href={videoUrl}
            whileTap={{ scale: 0.97 }}
            className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#C6F135] px-3.5 text-[12px] font-semibold text-[#07090B] transition-colors hover:bg-[#9DC124]"
          >
            <Download className="h-3.5 w-3.5" />
            Download annotated MP4
          </motion.a>
        )}
      </div>
    </div>
  )
}
